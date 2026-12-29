// The shared records behind /api/records: what people write down, so everyone sees the same:
// bookings and jobs done, the site manager's log and reports, alerts marked as seen, the owner's downtime cost.
//
// They live in one table in AWS, hicore_records. pk = whose they are, sk = what they are:
//   C#SEM   job#JB-118 | log#SEM-0003#2026-12-25 | day#chn#2026-12-25 | report#RP-k3f9x2ab | alert#AL-230 | set#down | set#rate-oil
//   SLOT    M-01#2026-12-28        one row per mechanic per booked day: a second booking of that day is refused by the table
//   SEQ     job                    the last job number given out
// Each row: d = the record as JSON, u = when, by = who, n = how many times it was written. Rows delete themselves after
// KEEP_DAYS, so what demo visitors write never piles up.
//
// Rules: a signed-in user only (api/_session.js); each action has its own check of who may do it and which machines they
// may touch; only known fields with possible values are kept (js/site-log.js); a record someone else changed in between
// is never overwritten blindly ("n" must still match).
import { ddb } from './_ddb.js';
import { CUSTOMERS, HC, SITE_OF, custOf } from './_fleet.js';

export const TABLE = process.env.RECORDS_TABLE || 'hicore_records';
const KEEP_DAYS = Number(process.env.RECORDS_KEEP_DAYS) || 365, MAX_ROWS = 3000, DAY = 864e5;
const LOG = HC.LOG, RATES = ['oil', 'rep', 'ovh', 'filter', 'top', 'cool'];

/* ---------- days: the sites are in India, so a day is an Indian day ---------- */
const istDay = (n = 0) => new Date(Date.now() + 19800000 + n * DAY).toISOString().slice(0, 10);
const dayUTC = s => Date.parse(s + 'T00:00:00Z');
const isDay = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(dayUTC(s));
const daysFrom = s => Math.round((dayUTC(s) - dayUTC(istDay())) / DAY);      // 1 = tomorrow
const txt = (v, n) => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n) : '';

/* ---------- rows ---------- */
const now = () => Date.now();
const row = (pk, sk, d, user, n = 1) => ({ pk: { S: pk }, sk: { S: sk }, d: { S: JSON.stringify(d) }, u: { N: String(now()) }, by: { S: user.email }, n: { N: String(n) },
  expires_at: { N: String(Math.floor(now() / 1000) + KEEP_DAYS * 86400) } });
const read = i => { const [k, ...r] = i.sk.S.split('#'); return { k, id: r.join('#'), d: i.d ? JSON.parse(i.d.S) : {}, u: Number(i.u?.N || 0), by: i.by?.S || '', n: Number(i.n?.N || 0), cu: i.pk.S.slice(2) }; };
export const out = i => { const x = read(i); return { k: x.k, id: x.id, d: x.d, u: x.u, ...(x.k === 'set' ? { c: x.cu } : {}) }; };
const alive = i => !i.expires_at || Number(i.expires_at.N) > now() / 1000;
export async function query(req, pk, pre) {
  const rows = []; let from;
  for (let k = 0; k < 6; k++) {
    const r = await ddb(req, 'Query', { TableName: TABLE, KeyConditionExpression: pre ? 'pk = :p AND begins_with(sk, :s)' : 'pk = :p',
      ExpressionAttributeValues: { ':p': { S: pk }, ...(pre ? { ':s': { S: pre } } : {}) }, ...(from ? { ExclusiveStartKey: from } : {}) });
    rows.push(...r.Items.filter(alive)); from = r.LastEvaluatedKey; if (!from) break;
  }
  return rows;
}
const same = n => (n ? { ConditionExpression: 'n = :n', ExpressionAttributeValues: { ':n': { N: String(n) } } } : { ConditionExpression: 'attribute_not_exists(pk)' });
const put = (req, item, cond = {}) => ddb(req, 'PutItem', { TableName: TABLE, Item: item, ...cond });
async function batch(req, puts, dels = []) {
  let all = [...puts.map(Item => ({ PutRequest: { Item } })), ...dels.map(Key => ({ DeleteRequest: { Key } }))];
  while (all.length) {
    const r = await ddb(req, 'BatchWriteItem', { RequestItems: { [TABLE]: all.slice(0, 25) } });
    all = [...(r.UnprocessedItems?.[TABLE] || []), ...all.slice(25)];
  }
}
async function next(req, name, first) {
  const r = await ddb(req, 'UpdateItem', { TableName: TABLE, Key: { pk: { S: 'SEQ' }, sk: { S: name } }, UpdateExpression: 'SET #n = if_not_exists(#n, :f) + :one', ExpressionAttributeNames: { '#n': 'n' },
    ExpressionAttributeValues: { ':f': { N: String(first) }, ':one': { N: '1' } }, ReturnValues: 'UPDATED_NEW' });
  return Number(r.Attributes.n.N);
}

