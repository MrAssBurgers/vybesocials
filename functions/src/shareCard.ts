import { onRequest } from 'firebase-functions/v2/https';
import { db } from './_shared/admin.js';
import { readPublicSocialPost } from './_shared/socialFeedAuthority.js';

/**
 * Link previews for shared profile (/u/{name}) and post (/p/{id}) URLs.
 *
 * iMessage, WhatsApp, Discord, X, Facebook and LinkedIn read Open Graph tags
 * without running JavaScript, so the SPA alone always shows the generic card.
 * Hosting rewrites those two paths here. Everyone receives the normal app
 * page with only its preview tags filled in, so people still land in the app.
 * Only public profiles and posts the public feed would show contribute text or
 * pictures. Anything else gets the generic VYBE card.
 */
const SITE = 'https://vybehub.app';
export const DEFAULT_CARD = { image: `${SITE}/og-card.jpg`, width: 1200, height: 630, alt: 'VYBE wordmark on a purple and blue glow' };
const SHELL_TTL_MS = 5 * 60 * 1000;

export type ShareCard = { title: string; description: string; url: string; image: string; imageAlt: string; type: 'website' | 'profile' | 'article'; largeImage: boolean };
type Row = Record<string, unknown>;

export function escapeHtml(input: unknown): string {
  return String(input ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
const oneLine = (value: unknown, max: number) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '').slice(0, max);
const clip = (value: string, max: number) => (value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value);
function httpsImage(value: unknown): string | null {
  const url = typeof value === 'string' ? value.trim() : '';
  return /^https:\/\/[^\s"'<>]+$/i.test(url) && url.length <= 2000 ? url : null;
}
const looksLikeImage = (url: string) => /\.(?:jpe?g|png|webp|gif|avif)$/i.test(url.split(/[?#]/)[0]);

export function parseSharePath(path: string): { kind: 'profile'; username: string } | { kind: 'post'; postId: string } | null {
  let decoded: string;
  try { decoded = decodeURIComponent(path); } catch { return null; }
  const profile = /^\/u\/@?([A-Za-z0-9._-]{1,100})\/?$/.exec(decoded);
  if (profile) return { kind: 'profile', username: profile[1] };
  const post = /^\/p\/([A-Za-z0-9_-]{1,128})\/?$/.exec(decoded);
  if (post) return { kind: 'post', postId: post[1] };
  return null;
}

export function genericCard(url: string): ShareCard {
  return { title: 'VYBE — The social app that becomes you', description: 'Share posts and clips, make your profile yours, find your community, and build mini apps on VYBE.',
    url, image: DEFAULT_CARD.image, imageAlt: DEFAULT_CARD.alt, type: 'website', largeImage: true };
}

/** A private, deleted or banned account only confirms the handle in the link. */
export function profileCard(row: Row | null, requested: string): ShareCard {
  const handle = oneLine(row?.username, 100) || requested;
  const url = `${SITE}/u/${encodeURIComponent(handle)}`;
  const hidden = !row || row.is_private !== false || row.deletion_requested_at || row.is_banned === true || row.banned === true;
  if (hidden) return { ...genericCard(url), title: `@${handle} on VYBE`, description: 'See their profile on VYBE.' };
  const display = oneLine(row.display_name, 80) || handle;
  const bio = oneLine(row.bio, 300);
  const avatar = httpsImage(row.avatar_url);
  return {
    title: display === handle ? `@${handle} on VYBE` : `${display} (@${handle}) on VYBE`,
    description: clip(bio || `See @${handle}'s posts and clips on VYBE.`, 200),
    url, image: avatar ?? DEFAULT_CARD.image, imageAlt: avatar ? `${display}'s profile picture` : DEFAULT_CARD.alt,
    type: 'profile', largeImage: !avatar,
  };
}

type PublicPost = { id: string; type: string; caption: string; mediaUrl: string | null; thumbnailUrl: string | null; ageRating: string; author: { username: string; displayName: string | null; avatarUrl: string | null } };
export function postCard(post: PublicPost | null, postId: string): ShareCard {
  const url = `${SITE}/p/${encodeURIComponent(postId)}`;
  if (!post) return { ...genericCard(url), title: 'A post on VYBE' };
  const name = oneLine(post.author.displayName, 80) || post.author.username;
  const kind = post.type === 'short' ? 'clip' : post.type === 'video' ? 'video' : 'post';
  const caption = oneLine(post.caption, 400);
  // Adult and unrated media never become a public preview picture.
  const safe = post.ageRating === 'safe' || post.ageRating === '13+';
  const media = safe ? httpsImage(post.thumbnailUrl) ?? (post.mediaUrl && looksLikeImage(post.mediaUrl) ? httpsImage(post.mediaUrl) : null) : null;
  return {
    title: `${name} (@${post.author.username}) on VYBE`,
    description: clip(caption || `A ${kind} by @${post.author.username} on VYBE.`, 200),
    url, image: media ?? DEFAULT_CARD.image, imageAlt: media ? `${kind} by @${post.author.username}` : DEFAULT_CARD.alt,
    type: 'article', largeImage: true,
  };
}

/** Replace the shell's preview tags in place; tags the shell lacks are appended to <head>. */
export function injectShareMeta(shell: string, card: ShareCard): string {
  const isDefault = card.image === DEFAULT_CARD.image;
  const props: Array<[string, string]> = [
    ['og:type', card.type], ['og:title', card.title], ['og:description', card.description], ['og:url', card.url],
    ['og:image', card.image], ['og:image:secure_url', card.image], ['og:image:alt', card.imageAlt],
  ];
  const names: Array<[string, string]> = [
    ['description', card.description], ['twitter:card', card.largeImage ? 'summary_large_image' : 'summary'],
    ['twitter:title', card.title], ['twitter:description', card.description], ['twitter:image', card.image], ['twitter:image:alt', card.imageAlt],
  ];
  let html = shell;
  const missing: string[] = [];
  const set = (attr: 'property' | 'name', key: string, value: string) => {
    const pattern = new RegExp(`<meta\\s+${attr}="${key.replace(/[.:]/g, '\\$&')}"\\s+content="[^"]*"\\s*/?>`, 'g');
    const tag = `<meta ${attr}="${key}" content="${escapeHtml(value)}" />`;
    if (pattern.test(html)) html = html.replace(pattern, tag); else missing.push(tag);
  };
  for (const [key, value] of props) set('property', key, value);
  for (const [key, value] of names) set('name', key, value);
  // Sizes and type describe only the default card; a profile photo has others.
  if (!isDefault) html = html.replace(/\s*<meta\s+property="og:image:(?:width|height|type)"\s+content="[^"]*"\s*\/?>/g, '');
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(card.title)}</title>`);
  html = html.replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/, `<link rel="canonical" href="${escapeHtml(card.url)}" />`);
  if (missing.length) html = html.replace('</head>', `    ${missing.join('\n    ')}\n  </head>`);
  return html;
}

/** Used only when the live app page cannot be read: the card plus a link in. */
export function fallbackPage(card: ShareCard): string {
  return injectShareMeta(`<!doctype html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title></title></head>
<body style="background:#0B0B10;color:#fff;font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0">
<a href="${SITE}/" style="color:#fff">Open VYBE</a></body></html>`, card);
}

let shell: { html: string; at: number } | null = null;
async function appShell(): Promise<string | null> {
  if (shell && Date.now() - shell.at < SHELL_TTL_MS) return shell.html;
  try {
    // /index.html is a real file, so Hosting serves it without this rewrite.
    const response = await fetch(`${SITE}/index.html`, { headers: { 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(4000) });
    const html = response.ok ? await response.text() : '';
    if (!html.includes('<div id="root">')) return shell?.html ?? null;
    shell = { html, at: Date.now() };
    return html;
  } catch { return shell?.html ?? null; }
}

async function findProfile(username: string): Promise<Row | null> {
  const candidates = [...new Set([username, username.toLowerCase()])];
  for (const candidate of candidates) {
    const page = await db.collection('profiles').where('username', '==', candidate).limit(2).get();
    if (page.size === 1) return page.docs[0].data();
    if (page.size > 1) return null;
  }
  return null;
}

async function cardFor(path: string): Promise<ShareCard> {
  const target = parseSharePath(path);
  if (!target) return genericCard(`${SITE}${path.startsWith('/') ? path : '/'}`);
  try {
    if (target.kind === 'profile') return profileCard(await findProfile(target.username), target.username);
    return postCard(await readPublicSocialPost(db, target.postId) as PublicPost | null, target.postId);
  } catch {
    return target.kind === 'profile' ? profileCard(null, target.username) : postCard(null, target.postId);
  }
}

export const shareCard = onRequest({ cors: false, memory: '256MiB', timeoutSeconds: 15 }, async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.status(405).set('Allow', 'GET, HEAD').send('Method not allowed'); return; }
  const card = await cardFor(req.path || '/');
  const app = await appShell();
  res.set('Content-Type', 'text/html; charset=utf-8');
  // The CDN keeps each card briefly; browsers always revalidate the app page.
  res.set('Cache-Control', app ? 'public, max-age=0, s-maxage=300' : 'no-store');
  res.status(200).send(app ? injectShareMeta(app, card) : fallbackPage(card));
});
