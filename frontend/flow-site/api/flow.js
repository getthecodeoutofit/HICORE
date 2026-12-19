// HICORE data-flow gateway (a Vercel Function, served at /api/flow). Feeds the flow page (index.html).
//
// Same idea as api/data.js: the browser asks this function, the function adds the secret token on the server and
// calls GET /flow on the HICORE cloud API, so visitors never see the token or the AWS address.
//
// Rules it enforces:
//   - GET only, no query settings except Vercel's own _vercel... ones. Nothing a visitor sends reaches the cloud.
//   - Only machine IDs in the form SEM-0007, and only the fields listed below (each checked for its type), are passed on.
//   - Cloud access in api/_aws.js: HICORE_CLOUD_URL, and the API token read keylessly through AWS.

import { cloud, forgetToken } from './_aws.js';

const FRAME_FIELDS = ['ts', 'seq', 'state', 'boot', 'unit', 'source', 'received_ms', 'expires_at', 'q', 'src',
  'oil_temperature_c', 'oil_flow_lpm', 'oil_level_pct', 'pump_vibration_rms_mm_s', 'pump_case_drain_flow_lpm',
  'oil_particles_ge_4um_per_ml', 'pump_inlet_pressure_bar_g', 'pump_outlet_pressure_bar_g', 'filter_inlet_pressure_bar_g',
  'filter_outlet_pressure_bar_g', 'oil_water_saturation_pct', 'oil_air_index', 'engine_speed_rpm', 'op_hours',
  'filter_delta_p_bar', 'pump_pressure_rise_bar'];
const SERIES = ['sim_runs', 'push_calls', 'push_errors', 'iot_publish', 'rule_matches', 'ingest_calls', 'ingest_errors', 'rows_written',
  'api_calls', 'assess_runs', 'assess_errors'];
const PARTS = ['pump', 'filter', 'oil', 'heat', 'cav'];
const NORMAL_FIELDS = FRAME_FIELDS.slice(10).filter(k => k !== 'op_hours');

const validId = v => typeof v === 'string' && /^[A-Z]{3}-\d{4}$/.test(v);
const pick = (r, keys) => Object.fromEntries(keys.filter(k => r && Object.hasOwn(r, k)).map(k => [k, r[k]]));
const str = (v, n = 300) => typeof v === 'string' ? v.slice(0, n) : null;
const num = v => typeof v === 'number' && Number.isFinite(v) ? v : null;
const numMap = (o, keys) => o && typeof o === 'object' ? Object.fromEntries(keys.filter(k => num(o[k]) != null).map(k => [k, o[k]])) : null;

// What the health models wrote for one machine: every field checked for its type, nested ones too.
function status(st) {
  if (!st || typeof st !== 'object') return {};
  const p = st.pattern && typeof st.pattern === 'object' ? st.pattern : null, sf = st.sensor_fault && typeof st.sensor_fault === 'object' ? st.sensor_fault : null;
  const lr = st.learning && typeof st.learning === 'object' ? st.learning : null;
  return {
    condition: str(st.condition, 12), assessed_at: str(st.assessed_at, 30), last_reading_at: str(st.last_reading_at, 30),
    placeholder: st.placeholder === true, note: str(st.note), health: num(st.health), problem: str(st.problem, 12),
    model_version: str(st.model_version, 12), inspect_now: st.inspect_now === true,
    learning: lr ? { hours_done: num(lr.hours_done), hours_needed: num(lr.hours_needed) } : null,
    sensor_fault: sf ? { sensor: str(sf.sensor, 60), reason: str(sf.reason), value: str(sf.value, 80) } : null,
    pattern: p ? { fault: str(p.fault, 12), learned_from: num(p.learned_from), model: str(p.model, 40), message: str(p.message),
      probability: num(p.probability),
      closest: Array.isArray(p.closest) ? p.closest.slice(0, 3).map(c => ({ machine: str(c?.machine, 20), similarity: num(c?.similarity) })) : [] } : null,
    part_scores: numMap(st.part_scores, PARTS),
    evidence: Array.isArray(st.evidence) ? st.evidence.slice(0, 3).filter(e => Array.isArray(e)).map(e => [str(e[0], 80), num(e[1])]) : [],
    normal: numMap(st.normal, NORMAL_FIELDS), readings: numMap(st.readings, NORMAL_FIELDS),
    service_hours: Array.isArray(st.service_hours) ? st.service_hours.slice(0, 2).map(num) : null
  };
}
const nums = a => Array.isArray(a) ? a.slice(0, 60).map(v => typeof v === 'number' ? v : null) : [];
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    'X-HICORE-Server-Time': String(Date.now()) }
});

