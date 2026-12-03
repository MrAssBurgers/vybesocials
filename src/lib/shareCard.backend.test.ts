// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
vi.mock('../../functions/src/_shared/admin.js', () => ({ db: {} }));
vi.mock('../../functions/src/_shared/socialFeedAuthority.js', () => ({ readPublicSocialPost: vi.fn() }));
import { DEFAULT_CARD, fallbackPage, genericCard, injectShareMeta, parseSharePath, postCard, profileCard } from '../../functions/src/shareCard';

const shell = readFileSync('index.html', 'utf8');
const meta = (html: string, attr: string, key: string) => new RegExp(`<meta ${attr}="${key.replace(/[.:]/g, '\\$&')}" content="([^"]*)"`).exec(html)?.[1];
const post = { id: 'p1', type: 'post', caption: 'Sunset run', mediaUrl: 'https://cdn.example/p1.jpg', thumbnailUrl: null, ageRating: 'safe',
  author: { username: 'sam', displayName: 'Sam', avatarUrl: null } };

describe('share link previews', () => {
  it('reads only profile and post share paths', () => {
    expect(parseSharePath('/u/sam')).toEqual({ kind: 'profile', username: 'sam' });
    expect(parseSharePath('/u/%40sam/')).toEqual({ kind: 'profile', username: 'sam' });
    expect(parseSharePath('/p/abc_123')).toEqual({ kind: 'post', postId: 'abc_123' });
    expect(parseSharePath('/u/sam/../../admin')).toBeNull();
    expect(parseSharePath('/p/%E0')).toBeNull();
  });

  it('fills a public profile into the real app page without breaking it', () => {
    const html = injectShareMeta(shell, profileCard({ username: 'sam', display_name: 'Sam', bio: 'Runs <fast>', avatar_url: 'https://cdn.example/a.jpg', is_private: false }, 'sam'));
    expect(meta(html, 'property', 'og:title')).toBe('Sam (@sam) on VYBE');
    expect(meta(html, 'property', 'og:description')).toBe('Runs &lt;fast&gt;');
    expect(meta(html, 'property', 'og:image')).toBe('https://cdn.example/a.jpg');
    expect(meta(html, 'property', 'og:url')).toBe('https://vybehub.app/u/sam');
    expect(meta(html, 'name', 'twitter:card')).toBe('summary');
    expect(html).not.toContain('og:image:width');
    expect(html).toContain('<title>Sam (@sam) on VYBE</title>');
    expect(html).toContain('<div id="root"></div>');
    expect(html.match(/property="og:title"/g)).toHaveLength(1);
  });

  it('never exposes a private, deleted or missing profile', () => {
    for (const row of [{ username: 'sam', bio: 'secret', avatar_url: 'https://cdn.example/a.jpg', is_private: true },
      { username: 'sam', bio: 'secret', is_private: false, deletion_requested_at: '2026-01-01' }, null]) {
      const card = profileCard(row, 'sam');
      expect(card.title).toBe('@sam on VYBE');
      expect(card.description).not.toContain('secret');
      expect(card.image).toBe(DEFAULT_CARD.image);
    }
  });

  it('uses post media only when it is a safe picture', () => {
    expect(postCard(post, 'p1').image).toBe('https://cdn.example/p1.jpg');
    expect(postCard({ ...post, ageRating: '18+' }, 'p1').image).toBe(DEFAULT_CARD.image);
    expect(postCard({ ...post, ageRating: 'unrated' }, 'p1').image).toBe(DEFAULT_CARD.image);
    expect(postCard({ ...post, mediaUrl: 'https://cdn.example/p1.mp4' }, 'p1').image).toBe(DEFAULT_CARD.image);
    expect(postCard({ ...post, mediaUrl: 'https://cdn.example/p1.mp4', thumbnailUrl: 'https://cdn.example/t.jpg' }, 'p1').image).toBe('https://cdn.example/t.jpg');
    expect(postCard(null, 'p1').title).toBe('A post on VYBE');
  });

  it('keeps the default card size and serves a working fallback page', () => {
    const html = injectShareMeta(shell, genericCard('https://vybehub.app/u/x'));
    expect(meta(html, 'property', 'og:image:width')).toBe('1200');
    const fallback = fallbackPage(postCard(post, 'p1'));
    expect(meta(fallback, 'property', 'og:title')).toBe('Sam (@sam) on VYBE');
    expect(fallback).toContain('href="https://vybehub.app/"');
  });
});
