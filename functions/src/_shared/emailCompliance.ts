import crypto from 'node:crypto';

/**
 * Commercial email needs a working opt-out and the sender's postal address
 * (CAN-SPAM). Missing configuration refuses the send; it never falls back to a
 * guessable secret or a made-up address.
 */
export type EmailCategory = 'marketing' | 'transactional';
type Env = Record<string, string | undefined>;
type Body = { subject: string; html: string; text: string };

const TRANSACTIONAL_TEMPLATES = new Set(['reset_password', 'welcome']);

/** Anything not known to be about the account itself is treated as marketing. */
export function emailCategory(template: unknown, requested?: unknown): EmailCategory {
  return requested === 'transactional' || TRANSACTIONAL_TEMPLATES.has(String(template ?? ''))
    ? 'transactional' : 'marketing';
}

export function unsubscribeToken(email: string, env: Env = process.env): string | null {
  const secret = env.UNSUBSCRIBE_SECRET?.trim();
  if (!secret || secret === 'change-me') return null;
  return crypto.createHmac('sha256', secret).update(email.toLowerCase()).digest('hex').slice(0, 32);
}

export function isValidUnsubscribeToken(email: string, token: string, env: Env = process.env): boolean {
  const expected = unsubscribeToken(email, env);
  if (!expected || token.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(token.padEnd(64).slice(0, 64)), Buffer.from(expected.padEnd(64)));
}

export function escapeEmailHtml(value: unknown): string {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Adds the opt-out link, postal address and one-click headers for one recipient. */
export function withMarketingFooter(body: Body, recipient: string, env: Env = process.env): Body & { headers: Record<string, string> } {
  const token = unsubscribeToken(recipient, env);
  const address = env.EMAIL_POSTAL_ADDRESS?.trim();
  if (!token || !address) {
    throw new Error('Marketing email is off until UNSUBSCRIBE_SECRET and EMAIL_POSTAL_ADDRESS are configured.');
  }
  const base = env.PUBLIC_SITE_URL || 'https://vybehub.app';
  const link = `${base}/api/email-unsubscribe?e=${encodeURIComponent(recipient)}&t=${token}`;
  return {
    subject: body.subject,
    html: `${body.html}<hr><p style="font-size:12px;color:#666">You received this because you have a VYBE account. <a href="${escapeEmailHtml(link)}">Unsubscribe</a><br>VYBE, ${escapeEmailHtml(address)}</p>`,
    text: `${body.text}\n\nUnsubscribe: ${link}\nVYBE, ${address}`,
    headers: { 'List-Unsubscribe': `<${link}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  };
}

/** Opting out of marketing must not stop password resets; bounces and manual blocks still do. */
export function isSuppressed(reason: unknown, category: EmailCategory): boolean {
  return category === 'marketing' || !['unsubscribe', 'unsubscribed'].includes(String(reason ?? ''));
}