// Reads per minute from everyone (dashboards and flow pages), counted by the cloud itself.
function activity(a) {
  if (!a || !Array.isArray(a.minutes)) return null;
  const ints = v => Array.isArray(v) ? v.slice(0, 16).map(x => Number.isInteger(x) && x >= 0 ? x : 0) : [];
  return { minutes: ints(a.minutes), dashboard: ints(a.dashboard), flow: ints(a.flow),
    last_dashboard_ms: num(a.last_dashboard_ms) };
}

function clean(d) {
  const m = d.metrics || {};
  return {
    v: 1,
    server_ms: typeof d.server_ms === 'number' ? d.server_ms : Date.now(),
    sim: { last_run_utc: str(d.sim?.last_run_utc, 30) },
    activity: activity(d.activity),
    control: { connected: d.control?.connected === true, source: d.control?.source === 'cloud' ? 'cloud' : 'outside',
      since: str(d.control?.since, 30), until: str(d.control?.until, 30) },
    senders: { last_received_ms: typeof d.senders?.last_received_ms === 'number' ? d.senders.last_received_ms : null,
      sources: Array.isArray(d.senders?.sources) ? d.senders.sources.slice(0, 5).map(x => str(x, 30)) : [] },
    machines: d.machines.filter(x => validId(x?.machine_id)).slice(0, 200).map(x => ({
      machine_id: x.machine_id, customer: x.machine_id.slice(0, 3), site: str(x.site, 10), type: str(x.type, 60),
      received_ms: typeof x.received_ms === 'number' ? x.received_ms : null,
      frames: Array.isArray(x.frames) ? x.frames.slice(0, 6).map(f => pick(f, FRAME_FIELDS)) : [],
      status: status(x.status)
    })),
    metrics: {
      period_s: 60,
      minutes_utc: Array.isArray(m.minutes_utc) ? m.minutes_utc.slice(0, 60).filter(s => /^\d\d:\d\d$/.test(s)) : [],
      series: Object.fromEntries(SERIES.map(k => [k, nums(m.series?.[k])])),
      read_at_ms: typeof m.read_at_ms === 'number' ? m.read_at_ms : null
    }
  };
}

export async function GET(request) {
  const q = new URL(request.url).searchParams;
  if ([...q.keys()].some(k => !k.startsWith('_vercel'))) return json({ error: 'Unknown route' }, 404);
  const c = await cloud(request);
  if (!c) return json({ error: 'HICORE cloud not connected yet' }, 503);
  if (c === 'invalid') return json({ error: 'HICORE cloud address is not valid' }, 503);
  try {
    const r = await fetch(c.base + '/flow', {
      method: 'GET', headers: { Authorization: `Bearer ${c.token}` },
      redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10000)
    });
    if (r.status === 401 || r.status === 403) { forgetToken(); return json({ error: 'HICORE cloud did not accept the token' }, 503); }
    if (r.status === 404) return json({ error: 'The cloud has no /flow route yet' }, 503);
    if (!r.ok) return json({ error: 'HICORE cloud unavailable' }, 502);
    const d = await r.json();
    if (!d || d.v !== 1 || !Array.isArray(d.machines)) return json({ error: 'Unexpected answer from the HICORE cloud' }, 502);
    return json(clean(d));
  } catch {
    return json({ error: 'HICORE cloud unavailable' }, 502);
  }
}

const noWrite = () => json({ error: 'Read-only' }, 405);
export const POST = noWrite;
export const PUT = noWrite;
export const PATCH = noWrite;
export const DELETE = noWrite;
