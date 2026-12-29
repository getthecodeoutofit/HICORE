// Who is asking? Sign-in is checked here, on the server, and answered with a signed pass that lasts 12 hours.
//
// The pass is the user's email and an end time, signed (HMAC-SHA256) with a key worked out from the cloud's API token, so
// there is no extra secret to keep: a visitor can read their pass but can't change it. The page keeps it for its own tab
// only and sends it with each request to /api/records, so two tabs can be signed in as two people (an owner and a site
// manager, side by side).
//
// What this is not: real accounts. Everyone on this demo site signs in with the shared demo password, which is printed
// on the sign-in page. Setting HICORE_SIGNIN_PASSWORD in Vercel replaces it with a password only your people know.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { cloudToken } from './_cloud.js';
import { HC, USERS } from './_fleet.js';

const HOURS = 12;
const digest = s => createHash('sha256').update(String(s), 'utf8').digest();
const b64 = s => Buffer.from(s, 'utf8').toString('base64url');
async function key(request) {
  const s = process.env.HICORE_PASS_SECRET || await cloudToken(request);
  return s ? createHmac('sha256', s).update('hicore dashboard sign-in 1').digest() : null;
}
const sign = (k, text) => createHmac('sha256', k).update(text).digest('base64url');

export const ownPassword = () => !!process.env.HICORE_SIGNIN_PASSWORD;
export const password = () => process.env.HICORE_SIGNIN_PASSWORD || HC.auth.DEMO_PASSWORD;      // for the live check only; never leaves the server
export const passwordOk = p => timingSafeEqual(digest(p), digest(password()));

// A pass for this user, or null when the cloud isn't linked.
export async function issue(request, user) {
  const k = await key(request); if (!k) return null;
  const body = b64(JSON.stringify({ e: user.email, x: Math.floor(Date.now() / 1000) + HOURS * 3600 }));
  return `${body}.${sign(k, body)}`;
}
// The user a request comes from: a user, null (no valid pass) or 'off' (the cloud isn't linked).
export async function who(request) {
  const k = await key(request); if (!k) return 'off';
  const [body, sig] = (request.headers.get('authorization') || '').replace(/^Bearer /, '').split('.');
  if (!body || !sig) return null;
  const want = sign(k, body), a = Buffer.from(sig), b = Buffer.from(want);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return p.x > Date.now() / 1000 ? USERS.find(u => u.email === p.e) || null : null;
  } catch { return null; }
}

export const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-HICORE-Server-Time': String(Date.now()) }
});
export const address = request => (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
// A small JSON body from this site's own page, or an error answer.
export async function body(request, max = 4000) {
  const o = request.headers.get('origin');
  if (o && new URL(o).host !== new URL(request.url).host && new URL(o).host !== request.headers.get('host')) return [null, json({ error: 'Not from this site' }, 403)];
  if (!(request.headers.get('content-type') || '').startsWith('application/json')) return [null, json({ error: 'JSON only' }, 415)];
  const t = await request.text(); if (t.length > max) return [null, json({ error: 'Too long' }, 413)];
  try { const b = JSON.parse(t); if (b && typeof b === 'object' && !Array.isArray(b)) return [b, null]; } catch { /* below */ }
  return [null, json({ error: 'Not JSON' }, 400)];
}
