import { cp, mkdtemp, readFile, writeFile, rm, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { GoogleAuth } = require('google-auth-library');
const project = 'vybe-daaab';
const api = 'https://firebaserules.googleapis.com/v1/';
const release = 'projects/' + project + '/releases/cloud.firestore';
const pattern = /    match \/profiles\/\{userId\}\/\{collectionId\}\/\{documentId\}\/\{sub=\*\*\} \{\r?\n[\s\S]*?\r?\n    \}/g;
const prior = '    match /profiles/{userId}/{collectionId}/{documentId}/{sub=**} {\n      allow read, write: if signedIn() && (ownsProfileId(userId) || isAdmin());\n    }';
const checked = await readFile('firestore.rules', 'utf8');
const [gate] = checked.match(pattern) ?? [];
if (!gate?.includes("request.auth.uid == '703760a8-1245-4fc1-b242-32619ecc0ef3'")) throw Error('Missing reviewed owner rule');
const auth = new GoogleAuth({scopes:['https://www.googleapis.com/auth/cloud-platform']});
const client = await auth.getClient();
async function rulesRequest(options) {
  try { return await client.request(options); }
  catch (err) {
    const status=err?.response?.status ?? 'unavailable';
    throw Error('Firebase Rules API returned '+status+' for '+(options.method??'GET')+' '+new URL(options.url).pathname+'.');
  }
}
const get = async name => (await rulesRequest({url:api + name})).data;
const baseline = await get(release);
const ruleset = await get(baseline.rulesetName);
const files = ruleset.source.files;
const firestore = files.find(file => file.name === 'firestore.rules') ?? (files.length === 1 ? files[0] : undefined);
const matches = firestore?.content.match(pattern) ?? [];
const normalize = s => s.replaceAll('\r\n','\n');
if (matches.length !== 1 || ![prior, normalize(gate)].includes(normalize(matches[0]))) {
  throw Error('Live profile rules differ from the reviewed baseline. Holding publication.');
}
if (normalize(matches[0]) === prior) {
  const replacement = firestore.content.includes('\r\n') ? normalize(gate).replaceAll('\n','\r\n') : normalize(gate);
  const source = {files:files.map(file=>({name:file.name,content:file===firestore?file.content.replace(pattern,()=>replacement):file.content}))};
  const {data:created} = await rulesRequest({url:api+'projects/'+project+'/rulesets',method:'POST',data:{source}});
  if ((await get(release)).rulesetName !== baseline.rulesetName) throw Error('Rules changed during release. Holding publication.');
  await rulesRequest({url:api+release,method:'PATCH',data:{release:{name:release,rulesetName:created.name},updateMask:'rulesetName'}});
  if ((await get(release)).rulesetName !== created.name) throw Error('Owner rules did not activate.');
}
console.log('Owner restriction verified on the active Firestore ruleset.');
// A separate config scopes this release to the four MOVE functions and their supported runtime.
const config=JSON.parse(await readFile('firebase.json','utf8'));
if (!config.functions?.some(f=>f.source==='functions')) throw Error('Unexpected Functions layout');
const localConfig=resolve('.firebase-move-release-'+process.pid+'.json');
const source = await mkdtemp('functions/move-release-');
try {
  const manifest = JSON.parse(await readFile('functions/package.json', 'utf8'));
  manifest.main = 'lib/moveRelease.js';
  delete manifest.scripts; // The workflow already compiled the runtime JavaScript.
  manifest.engines.node = '22';
  const lock = JSON.parse(await readFile('functions/package-lock.json', 'utf8'));
  lock.packages[''].engines = manifest.engines;
  await cp('functions/lib', source + '/lib', { recursive: true });
  // The CLI uses the installed SDK for discovery. Its upload excludes node_modules.
  await symlink(resolve('functions/node_modules'), source + '/node_modules', 'junction');
  await writeFile(source + '/package-lock.json', JSON.stringify(lock));
  await writeFile(source + '/package.json', JSON.stringify(manifest));
  const releaseConfig = {
    functions: config.functions.filter(f => f.source === 'functions')
      .map(f => ({ ...f, source, runtime: 'nodejs22' })),
  };
  await writeFile(localConfig, JSON.stringify(releaseConfig), { flag: 'wx' });
  execFileSync('npx',['--yes','firebase-tools@15.28.2','deploy','--non-interactive','--config',localConfig,'--project',project,'--only','functions:moveFitness,functions:moveWorkoutReward,functions:gymBroSession,functions:gymBroCoach'],{stdio:'inherit'});
} finally {
  await rm(localConfig, { force: true });
  await rm(source, { recursive: true, force: true });
}