/* ---------- jobs: the sample jobs every browser starts with, and what was written over them ---------- */
const sampleJob = j => { const { dueIn, doneIn, ...rest } = j; return { ...rest, due: istDay(dueIn), done: doneIn != null ? istDay(doneIn) : null }; };
async function jobsOf(req, cu) {
  const m = new Map(HC.J0.filter(j => custOf(j.m) === cu).map(j => [j.id, { d: sampleJob(j), n: 0 }]));
  for (const i of await query(req, 'C#' + cu, 'job#')) { const x = read(i); m.set(x.id, { d: x.d, n: x.n }); }
  return m;
}
const keyOf = (cu, sk) => ({ pk: { S: 'C#' + cu }, sk: { S: sk } });

/* ---------- who may do what ---------- */
const owns = (u, m) => !!SITE_OF[m] && (u.role === 'admin' || u.role === 'customer' && custOf(m) === u.customer);
const runs = (u, m) => u.role === 'site' && custOf(m) === u.customer && SITE_OF[m] === u.site;
const refuse = (msg, status = 403) => Object.assign(new Error(msg), { status });
const need = (ok, msg, status) => { if (!ok) throw refuse(msg, status); };

/* Alerts live in the page (they are worked out from the machines' state), so the page names the ones a step settles. */
const marksOf = (b, cu, u) => {
  const m = b.marks && typeof b.marks === 'object' ? Object.entries(b.marks).slice(0, 12) : [], o = [];
  for (const [id, v] of m) if (/^(AL|LV|RP)-[A-Za-z0-9-]{1,40}$/.test(id) && v && ['seen', 'job', 'closed'].includes(v.s))
    o.push(row('C#' + cu, 'alert#' + id, { s: v.s, job: typeof v.job === 'string' && /^JB-\d{1,6}$/.test(v.job) ? v.job : null }, u));
  return o;
};

