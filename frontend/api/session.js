// Sign in (a Vercel Function, served at /api/session). See api/_session.js for what a pass is.
//   GET                      -> { shared, own }  shared = shared records work here; own = the site has its own password
//                               ?check=1 also signs and checks a pass, reads one owner's records, and writes, reads and
//                               deletes one test record, to prove that everything behind this site answers
//   POST { email, password } -> { email, pass }  or 401. Wrong tries are slowed down: 6 per address in 15 minutes.
import { ddb } from './_ddb.js';
import { USERS } from './_fleet.js';
import { address, body, issue, json, ownPassword, password, passwordOk, who } from './_session.js';
import { TABLE, selfTest, visible } from './_records.js';

const fails = new Map(), WINDOW = 15 * 60000, MAX = 6;
let tested = { at: 0, v: null };                 // v.full = the last answer came from the full test

// One of the demo users signs in the way the page does it, the pass is checked, and what that user would read is read.
async function passTest(request) {
  const u = USERS[0], id = { 'x-vercel-oidc-token': request.headers.get('x-vercel-oidc-token') || '' };
  const { pass } = await (await POST(new Request(request.url, { method: 'POST', headers: { ...id, 'content-type': 'application/json', origin: new URL(request.url).origin }, body: JSON.stringify({ email: u.email, password: password() }) }))).json();
  if (!pass) throw new Error('signing in gave no pass');
  const h = { ...id, authorization: 'Bearer ' + pass };
  if (await who(new Request(request.url, { headers: h })) !== u || await who(new Request(request.url, { headers: { ...h, authorization: `Bearer ${pass}x` } })) !== null) throw new Error('the pass did not check out');
  await visible(request, u); return ['sign in', 'pass', 'records'];
}

export async function GET(request) {
  const check = new URL(request.url).searchParams.has('check');
  if ((await who(request)) === 'off') return json({ shared: false, own: ownPassword() });
  const age = Date.now() - tested.at;
  if (!tested.v || age > (check ? 60000 : 600000) || (!tested.v.ok && age > 15000) || (check && !tested.v.full && age > 2000)) {
    try {
      const steps = check ? [...await passTest(request), ...await selfTest(request)] : (await ddb(request, 'Query', { TableName: TABLE, KeyConditionExpression: 'pk = :p', ExpressionAttributeValues: { ':p': { S: 'SEQ' } }, Limit: 1 }), ['read']);
      tested = { at: Date.now(), v: { ok: true, steps, full: check } };
    } catch (e) { console.error('shared records:', e?.message); tested = { at: Date.now(), v: { ok: false, why: e?.code === 'off' ? 'no table, or no permission' : 'not answering' } }; }
  }
  return json({ shared: tested.v.ok, own: ownPassword(), ...(check ? { check: tested.v } : {}) });
}

export async function POST(request) {
  const [b, refuse] = await body(request, 600); if (refuse) return refuse;
  const from = address(request), now = Date.now(), past = (fails.get(from) || []).filter(t => now - t < WINDOW);
  if (past.length >= MAX) return json({ error: 'Too many wrong tries. Wait 15 minutes and try again.' }, 429);
  const u = USERS.find(x => x.email === String(b.email || '').trim().toLowerCase());
  if (!u || typeof b.password !== 'string' || !passwordOk(b.password)) {
    fails.set(from, [...past, now]); if (fails.size > 5000) fails.clear();
    await new Promise(r => setTimeout(r, 700));
    return json({ error: 'That email and password don’t match.' }, 401);
  }
  const pass = await issue(request, u);
  return pass ? json({ email: u.email, pass }) : json({ error: 'Shared records are not set up on this site' }, 503);
}
const no = () => json({ error: 'Not allowed' }, 405);
export const PUT = no, PATCH = no, DELETE = no;
