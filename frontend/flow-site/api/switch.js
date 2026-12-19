// Connect / disconnect the HICORE cloud, and choose its data source (a Vercel Function, served at /api/switch).
//
//   GET  -> {connected, source, since, until, ready}        anyone may look; nothing changes
//   POST {password, action: "connect", source: "cloud" | "outside", hours: 1..8}
//   POST {password, action: "source",  source: "cloud" | "outside"}
//   POST {password, action: "disconnect"}
//
// Connected = the health models grade every minute, readings are stored, and the dashboard may read machine
// status. Every connection ends on its own after the hours chosen, so a forgotten tab or an unsupervised visitor
// cannot leave the cloud running (and spending credits). Disconnected = nothing runs; the dashboard shows sample data.
//
// The password lives only in Vercel (Project > Settings > Environment Variables > FLOW_SWITCH_PASSWORD, marked
// Sensitive). It is never sent to the browser, never stored in the repository, and never passed to AWS.
// Until it is set, start/stop is refused ("not set up yet"). The check:
//   - compares SHA-256 digests with a constant-time compare, so the time taken says nothing about the password;
//   - waits 1.5 s after a wrong password and allows 5 wrong tries per visitor address per 15 minutes on each
//     server instance, so guessing is slow;
//   - accepts only requests from this site's own page (Origin check) with a JSON body.
// What the switch does on the AWS side is in cloud/lambdas/switch/switch.py.
import { createHash, timingSafeEqual } from 'node:crypto';
import { runSwitch, forgetControl } from './_aws.js';

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
});
const digest = s => createHash('sha256').update(String(s), 'utf8').digest();
const fails = new Map();                    // visitor address -> [times of wrong tries]
const WINDOW_MS = 15 * 60 * 1000, MAX_FAILS = 5;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const SOURCES = ['cloud', 'outside'];
const shape = s => ({ connected: !!s?.connected, source: SOURCES.includes(s?.source) ? s.source : 'outside',
  since: s?.since || null, until: s?.until || null, ended: s?.ended || null });

export async function GET(request) {
  const ready = !!process.env.FLOW_SWITCH_PASSWORD;
  try {
    return json({ ...shape(await runSwitch(request, { action: 'status' })), ready });
  } catch {
    return json({ error: 'Could not read the switch', ready }, 502);
  }
}

export async function POST(request) {
  const host = request.headers.get('host');
  let originHost = null;
  try { originHost = new URL(request.headers.get('origin') || '').host; } catch { originHost = null; }
  if (!originHost || originHost !== host) return json({ error: 'Not allowed' }, 403);
  if (!(request.headers.get('content-type') || '').startsWith('application/json')) return json({ error: 'Send JSON' }, 415);
  const expected = process.env.FLOW_SWITCH_PASSWORD;
  if (!expected) return json({ error: 'Start/stop is not set up yet: the password has not been added in Vercel.' }, 503);

  const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
  const now = Date.now(), recent = (fails.get(ip) || []).filter(t => now - t < WINDOW_MS);
  if (recent.length >= MAX_FAILS) return json({ error: 'Too many wrong passwords. Try again in 15 minutes.' }, 429);

  let body;
  try { body = JSON.parse((await request.text()).slice(0, 2000)); } catch { return json({ error: 'Bad request' }, 400); }
  const action = body?.action, password = typeof body?.password === 'string' ? body.password : '';
  const event = { action };
  if (action === 'connect' || action === 'source') {
    if (!SOURCES.includes(body?.source)) return json({ error: 'Source must be cloud or outside' }, 400);
    event.source = body.source;
  }
  if (action === 'connect') {
    const hours = Number(body?.hours);
    if (!Number.isInteger(hours) || hours < 1 || hours > 8) return json({ error: 'Hours must be 1 to 8' }, 400);
    event.hours = hours;
  }
  if (!['connect', 'source', 'disconnect'].includes(action)) return json({ error: 'Action must be connect, source or disconnect' }, 400);

  if (!timingSafeEqual(digest(password), digest(expected))) {
    recent.push(now); fails.set(ip, recent);
    await sleep(1500);
    return json({ error: 'Wrong password' }, 401);
  }
  fails.delete(ip);
  try {
    const answer = shape(await runSwitch(request, event));
    forgetControl();
    return json({ ...answer, ready: true });
  } catch {
    return json({ error: 'The switch did not answer. Nothing was changed, or the change may still be applying.' }, 502);
  }
}

const notAllowed = () => json({ error: 'Not allowed' }, 405);
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