export const OPS = {
  /* The owner books a certified mechanic's free day. The day's row and the job are written together or not at all. */
  async book(req, u, b) {
    need(owns(u, b.m), 'You can only book for your own machines.');
    const cu = custOf(b.m), x = HC.MECH[b.mech]; need(x && x.covers.includes(SITE_OF[b.m]), 'That mechanic doesn’t cover this site.', 400);
    need(isDay(b.day), 'Pick a day.', 400); const d = daysFrom(b.day), dn = Math.round(dayUTC(b.day) / DAY);
    need(d >= 0 && d <= HC.CAL_DAYS + 1 && HC.mechBase(x, dn, new Date(dayUTC(b.day)).getUTCDay()) === 'free', `${x.name} isn’t free that day. Pick another.`, 409);
    const jobs = await jobsOf(req, cu), mine = [...jobs.values()].filter(j => j.d.m === b.m);
    need(!mine.some(j => j.d.s === 'sched'), 'This machine already has a booking.', 409);
    need(jobs.size < MAX_ROWS, 'Too many jobs.', 429);
    for (const s of HC.J0) if (s.mech === x.id && sampleJob(s).due === b.day) {              // a sample booking holds its day too, until it is changed
      const j = (custOf(s.m) === cu ? jobs : await jobsOf(req, custOf(s.m))).get(s.id);
      need(!(j && j.d.s === 'sched' && j.d.due === b.day && j.d.mech === x.id), `${x.name} is already booked that day. Pick another.`, 409);
    }
    const open = mine.find(j => j.d.s === 'todo'), f = HC.F[b.f] ? b.f : open?.d.f || null;
    const id = open ? open.d.id : 'JB-' + await next(req, 'job', 104);
    const job = { ...(open?.d || { id, m: b.m, f, task: f ? HC.F[f].job : 'Inspect the hydraulic system', created: now() }), s: 'sched', due: b.day, mech: x.id, who: x.name, cert: true, conf: false, booked: now(), note: txt(b.note, 500) };
    delete job.free;
    const jr = row('C#' + cu, 'job#' + id, job, u, (open?.n || 0) + 1), slot = { ...row('SLOT', `${x.id}#${b.day}`, { cu, job: id }, u), expires_at: { N: String(Math.floor(dayUTC(b.day) / 1000) + 7 * 86400) } };
    try {
      await ddb(req, 'TransactWriteItems', { TransactItems: [{ Put: { TableName: TABLE, Item: slot, ConditionExpression: 'attribute_not_exists(pk)' } }, { Put: { TableName: TABLE, Item: jr, ...same(open?.n) } }] });
    } catch (e) { if (e.code === 'taken') throw refuse(`${x.name} was just booked on that day. Pick another.`, 409); throw e; }
    const mk = marksOf(b, cu, u).map(i => { const d = JSON.parse(i.d.S); d.job = id; i.d.S = JSON.stringify(d); return i; });
    if (mk.length) await batch(req, mk);
    return [jr, ...mk];
  },
  /* The owner cancels: the mechanic's day is free again. */
  async cancel(req, u, b) {
    need(owns(u, b.m), 'You can only cancel your own bookings.');
    const cu = custOf(b.m), j = (await jobsOf(req, cu)).get(b.id); need(j && j.d.m === b.m && j.d.s === 'sched', 'That booking has changed.', 409);
    const jr = row('C#' + cu, 'job#' + b.id, { ...j.d, s: 'cx' }, u, j.n + 1);
    await put(req, jr, same(j.n));
    const mk = marksOf(b, cu, u); await batch(req, mk, [{ pk: { S: 'SLOT' }, sk: { S: `${j.d.mech}#${j.d.due}` } }]);
    return [jr, ...mk];
  },
  /* The mechanic confirms their own booking. */
  async confirm(req, u, b) {
    need(u.role === 'mechanic' && SITE_OF[b.m], 'Only the mechanic can confirm.');
    const cu = custOf(b.m), j = (await jobsOf(req, cu)).get(b.id); need(j && j.d.s === 'sched' && j.d.mech === u.mechanic, 'That booking has changed.', 409);
    const jr = row('C#' + cu, 'job#' + b.id, { ...j.d, conf: true }, u, j.n + 1); await put(req, jr, same(j.n)); return [jr];
  },
  /* The site manager says whether the machine will stand still for the mechanic that day. */
  async free(req, u, b) {
    need(runs(u, b.m), 'You can only answer for machines on your site.');
    const cu = custOf(b.m), j = (await jobsOf(req, cu)).get(b.id); need(j && j.d.m === b.m && j.d.s === 'sched', 'That booking has changed.', 409);
    const jr = row('C#' + cu, 'job#' + b.id, { ...j.d, free: b.v === true }, u, j.n + 1); await put(req, jr, same(j.n)); return [jr];
  },
  /* A job done: by the booked mechanic, or by an outside mechanic and written down by the owner. */
  async done(req, u, b) {
    need(SITE_OF[b.m], 'Unknown machine.', 400);
    const cu = custOf(b.m), jobs = await jobsOf(req, cu), rep = { found: txt(b.rep?.found, 500), did: txt(b.rep?.did, 500), parts: txt(b.rep?.parts, 300), fault: HC.F[b.rep?.fault] || b.rep?.fault === 'none' ? b.rep.fault : '' };
    need(isDay(b.day) && daysFrom(b.day) <= 0 && daysFrom(b.day) > -400, 'Pick the day the service was done (today or earlier).', 400);
    need(rep.found || rep.did, 'Say what was found or what was done.', 400);
    const cost = typeof b.cost === 'number' && b.cost > 0 && b.cost <= 5e6 ? Math.round(b.cost) : 0;
    let j;
    if (b.id) {
      j = jobs.get(b.id); need(j && j.d.m === b.m && j.d.s === 'sched', 'That booking has changed.', 409);
      need(u.role === 'mechanic' && j.d.mech === u.mechanic, 'Only the booked mechanic records this job.');
    } else {
      need(owns(u, b.m), 'Only the owner records an outside mechanic’s job.'); const w = txt(b.who, 80); need(w, 'Type the mechanic’s name.', 400);
      need(![...jobs.values()].some(x => x.d.m === b.m && x.d.s === 'sched'), 'A certified mechanic is booked on this machine. Cancel that booking first.', 409);
      j = { n: 0, d: { id: 'JB-' + await next(req, 'job', 104), m: b.m, f: null, task: 'Service by an outside mechanic', mech: null, who: w, cert: false, created: now() } };
    }
    const pf = b.id ? (HC.F[j.d.f] ? j.d.f : null) : HC.F[b.pf] ? b.pf : null;               // what HICORE had warned of, kept so that the warning can be judged
    const d = { ...j.d, s: 'done', done: b.day, doneAt: now(), rep, pf, fresh: true, conf: true }; if (HC.F[rep.fault]) d.f = rep.fault; if (cost) d.cost = cost; else delete d.cost;
    const jr = row('C#' + cu, 'job#' + d.id, d, u, j.n + 1); await put(req, jr, same(j.n));
    const mk = marksOf(b, cu, u).map(i => { const x = JSON.parse(i.d.S); x.job = d.id; i.d.S = JSON.stringify(x); return i; }); if (mk.length) await batch(req, mk);
    return [jr, ...mk];
  },
  /* After the repair: was HICORE's warning right? The owner says so, or the mechanic who did the job. */
  async verdict(req, u, b) {
    need(SITE_OF[b.m], 'Unknown machine.', 400); need(['yes', 'part', 'no'].includes(b.v), 'Pick an answer.', 400);
    const cu = custOf(b.m), j = (await jobsOf(req, cu)).get(b.id); need(j && j.d.m === b.m && j.d.s === 'done', 'That job has changed.', 409);
    need(owns(u, b.m) || u.role === 'mechanic' && j.d.mech === u.mechanic, 'Only the owner or the mechanic who did the job can answer.');
    const jr = row('C#' + cu, 'job#' + b.id, { ...j.d, ok: b.v, okBy: u.name }, u, j.n + 1); await put(req, jr, same(j.n)); return [jr];
  },
  /* The owner marks alerts as seen. */
  async mark(req, u, b) {
    need(u.role === 'customer' || u.role === 'admin', 'Only the owner marks alerts.');
    const cu = u.role === 'customer' ? u.customer : custOf(b.m); need(CUSTOMERS.includes(cu), 'Unknown machine.', 400);
    const mk = marksOf(b, cu, u); need(mk.length, 'Nothing to mark.', 400); await batch(req, mk); return mk;
  },
  /* The site manager's day: one machine, or the whole site. Written again when they correct it. */
  async log(req, u, b) {
    need(runs(u, b.m), 'You can only fill the log of your own site.'); need(isDay(b.day) && daysFrom(b.day) <= 1 && daysFrom(b.day) >= -7, 'That day can’t be filled any more.', 400);
    const r = row('C#' + u.customer, `log#${b.m}#${b.day}`, { ...LOG.cleanLog(b.log && typeof b.log === 'object' ? b.log : {}), by: u.name, t: now() }, u); await put(req, r); return [r];
  },
  async day(req, u, b) {
    need(u.role === 'site', 'Only the site manager fills this.'); need(isDay(b.day) && daysFrom(b.day) <= 1 && daysFrom(b.day) >= -7, 'That day can’t be filled any more.', 400);
    const r = row('C#' + u.customer, `day#${u.site}#${b.day}`, { ...LOG.cleanDay(b.log && typeof b.log === 'object' ? b.log : {}), by: u.name, t: now() }, u); await put(req, r); return [r];
  },
  /* Something an operator noticed: it becomes an alert for the owner. The page makes the number, so a report sent twice
     (no signal, then again) is stored once. */
  async report(req, u, b) {
    need(runs(u, b.m), 'You can only report on your own site.'); need(LOG.isFeel(b.f) && /^RP-[a-z0-9]{8,16}$/.test(b.id || ''), 'Pick what was noticed.', 400);
    const at = typeof b.t === 'number' && now() - b.t < 7 * DAY && b.t <= now() + 60000 ? Math.round(b.t) : now();
    const r = row('C#' + u.customer, 'report#' + b.id, { m: b.m, k: b.f, note: txt(b.note, 200), by: u.name, t: at }, u);
    try { await put(req, r, same(0)); } catch (e) { if (e.code !== 'taken') throw e; }
    return [r];
  },
  /* What a day with a machine down costs the owner. */
  async down(req, u, b) {
    need(u.role === 'customer', 'Only the owner sets this.'); need(typeof b.v === 'number' && b.v >= 0 && b.v <= 1e7, 'Type an amount in rupees.', 400);
    const r = row('C#' + u.customer, 'set#down', { v: Math.round(b.v) }, u); await put(req, r); return [r];
  },
  /* The owner's own price for a repair or a part, on the 20-tonne scale. From that day it moves with the market; v null
     goes back to the market's price. */
  async rate(req, u, b) {
    need(u.role === 'customer', 'Only the owner sets prices.'); need(RATES.includes(b.k), 'Unknown price.', 400);
    need(b.v === null || typeof b.v === 'number' && b.v >= 1 && b.v <= 1e7, 'Type an amount in rupees.', 400);
    const r = row('C#' + u.customer, 'set#rate-' + b.k, b.v === null ? { v: null } : { v: Math.round(b.v * 100) / 100, day: istDay() }, u); await put(req, r); return [r];
  },
  /* Start the demo afresh: an owner's own records, or everyone's for the HICORE admin. */
  async reset(req, u) {
    need(u.role === 'customer' || u.role === 'admin', 'Only an owner or HICORE can reset.');
    const cus = u.role === 'admin' ? CUSTOMERS : [u.customer], rows = (await Promise.all(cus.map(c => query(req, 'C#' + c)))).flat(), slots = await query(req, 'SLOT');
    await batch(req, [], [...rows, ...slots.filter(s => cus.includes(JSON.parse(s.d.S).cu))].map(i => ({ pk: i.pk, sk: i.sk }))); return [];
  }
};

