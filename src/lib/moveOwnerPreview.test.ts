// @vitest-environment node
import {describe, expect, it, vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {canUseMove, MOVE_OWNER_PREVIEW} from '../../functions/src/_shared/movePreview';
vi.mock('../../functions/src/_shared/admin.js',()=>({db:{collection:()=>({})},requireAuth:(request:{auth:{uid:string}})=>request.auth.uid}));
import {actorUid} from '../../functions/src/_shared/moveAccess';

const OWNER='703760a8-1245-4fc1-b242-32619ecc0ef3';
const request=(uid:string,data:Record<string,unknown>,provider='password')=>({auth:{uid,token:{firebase:{sign_in_provider:provider}}},data});
// Owner decision, December 4, 2026: Fitness is owner-only until the owner authorizes public availability.
describe('Fitness owner-only preview',()=>{
  it('admits only the owner in app code, functions and database rules',()=>{
    expect(MOVE_OWNER_PREVIEW).toBe(true);
    expect(canUseMove(OWNER)).toBe(true);
    for(const uid of ['e78010f2-d5f1-428b-b5df-8fc6b768772d','someone-else',undefined,'',null,7])expect(canUseMove(uid)).toBe(false);
    const rules=readFileSync('firestore.rules','utf8');
    expect(rules).toContain("request.auth.uid == '"+OWNER+"'");
    expect(rules).toContain("(collectionId in ['move_sessions','move_preferences'] && fitnessPreview() && ownsProfileId(userId))");
    expect(rules).toContain("!(collectionId in ['move_sessions','move_preferences'])");
  });
  it('refuses other accounts, anonymous sessions and requests made for another account',()=>{
    expect(actorUid(request(OWNER,{expectedOwnerUid:OWNER}) as never)).toBe(OWNER);
    expect(()=>actorUid(request('alice',{expectedOwnerUid:'alice'}) as never)).toThrow();
    expect(()=>actorUid(request(OWNER,{expectedOwnerUid:'bob'}) as never)).toThrow();
    expect(()=>actorUid(request(OWNER,{expectedOwnerUid:OWNER},'anonymous') as never)).toThrow();
  });
});
