// The lab board's way into the HICORE cloud (a Vercel Function, served at /api/device).
//
// The "Connect board" page (bridge.html) reads the board's USB serial port in Chrome or Edge and posts each frame
// the board prints (@HICORE {...}) here; this function hands it to the cloud's web entrance (POST /telemetry), the
// same entrance the outside sender uses, and answers with the cloud's current grade for the machine, which the page
// writes back to the board for its status light.
//
//   GET  -> {ready, server_ms, connected, source, until}  anyone may look; nothing changes. server_ms lets the page
//                                                         set the board's clock even if the lab PC's clock is wrong.
//   POST {password, check: true}                         -> {ok: true}: only tests the password
//   POST {password, message}                             message = the board's line, parsed
//        -> {stored, duplicates, rejected, dropped, resync, verdict, health, learning, server_ms}
//
// Why through here and not straight from the lab PC to AWS: the cloud's write key (SSM /hicore/push-token) never
// leaves AWS and this function. The page only knows the operator password, so only the people who may start the
// cloud can feed it. The message must be the rig's: machine HCL-0001 (or TST-0001 for tests), at most 6 frames, only
// the cloud's own fields, each a number or null. A frame stamped more than 5 minutes from now is dropped and the
// page is told to re-send the time to the board (resync).
import { ssmParam, forgetParam, cloud, readControl } from './_aws.js';
import { json, operatorBody } from './_auth.js';

const PUSH_PARAM = '/hicore/push-token';
const MACHINES = ['HCL-0001', 'TST-0001'];
export const FIELDS = ['oil_temperature_c', 'oil_flow_lpm', 'oil_level_pct', 'pump_vibration_rms_mm_s',
  'pump_case_drain_flow_lpm', 'oil_particles_ge_4um_per_ml', 'pump_inlet_pressure_bar_g', 'pump_outlet_pressure_bar_g',
  'filter_inlet_pressure_bar_g', 'filter_outlet_pressure_bar_g', 'oil_water_saturation_pct', 'oil_air_index',
  'engine_speed_rpm'];
const STATES = ['dig', 'travel', 'idle', 'off'];
const TS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const MAX_SKEW_MS = 5 * 60 * 1000;
const isNum = v => typeof v === 'number' && Number.isFinite(v);

// The board's message reduced to what the cloud stores. Diagnostics the cloud ignores ("rig", "build") stay behind.
export function clean(msg, now) {
  if (!msg || typeof msg !== 'object' || msg.v !== 1 || !MACHINES.includes(msg.machine_id) ||
      !Array.isArray(msg.frames) || msg.frames.length < 1 || msg.frames.length > 6) return null;
  const out = { v: 1, machine_id: msg.machine_id, unit: typeof msg.unit === 'string' ? msg.unit.slice(0, 32) : null,
    source: 'rig', boot: Number.isInteger(msg.boot) && msg.boot >= 0 ? msg.boot : 0, frames: [] };
  let dropped = 0, resync = false;
  for (const f of msg.frames) {
    if (!f || typeof f !== 'object' || !Number.isInteger(f.seq) || f.seq < 0) { dropped++; continue; }
    const t = typeof f.ts === 'string' && TS.test(f.ts) ? Date.parse(f.ts) : NaN;
    if (!(Math.abs(t - now) <= MAX_SKEW_MS)) { dropped++; resync = true; continue; }   // no time, or the board's clock is off
    const g = { ts: f.ts, seq: f.seq, state: STATES.includes(f.state) ? f.state : null,
      op_hours: isNum(f.op_hours) && f.op_hours >= 0 ? f.op_hours : null };
    let ok = true;
    for (const k of FIELDS) {
      const v = f[k] === undefined ? null : f[k];
      if (v !== null && !isNum(v)) { ok = false; break; }
      g[k] = v;
    }
    if (ok) out.frames.push(g); else dropped++;
  }
  return { message: out, dropped, resync };
}

// The cloud's grade for the machine, read at most once a minute per server instance (the cloud grades once a minute).
const grades = new Map();                   // machine -> [answer, read at]
async function grade(cl, mid) {
  const hit = grades.get(mid);
  if (hit && Date.now() - hit[1] < 60000) return hit[0];
  let g = { verdict: 'nodata', health: null, learning: null };
  try {
    const r = await fetch(`${cl.base}/machines/${encodeURIComponent(mid)}/status`, {
      headers: { Authorization: `Bearer ${cl.token}` }, signal: AbortSignal.timeout(6000) });
    if (r.status === 404) g = { verdict: 'learning', health: null, learning: null };     // not graded yet: still new to the cloud
    else if (r.ok) {
      const s = await r.json();
      g = { verdict: s.learning ? 'learning' : (['ok', 'plan', 'act', 'nodata'].includes(s.condition) ? s.condition : 'nodata'),
        health: isNum(s.health) ? s.health : null, learning: s.learning || null };
    }
  } catch { /* keep "nodata" */ }
  grades.set(mid, [g, Date.now()]);
  return g;
}

export async function GET(request) {
  const ready = !!process.env.FLOW_SWITCH_PASSWORD;
  let c = { connected: false, source: null, until: null };
  try { c = await readControl(request); } catch { /* shown as disconnected */ }
  return json({ ready, server_ms: Date.now(), connected: !!c.connected, source: c.source || null, until: c.connected ? c.until || null : null });
}

export async function POST(request) {
  const [body, refuse] = await operatorBody(request, 16000);
  if (refuse) return refuse;
  if (body?.check === true) return json({ ok: true });
  const now = Date.now();
  const c = clean(body?.message, now);
  if (!c) return json({ error: 'Not a HICORE rig message (machine HCL-0001, 1 to 6 frames).' }, 400);
  const base = { dropped: c.dropped, resync: c.resync, server_ms: now };
  try {
    const ctl = await readControl(request);
    if (!ctl.connected) return json({ ...base, error: 'The HICORE cloud is disconnected.', connected: false }, 423);
    const cl = await cloud(request);
    if (!cl || cl === 'invalid') return json({ ...base, error: 'The cloud address is not set on this site.' }, 503);
    let answer = { stored: 0, duplicates: 0, rejected: 0 };
    if (c.message.frames.length) {
      const pushToken = await ssmParam(request, PUSH_PARAM);
      const r = await fetch(`${cl.base}/telemetry`, {
        method: 'POST', signal: AbortSignal.timeout(12000),
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${pushToken}` },
        body: JSON.stringify({ messages: [c.message] })
      });
      answer = await r.json().catch(() => ({}));
      if (r.status === 401) { forgetParam(PUSH_PARAM); return json({ ...base, error: 'The cloud did not accept the write key.' }, 502); }
      if (r.status === 423) return json({ ...base, error: 'The HICORE cloud is disconnected.', connected: false }, 423);
      if (!r.ok) return json({ ...base, error: `The cloud refused the frame (${r.status}).` }, 502);
    }
    return json({ ...base, connected: true, stored: answer.stored | 0, duplicates: answer.duplicates | 0,
      rejected: answer.rejected | 0, ...(await grade(cl, c.message.machine_id)) });
  } catch (e) {
    console.error('device', e?.message);
    return json({ ...base, error: 'Could not reach the HICORE cloud.' }, 502);
  }
}

const notAllowed = () => json({ error: 'Not allowed' }, 405);
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