/* ---------- what each kind of user may read ---------- */
export async function visible(req, u) {
  const own = u.role === 'customer' || u.role === 'site', rows = (await Promise.all((own ? [u.customer] : CUSTOMERS).map(c => query(req, 'C#' + c)))).flat();
  if (u.role === 'admin' || u.role === 'customer') return rows;
  const x = rows.map(i => [i, read(i)]), at = r => r.d.m || r.id.split('#')[0];
  if (u.role === 'site') return x.filter(([, r]) => r.k === 'day' ? r.id.startsWith(u.site + '#') : ['log', 'report', 'job'].includes(r.k) && SITE_OF[at(r)] === u.site).map(p => p[0]);
  const mine = new Set([...HC.J0.filter(j => j.mech === u.mechanic).map(j => j.m), ...x.filter(([, r]) => r.k === 'job' && r.d.mech === u.mechanic && r.d.s !== 'cx').map(([, r]) => r.d.m)]), sites = new Set([...mine].map(m => SITE_OF[m]));
  return x.filter(([, r]) => r.k === 'job' ? r.d.mech === u.mechanic : r.k === 'day' ? sites.has(r.id.split('#')[0]) : ['log', 'report'].includes(r.k) && mine.has(at(r))).map(p => p[0]);
}

/* Writes, reads and deletes one test record the way the actions above do; /api/session?check=1 asks for it. */
export async function selfTest(req) {
  const u = { email: 'check' }, id = 'x' + now().toString(36), steps = [], pk = 'CHECK', done = s => steps.push(s);
  await put(req, row(pk, id, { a: 1 }, u), same(0)); done('write');
  try { await put(req, row(pk, id, { a: 2 }, u), same(0)); throw new Error('a second write was not refused'); } catch (e) { if (e.code !== 'taken') throw e; } done('second write refused');
  await put(req, row(pk, id, { a: 3 }, u, 2), same(1));
  if (!(await query(req, pk, id)).some(i => read(i).d.a === 3)) throw new Error('not read back'); done('read');
  await next(req, 'check', 0); done('count');
  try { await ddb(req, 'TransactWriteItems', { TransactItems: [{ Put: { TableName: TABLE, Item: row(pk, id, {}, u), ConditionExpression: 'attribute_not_exists(pk)' } }, { Put: { TableName: TABLE, Item: row(pk, id + 'b', {}, u) } }] }); throw new Error('a double booking was not refused'); } catch (e) { if (e.code !== 'taken') throw e; } done('double booking refused');
  await batch(req, [], [{ pk: { S: pk }, sk: { S: id } }]); if ((await query(req, pk, id)).length) throw new Error('not deleted'); done('delete');
  return steps;
}
