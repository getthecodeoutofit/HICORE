// The outside sender: runs the demo fleet's physics here on Vercel (outside AWS) and posts one minute of
// readings to the cloud's web entrance (POST /telemetry), exactly as the Colab notebook or a laptop script would.
//
// POST /api/sender   (no body)   -> {"minute", "sent", "stored", "duplicates", "rejected"} or {"idle": why}
// GET  /api/sender               -> {"source", "connected", "last_minute"}
//
// It is ticked once a minute by the cloud's own clock (Lambda hicore-outside-tick on the schedule
// hicore-outside-every-minute, which hicore-switch runs only while connected with source "outside" and which ends
// at the connection's end time), so it runs the same whether or not anyone has a page open. It does nothing unless
// the cloud is connected AND the chosen source is "outside", so it needs no password of its own: it cannot start
// anything, and a minute is sent at most once however often it is called (each machine's state carries the minute
// it last ran, and a repeated minute produces the same frames, which the cloud stores only once).
import { ddb, ssmParam, cloud, readControl } from './_aws.js';
import { MACHINES, SITES } from './_fleet.js';
import { Machine, rng } from './_physics.js';

const STATE_TABLE = 'hicore_sim_state';
const PUSH_PARAM = '/hicore/push-token';
const SEED = 7;
const T0 = Date.UTC(2026, 10, 14, 18, 30);   // 15 Nov 2026 00:00 IST: day 0 of the 30-day fault window
const KEYS = ['T', 'water', 'clog', 'state', 'dwell', 'op_hours', 'seq'];

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
});

async function loadStates(request) {
  const Keys = MACHINES.map(m => ({ machine_id: { S: m.id } }));
  const r = await ddb(request, 'BatchGetItem', { RequestItems: { [STATE_TABLE]: { Keys } } });
  const out = {};
  for (const i of (r.Responses?.[STATE_TABLE] || [])) out[i.machine_id.S] = JSON.parse(i.s.S);
  return out;
}

// One minute for every machine: restore its state, advance six 10 s steps, and return the message and new state.
function runMinute(states, minute) {
  const messages = [], puts = [];
  for (const m of MACHINES) {
    const st = states[m.id];
    if (st && st.minute >= minute) continue;               // this minute (or a later one) already ran
    const mc = new Machine(m, SITES[m.site].alt);
    if (st) for (const k of KEYS) if (st[k] !== undefined) mc[k] = st[k];
    const r = rng(`${SEED}-${m.id}-${minute}`);
    const frames = [];
    for (let k = 0; k < 6; k++) {
      const tMs = (minute - 1) * 60000 + k * 10000;          // the minute that just ended, so nothing is in the future
      const tH = (tMs - T0) / 3600000;
      const fr = mc.step(tH, Math.floor(tH / 24), 10, r);
      if (m.sensor === 'Oil temperature') fr.oil_temperature_c = -127.0;   // disconnected one-wire probe
      else if (m.sensor === 'Oil flow') fr.oil_flow_lpm = 96.0;            // stuck sensor
      fr.ts = new Date(tMs).toISOString().replace('.000Z', 'Z');
      fr.seq = mc.seq;
      frames.push(fr);
    }
    const s = Object.fromEntries(KEYS.map(k => [k, mc[k]]));
    s.minute = minute;
    puts.push({ PutRequest: { Item: { machine_id: { S: m.id }, s: { S: JSON.stringify(s) } } } });
    if (!m.silent) messages.push({ v: 1, machine_id: m.id, unit: m.unit, source: 'outside', boot: 1, frames });
  }
  return { messages, puts };
}

export async function GET(request) {
  try {
    const c = await readControl(request);
    const states = c.connected && c.source === 'outside' ? await loadStates(request) : {};
    const last = Math.max(0, ...Object.values(states).map(s => s.minute || 0)) || null;
    return json({ connected: c.connected, source: c.source, until: c.until,
      last_minute_utc: last ? new Date(last * 60000).toISOString() : null });
  } catch {
    return json({ error: 'Could not read the outside sender.' }, 502);
  }
}

export async function POST(request) {
  try {
    const c = await readControl(request);
    if (!c.connected) return json({ idle: 'The cloud is disconnected.' });
    if (c.source !== 'outside') return json({ idle: 'The cloud simulator is the source right now.' });

    const cl = await cloud(request);
    if (!cl || cl === 'invalid') return json({ error: 'The cloud address is not set on this site.' }, 503);
    const minute = Math.floor(Date.now() / 60000);
    const { messages, puts } = runMinute(await loadStates(request), minute);
    if (!puts.length) return json({ minute: new Date(minute * 60000).toISOString(), sent: 0, note: 'This minute was already sent.' });

    const pushToken = await ssmParam(request, PUSH_PARAM);
    const r = await fetch(`${cl.base}/telemetry`, {
      method: 'POST', signal: AbortSignal.timeout(12000),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${pushToken}` },
      body: JSON.stringify({ messages })
    });
    const answer = await r.json().catch(() => ({}));
    if (!r.ok) return json({ error: `The cloud refused the readings (${r.status}).`, detail: answer.error || null }, 502);
    for (let j = 0; j < puts.length; j += 25)                    // keep the physics state only after the cloud took it
      await ddb(request, 'BatchWriteItem', { RequestItems: { [STATE_TABLE]: puts.slice(j, j + 25) } });
    return json({ minute: new Date(minute * 60000).toISOString(), sent: messages.length, ...answer });
  } catch (e) {
    console.error('sender', e?.message);
    return json({ error: 'The outside sender failed this minute.' }, 500);
  }
}

const notAllowed = () => json({ error: 'Not allowed' }, 405);
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;

