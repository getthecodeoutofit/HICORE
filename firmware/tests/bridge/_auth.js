// The operator password check shared by /api/device (board frames) and /api/firmware (sketch files). Same rules as
// /api/switch: SHA-256 digests compared in constant time; after a wrong password a 1.5 s wait, and at most 5 wrong
// tries per visitor address per 15 minutes on each server instance; only this site's own pages (Origin check), JSON only.
import { createHash, timingSafeEqual } from 'node:crypto';

export const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
});
const digest = s => createHash('sha256').update(String(s), 'utf8').digest();
const fails = new Map();                    // visitor address -> [times of wrong tries]
const WINDOW_MS = 15 * 60 * 1000, MAX_FAILS = 5;
const sleep = ms => new Promise(r => setTimeout(r, ms));

// [body, null] when the request may go on, or [null, Response] to send back as it is.
export async function operatorBody(request, maxChars) {
  const host = request.headers.get('host');
  let originHost = null;
  try { originHost = new URL(request.headers.get('origin') || '').host; } catch { originHost = null; }
  if (!originHost || originHost !== host) return [null, json({ error: 'Not allowed' }, 403)];
  if (!(request.headers.get('content-type') || '').startsWith('application/json')) return [null, json({ error: 'Send JSON' }, 415)];
  const expected = process.env.FLOW_SWITCH_PASSWORD;
  if (!expected) return [null, json({ error: 'Not set up yet: the operator password has not been added in Vercel.' }, 503)];

  const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
  const now = Date.now(), recent = (fails.get(ip) || []).filter(t => now - t < WINDOW_MS);
  if (recent.length >= MAX_FAILS) return [null, json({ error: 'Too many wrong passwords. Try again in 15 minutes.' }, 429)];

  let body;
  try { body = JSON.parse((await request.text()).slice(0, maxChars)); } catch { return [null, json({ error: 'Bad request' }, 400)]; }
  const input = body?.password;
  const supplied = typeof input === 'string' ? input : '';
  if (!timingSafeEqual(digest(supplied), digest(expected))) {
    recent.push(now); fails.set(ip, recent);
    await sleep(1500);
    return [null, json({ error: 'Wrong password' }, 401)];
  }
  fails.delete(ip);
  return [body, null];
}
