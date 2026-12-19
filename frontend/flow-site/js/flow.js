/* HICORE cloud data-flow page.
   Live: asks /api/flow (this website's own server route) every 5 s. That route adds the API key on the server and
   calls GET /flow on the HICORE cloud API, which reads the newest message of each machine from DynamoDB, the
   status rows, and AWS's per-minute counters. Nothing here ever holds a key.
   Replay: when the page carries window.HICORE_REPLAY (a recording of real traffic), it plays that instead, at 6x speed.
   Connection: /api/switch says whether the cloud is connected and which source feeds it; changing either needs the
   operator password, checked on the server. Nothing on this page drives the cloud: the outside sender is ticked by
   the cloud's own clock, and the read dots come from the cloud's count of every dashboard and flow-page read, so
   every viewer sees the same flow.
   Building blocks: get data -> notice new messages and new grading runs -> move dots -> refresh counts, minute bars,
   the health models' fleet summary, the fleet and the "follow one reading" panels. */
{
const POLL_MS = 5000;
const REPLAY = window.HICORE_REPLAY || null;

// ---------- fixed facts about the fleet and the pipeline ----------
const SITES = [['chn', 'Chennai', 'Oragadam quarry'], ['mum', 'Mumbai', 'Metro construction'], ['pdp', 'Paradip', 'Port yard'],
  ['kjr', 'Keonjhar', 'Iron-ore mine'], ['jsm', 'Jaisalmer', 'Solar-park earthworks'], ['leh', 'Leh', 'Highway project'],
  ['ghy', 'Guwahati', 'Flood-control works'], ['lab', 'HICORE lab', 'Test rig']];
const FLEET = { 'SEM-0003': 'chn', 'SEM-0001': 'chn', 'SEM-0006': 'chn', 'SEM-0008': 'chn', 'SEM-0002': 'mum', 'SEM-0005': 'mum',
  'SEM-0007': 'mum', 'SEM-0004': 'pdp', 'SEM-0009': 'pdp', 'SMN-0001': 'kjr', 'SMN-0002': 'kjr', 'SMN-0003': 'kjr',
  'SMN-0004': 'kjr', 'SMN-0005': 'kjr', 'SIP-0003': 'jsm', 'SIP-0004': 'jsm', 'SIP-0007': 'jsm', 'SIP-0001': 'leh',
  'SIP-0005': 'leh', 'SIP-0008': 'leh', 'SIP-0002': 'ghy', 'SIP-0006': 'ghy', 'HCL-0001': 'lab' };
const CUST = { SEM: 'Sample Earthmovers', SMN: 'Sample Mining', SIP: 'Sample Infra', HCL: 'HICORE lab' };
const SILENT = { 'SEM-0004': 'Silent on purpose: shows how the dashboard handles a machine that stops reporting',
  'HCL-0001': 'The HICORE lab rig. It will send through the web entrance once its unit is built and wired.' };
const COND = { ok: 'Good', plan: 'Plan a service', act: 'Act now', nodata: 'No data' };
const FAULT = { pump: 'Pump wear', filter: 'Return filter clogging', contam: 'Oil contamination', heat: 'Overheating',
  cav: 'Pump cavitation', water: 'Water in the oil', oil: 'Oil breakdown' };
const PART = [['pump', 'Pump'], ['filter', 'Return filter'], ['oil', 'Oil condition'], ['heat', 'Cooling'], ['cav', 'Pump suction']];
const RULE_SQL = "SELECT *, topic(3) AS topic_machine, timestamp() AS received_ms FROM 'hicore/+/+/telemetry'";

// Sensor values as the device sends them (same order as the ingest function's range check).
const RAW = [['oil_temperature_c', 'Oil temperature', '°C'], ['oil_flow_lpm', 'Oil flow', 'L/min'], ['oil_level_pct', 'Oil level', '%'],
  ['pump_vibration_rms_mm_s', 'Pump vibration', 'mm/s'], ['pump_case_drain_flow_lpm', 'Case drain flow', 'L/min'],
  ['oil_particles_ge_4um_per_ml', 'Particles ≥ 4 µm', 'per mL'], ['pump_inlet_pressure_bar_g', 'Pump inlet', 'bar(g)'],
  ['pump_outlet_pressure_bar_g', 'Pump outlet', 'bar(g)'], ['filter_inlet_pressure_bar_g', 'Filter inlet', 'bar(g)'],
  ['filter_outlet_pressure_bar_g', 'Filter outlet', 'bar(g)'], ['oil_water_saturation_pct', 'Water in oil', '% sat'],
  ['oil_air_index', 'Air in oil', 'index'], ['engine_speed_rpm', 'Engine speed', 'rpm'], ['op_hours', 'Engine hours', 'h']];
const DERIVED = [['filter_delta_p_bar', 'Filter pressure drop', 'bar', 'inlet − outlet'], ['pump_pressure_rise_bar', 'Pump pressure rise', 'bar', 'outlet − inlet']];

// The stages. h/v = centre in the wide and the phone drawing.
const NODES = [
  { id: 'sim', n: 1, t: 'Cloud simulator', s: 'hicore-sim · every minute', short: 'Simulator', svc: 'AWS Lambda, started by EventBridge Scheduler',
    p: 'Plays 21 excavators inside AWS. Each minute it moves each machine’s simulated hydraulics on by six 10-second steps and sends one message per machine. The real HICORE unit will take its place.', h: [150, 95], v: [150, 60] },
  { id: 'iot', n: 2, t: 'IoT Core', s: 'message broker', svc: 'AWS IoT Core',
    p: 'Receives every message on a topic named after the customer and the machine, such as hicore/SEM/SEM-0003/telemetry. A real unit will connect here over MQTT with its own certificate.', h: [375, 95], v: [150, 185] },
  { id: 'rule', n: 3, t: 'IoT rule', s: 'hicore_ingest', svc: 'AWS IoT rules engine',
    p: 'A one-line SQL filter on the topic. It adds which machine the topic names and the moment IoT Core received the message, then hands it on.', h: [600, 95], v: [150, 310] },
  { id: 'ingest', n: 4, t: 'Ingest', s: 'hicore-ingest function', svc: 'AWS Lambda',
    p: 'Checks the machine in the message matches the topic, splits the six frames, flags physically impossible values against fixed limits (kept, never dropped; a simple range check, not a learned model), works out the two pressure differences and ignores duplicates.', h: [825, 95], v: [150, 435] },
  { id: 'db', n: 5, t: 'Readings table', s: 'hicore_readings', svc: 'Amazon DynamoDB',
    p: 'One row per 10-second frame, found by machine and time. Rows delete themselves after 90 days.', h: [1050, 95], v: [150, 560] },
  { id: 'assess', n: 6, t: 'Health models', s: 'hicore-assess · every minute', sn: 'every minute', short: 'Health', svc: 'AWS Lambda with numpy, started by EventBridge Scheduler; trained models kept in S3',
    p: 'Every minute it reads each machine’s new rows and runs two trained models. Layer 1 knows each machine’s own normal, fitted from its first 50 running hours, and turns drift away from it into a health score from 0 to 100 for each part. Layer 2 compares the machine’s last 7 days with faults learned across a training fleet and names the closest pattern. The answer goes to the status table that the dashboard reads.', h: [1050, 315], v: [335, 675] },
  { id: 'api', n: 7, t: 'API', s: 'locked with a key', svc: 'Amazon API Gateway + hicore-auth',
    p: 'The only door into the cloud from outside. It checks the secret key first, then serves machine status to the dashboard and the latest rows to this page.', h: [750, 315], v: [150, 790] },
  { id: 'web', n: 8, t: 'Website servers', s: 'Vercel functions', svc: 'Vercel: hicorev1 for the dashboard, hicore-flow for this page',
    p: 'Add the secret key on the server and pass only the allowed fields on, so the key never reaches a browser.', h: [450, 315], v: [150, 915] },
  { id: 'browser', n: 9, t: 'Readers', s: 'dashboards · flow pages', svc: 'Every browser reading the cloud',
    p: 'Everyone reading the cloud: each signed-in dashboard (the fleet every 30 seconds, an open machine every 10) and each open copy of this page (every 5 seconds). The cloud counts every read itself, so the green dots and these counts are the same for every viewer.', h: [150, 315], v: [150, 1040] },
];
const EDGES = [
  ['sim', 'iot', 'publish', 'write'], ['iot', 'rule', 'topic match', 'write'], ['rule', 'ingest', 'invoke', 'write'],
  ['ingest', 'db', '6 rows', 'write'], ['db', 'assess', 'new rows', 'model'], ['assess', 'api', 'status', 'model'],
  ['db', 'api', 'GET /flow', 'read'], ['api', 'web', 'key checked', 'read'], ['web', 'browser', 'no key', 'read']];
const WRITE_ROUTE = ['sim', 'iot', 'rule', 'ingest', 'db'], READ_ROUTE = ['db', 'api', 'web', 'browser'], MODEL_ROUTE = ['db', 'assess', 'api'];

// The first four stages differ with the source. The cloud simulator's are written above; the outside sender's here.
const ROUTE_TEXT = {
  cloud: Object.fromEntries(NODES.slice(0, 4).map(n => [n.id, { t: n.t, s: n.s, short: n.short, svc: n.svc, p: n.p }])),
  outside: {
    sim: { t: 'Outside sender', s: 'flow site · every minute', short: 'Sender', svc: 'Vercel function /api/sender, asked once a minute by the cloud’s clock (hicore-outside-tick)',
      p: 'Runs the same hydraulic physics as the cloud simulator, but outside AWS, the way the Colab notebook, a laptop script or the rig will. Once a minute it sends one message per machine in a single request. It runs while the cloud is connected with this source chosen, whether or not anyone has a page open.' },
    iot: { t: 'Web entrance', s: 'POST /telemetry', svc: 'Amazon API Gateway',
      p: 'The cloud’s plain web door for senders outside AWS. It needs no device certificate, so the next stage checks a separate write key before anything is stored.' },
    rule: { t: 'Write key check', s: 'hicore-push', svc: 'AWS Lambda',
      p: 'Checks the write key (kept in AWS Systems Manager, separate from the dashboard’s read key), refuses everything while the cloud is disconnected, and accepts only known machines, at most 30 messages a request.' },
    ingest: { t: 'Store', s: 'hicore-push', svc: 'AWS Lambda',
      p: 'Splits each message into its six frames, flags physically impossible values against fixed limits (kept, never dropped), works out the two pressure differences and ignores duplicates, exactly as the ingest function does for IoT Core.' }
  }
};
const EDGE_TEXT = { cloud: ['publish', 'topic match', 'invoke', '6 rows'], outside: ['HTTPS POST', 'invoke', 'key ok', '6 rows'] };
let source = 'cloud';
function applySource(src) {
  if (src !== 'cloud' && src !== 'outside') return;
  if (src === source && NODES[0].t === ROUTE_TEXT[src].sim.t) return;
  source = src;
  NODES.slice(0, 4).forEach(n => Object.assign(n, ROUTE_TEXT[src][n.id]));
  EDGE_TEXT[src].forEach((lab, i) => { EDGES[i][2] = lab; });
  draw(); stages();
}

// ---------- small helpers ----------
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const IST = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
const ISTD = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' });
const tIST = ms => ms == null ? '–' : IST.format(new Date(ms));
const msIST = ms => ms == null ? '–' : `${tIST(ms)}.${String(Math.floor(ms % 1000)).padStart(3, '0')}`;
const ago = s => s < 60 ? `${Math.max(0, Math.round(s))} s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`;
const num = v => typeof v === 'number' ? (Number.isInteger(v) ? String(v) : String(+v.toFixed(3))) : esc(v);
const tsMs = ts => Date.parse(ts);
const kv = rows => `<dl class="kv">${rows.join('')}</dl>`;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- state ----------
let data = null, lastSeen = {}, selected = null, layout = 'h', timer = null;
let readsSeen = null;                // minute -> {dashboard, flow} from the previous answer, to spot new reads
let clockOffset = 0, lastRun = 0;    // lastRun: when the health models last graded the fleet
                 // server clock minus this device's clock, so ages don't depend on the visitor's clock
const firstSeen = {};                // machine -> when this page first saw its newest message (server time)

// ---------- the diagram ----------
const svg = $('svg');
const box = id => NODES.find(n => n.id === id);
const pos = n => layout === 'h' ? n.h : n.v;
const size = n => layout === 'h' ? [190, 86] : n.id === 'assess' ? [110, 80] : [240, 80];
function anchor(a, b) {                    // where a line from node a toward node b leaves a's box
  const [ax, ay] = pos(a), [bx, by] = pos(b), [w, h] = size(a);
  const dx = bx - ax, dy = by - ay;
  const k = Math.min(Math.abs(dx) > 0.01 ? (w / 2) / Math.abs(dx) : 1e9, Math.abs(dy) > 0.01 ? (h / 2) / Math.abs(dy) : 1e9);
  return [ax + dx * k, ay + dy * k];
}
function draw() {
  const W = layout === 'h' ? 1200 : 400, H = layout === 'h' ? 380 : 1100;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const edges = EDGES.map(([a, b, label, kind]) => {
    const [x1, y1] = anchor(box(a), box(b)), [x2, y2] = anchor(box(b), box(a));
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, vert = Math.abs(x2 - x1) < Math.abs(y2 - y1);
    // Boxes on one row sit close together, so a label between them would hide behind them: put it above the row instead
    const sameRow = layout === 'h' && Math.abs(pos(box(a))[1] - pos(box(b))[1]) < 1;
    const lx = vert ? mx + 8 : mx, ly = vert ? my + 4 : sameRow ? pos(box(a))[1] - size(box(a))[1] / 2 - 8 : my - 8;
    return `<line class="edge ${kind === 'dash' ? 'dash' : kind}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" marker-end="url(#ah)"/>
      <text class="el" x="${lx}" y="${ly}" text-anchor="${vert ? 'start' : 'middle'}">${esc(label)}</text>`;
  }).join('');
  const nodes = NODES.map(n => {
    const [x, y] = pos(n), [w, h] = size(n), narrow = w < 150;
    return `<g class="node${n.next ? ' next' : ''}${selStage === n.id ? ' sel' : ''}" id="n-${n.id}" data-id="${n.id}" tabindex="0" role="button" aria-label="${esc(n.t)}: ${esc(n.p)}">
      <rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="12"/>
      <text class="n" x="${x - w / 2 + 10}" y="${y - h / 2 + 17}">${n.n}</text>
      <text class="t1" x="${x}" y="${y - 12}" text-anchor="middle">${esc(narrow ? n.short || n.t : n.t)}</text>
      <text class="t2" x="${x}" y="${y + 7}" text-anchor="middle">${esc(narrow ? n.sn || n.s : n.s)}</text>
      <text class="t3" id="c-${n.id}" x="${x}" y="${y + 28}" text-anchor="middle"></text></g>`;
  }).join('');
  svg.innerHTML = `<defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
    <path d="M0,0 L10,5 L0,10 z" fill="currentColor"/></marker></defs>${edges}${nodes}<g id="dots"></g>`;
  svg.style.color = 'var(--mut)';
  if (data) counts();
}
const ro = new ResizeObserver(() => { const l = svg.clientWidth < 700 ? 'v' : 'h'; if (l !== layout) { layout = l; draw(); } });
ro.observe(svg);

// Dots: each one runs along a list of node centres at even speed, then lights the box it reaches.
const dots = [];
function spawn(route, delay, cls) {
  if (reduced) { setTimeout(() => route.slice(1).forEach(id => pulse(id, cls)), delay); return; }
  const g = $('dots'); if (!g) return;
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  el.setAttribute('r', layout === 'h' ? 7 : 8); el.setAttribute('class', `dot ${cls}`); el.style.opacity = 0; g.appendChild(el);
  dots.push({ pts: route.map(id => pos(box(id))), ids: route, t0: performance.now() + delay, dur: 520 * (route.length - 1), el, cls, at: 0 });
  if (dots.length === 1) requestAnimationFrame(step);
}
function pulse(id, cls) {
  const n = $(`n-${id}`); if (!n) return;
  const c = cls === 'read' ? 'rhit' : cls === 'model' ? 'mhit' : 'hit';
  n.classList.add(c); setTimeout(() => n.classList.remove(c), 220);
}
function step(now) {
  for (let i = dots.length - 1; i >= 0; i--) {
    const d = dots[i], p = (now - d.t0) / d.dur;
    if (p < 0) continue;
    if (p >= 1) { pulse(d.ids[d.ids.length - 1], d.cls); d.el.remove(); dots.splice(i, 1); continue; }
    const seg = p * (d.pts.length - 1), k = Math.floor(seg), f = seg - k;
    if (k > d.at) { pulse(d.ids[k], d.cls); d.at = k; }
    const [x1, y1] = d.pts[k], [x2, y2] = d.pts[k + 1];
    d.el.setAttribute('cx', x1 + (x2 - x1) * f); d.el.setAttribute('cy', y1 + (y2 - y1) * f); d.el.style.opacity = 1;
  }
  if (dots.length) requestAnimationFrame(step);
}

// ---------- stage list (the plain-words explanation beside each box) ----------
let selStage = null;
function stages() {
  $('stages').innerHTML = NODES.map(n => `<li id="s-${n.id}" class="${selStage === n.id ? 'sel' : ''}"><span class="k">${n.n}</span>
    <b>${esc(n.t)}${n.next ? ' <span class="tag n">not built yet</span>' : ''}</b><span class="svc">${esc(n.svc)}</span><p>${esc(n.p)}</p></li>`).join('');
}
function pickStage(id) {
  selStage = selStage === id ? null : id;
  document.querySelectorAll('.node').forEach(g => g.classList.toggle('sel', g.dataset.id === selStage));
  stages();
  if (selStage) $(`s-${id}`).scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
}
svg.addEventListener('click', e => { const g = e.target.closest('.node'); if (g) pickStage(g.dataset.id); });
svg.addEventListener('keydown', e => { const g = e.target.closest('.node'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pickStage(g.dataset.id); } });

// ---------- what the newest data says ----------
const machines = () => (data?.machines || []).filter(m => FLEET[m.machine_id]);
const nowServer = () => Date.now() + clockOffset;
function latestMinute() {          // the messages from the simulator's newest minute
  const ms = machines().filter(m => m.received_ms);
  const top = Math.max(0, ...ms.map(m => m.received_ms));
  return ms.filter(m => top - m.received_ms < 30000);
}
// This minute's reads, from the cloud's own counter (null on a recording without it).
function readsNow() {
  const a = data?.activity; if (!a || !a.minutes?.length) return null;
  const i = a.minutes.length - 1;
  return { dashboard: a.dashboard[i] || 0, flow: a.flow[i] || 0 };
}
// New reads since the previous answer: compare each minute's count with what was seen before.
function newReads(a) {
  if (!a || !a.minutes?.length) return { dashboard: 0, flow: 0 };
  const now = {}; a.minutes.forEach((m, i) => { now[m] = { dashboard: a.dashboard[i] || 0, flow: a.flow[i] || 0 }; });
  const out = { dashboard: 0, flow: 0 };
  if (readsSeen) for (const [m, v] of Object.entries(now)) {
    const was = readsSeen[m] || { dashboard: 0, flow: 0 };
    out.dashboard += Math.max(0, v.dashboard - was.dashboard); out.flow += Math.max(0, v.flow - was.flow);
  }
  readsSeen = now;
  return out;
}
function setText(id, t, bad) { const el = $(id); if (el) { el.textContent = t; el.classList.toggle('bad', !!bad); } }
function counts() {
  const cur = latestMinute(), frames = cur.reduce((a, m) => a + m.frames.length, 0);
  const flagged = cur.reduce((a, m) => a + m.frames.filter(f => f.q?.length).length, 0);
  const s = data.metrics?.series || {}, lastOf = k => (s[k] || []).filter(v => v != null).slice(-1)[0];
  const errs = lastOf(source === 'outside' ? 'push_errors' : 'ingest_errors');
  const on = ctrl ? ctrl.connected : data.control?.connected;
  if (source === 'outside') setText('c-sim', !on ? 'off' : sendState.lastMinute ? `sent ${tIST(sendState.lastMinute + 60000)}` : 'starting');
  else setText('c-sim', !on ? 'off' : data.sim?.last_run_utc ? `ran ${tIST(Date.parse(data.sim.last_run_utc))}` : 'not run yet');
  setText('c-iot', `${cur.length} messages in`);
  setText('c-rule', source === 'outside' ? `${cur.length} accepted` : `${cur.length} matched`);
  setText('c-ingest', errs ? `${errs} errors last minute` : `${flagged} of ${frames} frames flagged`, !!errs);
  setText('c-db', `${frames} rows this minute`);
  const sts = machines().map(m => m.status || {}), graded = sts.filter(st => st.health != null).length;
  const alerts = sts.filter(st => st.pattern).length, newest = Math.max(0, ...sts.map(st => Date.parse(st.assessed_at) || 0));
  if (!sts.some(st => st.model_version)) setText('c-assess', layout === 'v' ? 'not passed on' : 'results not passed on yet', true);
  else if (!newest) setText('c-assess', 'no grades yet', true);
  else setText('c-assess', layout === 'v' ? `${graded} graded` : `${graded} graded · ${alerts} alert${alerts === 1 ? '' : 's'}`, data.server_ms - newest > 180000);
  const rd = readsNow();
  setText('c-api', rd ? `${rd.dashboard + rd.flow} reads this minute` : 'key checked');
  setText('c-web', 'key stays here');
  setText('c-browser', rd ? `${rd.dashboard} dashboard · ${rd.flow} flow` : '–');
  const n = cur.length, total = machines().length;
  $('headline').textContent = on === false ? 'The HICORE cloud is disconnected'
    : n ? `${n} of ${total} excavators sent readings into the cloud in the last minute` : 'No readings have arrived in the last minute';
}
function minutesChart() {
  const m = data.metrics; if (!m) { $('minutes').innerHTML = '<p class="mut sm">Counts not available.</p>'; return; }
  const rows = source === 'outside'
    ? [['push_calls', 'Sender requests', 'hicore-push'], ['push_errors', 'Request errors', 'hicore-push'], ['rows_written', 'Rows written', 'hicore_readings'],
       ['assess_runs', 'Health model runs', 'hicore-assess'], ['assess_errors', 'Model errors', 'hicore-assess'], ['api_calls', 'API calls', 'all routes']]
    : [['sim_runs', 'Simulator runs', 'hicore-sim'], ['iot_publish', 'Messages in', 'IoT Core'], ['rule_matches', 'Rule matches', 'hicore_ingest rule'],
       ['ingest_calls', 'Ingest calls', 'hicore-ingest'], ['ingest_errors', 'Ingest errors', 'hicore-ingest'], ['rows_written', 'Rows written', 'hicore_readings'], ['assess_runs', 'Health model runs', 'hicore-assess'],
       ['assess_errors', 'Model errors', 'hicore-assess'], ['api_calls', 'API calls', 'all routes']];
  const s = Object.assign({}, m.series || {});
  const a = data.activity;
  if (a?.minutes?.length) {               // reads per minute from the cloud's own counter, on the same minutes as the rest
    const hm = mm => new Date(mm * 60000).toISOString().slice(11, 16), at = {};
    a.minutes.forEach((mm, i) => { at[hm(mm)] = [a.dashboard[i] || 0, a.flow[i] || 0]; });
    s.dash_reads = (m.minutes_utc || []).map(t => at[t] ? at[t][0] : 0);
    s.flow_reads = (m.minutes_utc || []).map(t => at[t] ? at[t][1] : 0);
    rows.push(['dash_reads', 'Dashboard reads', 'all signed-in users'], ['flow_reads', 'Flow page reads', 'everyone on this site']);
  }
  const last = k => (s[k] || []).filter(v => v != null).slice(-1)[0];
  if (source === 'outside') {
    const parts = ['push_calls', 'rows_written', 'assess_runs'].map(last);
    $('mh').textContent = parts.every(v => v != null) ? `Every minute: ${parts[0]} sender request${parts[0] === 1 ? '' : 's'}, ${parts[1]} rows, ${parts[2]} grading run${parts[2] === 1 ? '' : 's'}` : 'Every minute, stage by stage';
  } else {
    const parts = ['sim_runs', 'iot_publish', 'ingest_calls', 'rows_written'].map(last);
    $('mh').textContent = parts.every(v => v != null) ? `Every minute: ${parts[0]} run, ${parts[1]} messages, ${parts[2]} ingest calls, ${parts[3]} rows` : 'Every minute, stage by stage';
  }
  const mins = m.minutes_utc || [], toIST = hm => { const [h, mm] = hm.split(':').map(Number); const t = (h * 60 + mm + 330) % 1440; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
  $('minutes').innerHTML = rows.map(([k, lab, sub]) => {
    const v = s[k] || [], max = Math.max(1, ...v.filter(x => x != null)), bad = k.endsWith('_errors');
    return `<div class="mrow"><div class="lab">${esc(lab)}<span>${esc(sub)}</span></div><div class="bars" role="img" aria-label="${esc(lab)} per minute: ${v.map(x => x ?? 'none').join(', ')}">${
      v.map((x, i) => `<i class="${x == null ? 'none' : bad && x > 0 ? 'bad' : ''}" style="height:${x == null ? 6 : Math.max(6, 100 * x / max)}%" title="${esc(toIST(mins[i] || '00:00'))} IST: ${x ?? 'no data'}"></i>`).join('')
    }</div><div class="v">${last(k) ?? '–'}</div></div>`;
  }).join('') + (mins.length ? `<div class="mtick"><span></span><div><span>${esc(toIST(mins[0]))} IST</span><span>${esc(toIST(mins[mins.length - 1]))} IST</span></div><span></span></div>` : '');
}

// ---------- fleet buttons ----------
function fleet() {
  const by = Object.fromEntries(machines().map(m => [m.machine_id, m]));
  const now = nowServer();
  $('fleet').innerHTML = SITES.map(([sid, name, what]) => {
    const ids = Object.keys(FLEET).filter(id => FLEET[id] === sid).sort();
    return `<div class="site"><div class="sn">${esc(name)}<span>${esc(what)}</span></div><div class="ms">${ids.map(id => {
      const m = by[id], silent = !m?.received_ms, flag = m?.frames?.some(f => f.q?.length), st = m?.status || {};
      const grade = st.learning ? 'learning' : st.health != null ? `health ${Math.round(st.health)}` : '';
      const sub = silent ? 'no messages' : `${ago((now - m.received_ms) / 1000)}${grade ? ' · ' + grade : flag ? ' · flagged' : ''}`;
      const cc = !silent && !st.learning && ['plan', 'act'].includes(st.condition) ? ` c-${st.condition}` : '';
      return `<button type="button" class="m${silent ? ' silent' : ''}${flag ? ' flag' : ''}${cc}" id="m-${id}" data-id="${id}" aria-pressed="${id === selected}"><b>${id}</b><span>${esc(sub)}</span></button>`;
    }).join('')}</div></div>`;
  }).join('');
}
$('fleet').addEventListener('click', e => { const b = e.target.closest('.m'); if (b) { selected = b.dataset.id; fleet(); follow(); } });

// ---------- what the health models wrote for one machine ----------
function graded(st) {
  if (st.placeholder || !st.assessed_at) return '<p>No grade yet. The health models have not written a status for this machine.</p>';
  if (st.learning) {
    const lr = st.learning, pct = Math.min(100, 100 * (lr.hours_done || 0) / (lr.hours_needed || 50));
    return `<p><b>Still learning this machine’s normal.</b> Layer 1 needs ${num(lr.hours_needed)} running hours of this machine before it can judge it against itself, and it has ${num(lr.hours_done)} so far. Until then there is no health score, so a fresh machine is never compared with someone else’s normal.</p>
      <div class="prog" role="img" aria-label="${Math.round(pct)}% learned"><i style="width:${pct}%"></i></div>`;
  }
  const out = [];
  out.push(`<p class="hl">Health <b>${num(st.health)}</b> / 100 · ${esc(COND[st.condition] || st.condition)}${st.inspect_now ? ' · inspect now' : ''}${st.service_hours?.[0] != null ? ` · service within ${num(st.service_hours[0])} to ${num(st.service_hours[1])} running hours` : ''}</p>`);
  if (st.part_scores) out.push(`<p class="sub">Layer 1, each part against this machine’s own normal:</p><div class="parts">${PART.filter(([k]) => st.part_scores[k] != null).map(([k, l]) => {
    const h = Math.round(100 * (1 - st.part_scores[k]));
    return `<div><span>${esc(l)}</span><i class="${h < 40 ? 'act' : h < 70 ? 'plan' : ''}"><b style="width:${h}%"></b></i><em>${h}</em></div>`;
  }).join('')}</div>`);
  if (st.evidence?.length) out.push(`<p class="sub">What moved most, as now ÷ this machine’s normal:</p>${kv(st.evidence.map(([l, r]) => `<dt>${esc(l)}</dt><dd>× ${num(r)}</dd>`))}`);
  else out.push('<p class="sub">No sensor has drifted far from this machine’s own normal.</p>');
  if (st.pattern) out.push(`<p class="sub">Layer 2, fault patterns learned across the fleet:</p><p class="alert">${esc(st.pattern.message)}.</p>
    <p class="sm">The classifier is ${Math.round(100 * (st.pattern.probability || 0))}% sure.${st.pattern.closest?.length ? ` Closest past cases in the training fleet: ${st.pattern.closest.map(c => `${esc(c.machine)} (${Math.round(100 * (c.similarity || 0))}% alike)`).join(', ')}.` : ''}</p>`);
  else out.push('<p class="sub">Layer 2 finds no fault pattern in this machine’s last 7 days.</p>');
  if (st.sensor_fault) out.push(`<p class="sm"><b>${esc(st.sensor_fault.sensor)} sensor:</b> ${esc(st.sensor_fault.reason)} Health is judged from the other sensors meanwhile.</p>`);
  return out.join('');
}

// ---------- the models section: what the health models say for the whole fleet ----------
function models() {
  const ms = machines(), sts = ms.map(m => [m.machine_id, m.status || {}]);
  const live = sts.filter(([, st]) => st.assessed_at && !st.placeholder);
  if (!sts.some(([, st]) => st.model_version)) { $('modsub').textContent = 'The health models run in the cloud, but the route that feeds this page does not pass their results on yet.'; $('models').innerHTML = ''; return; }
  if (!live.length) { $('models').innerHTML = '<p class="mut sm">The health models have not written a status yet.</p>'; return; }
  const newest = Math.max(...live.map(([, st]) => Date.parse(st.assessed_at)));
  const n = c => sts.filter(([, st]) => !st.learning && st.condition === c).length;
  const learning = sts.filter(([, st]) => st.learning), alerts = sts.filter(([, st]) => st.pattern), faults = sts.filter(([, st]) => st.sensor_fault);
  const ver = live[0][1].model_version || '';
  const link = id => `<button type="button" class="mlink" data-id="${esc(id)}">${esc(id)}</button>`;
  const tiles = [['Good', n('ok'), ''], ['Plan a service', n('plan'), 'plan'], ['Act now', n('act'), 'act'],
    ['Still learning', learning.filter(([, st]) => st.condition !== 'nodata').length, ''], ['No data', sts.filter(([, st]) => st.condition === 'nodata').length, '']];
  $('modsub').textContent = `Model ${ver} graded the fleet at ${tIST(newest)} IST. It runs once a minute, so this refreshes on its own.`;
  $('models').innerHTML = `<div class="tiles">${tiles.map(([l, v, c]) => `<div class="tile ${c}"><b>${v}</b><span>${esc(l)}</span></div>`).join('')}</div>
    <div class="mcols">
     <div><h3>Fault patterns found</h3>${alerts.length ? `<ul>${alerts.sort((a, b) => (a[1].health ?? 101) - (b[1].health ?? 101)).map(([id, st]) => `<li>${link(id)} health ${num(st.health)}: ${esc(st.pattern.message)} <span class="mut">(${Math.round(100 * (st.pattern.probability || 0))}% sure)</span></li>`).join('')}</ul>` : '<p class="mut sm">None right now.</p>'}</div>
     <div><h3>Still learning their normal</h3>${learning.length ? `<ul>${learning.map(([id, st]) => `<li>${link(id)} ${num(st.learning.hours_done)} of ${num(st.learning.hours_needed)} running hours${ms.find(m => m.machine_id === id)?.received_ms ? '' : ', and silent'}</li>`).join('')}</ul>` : '<p class="mut sm">Every machine has its own normal.</p>'}
      <h3>Sensors the models distrust</h3>${faults.length ? `<ul>${faults.map(([id, st]) => `<li>${link(id)} ${esc(st.sensor_fault.sensor)}: ${esc(st.sensor_fault.value || st.sensor_fault.reason)}</li>`).join('')}</ul>` : '<p class="mut sm">None.</p>'}</div>
    </div>`;
}
$('models').addEventListener('click', e => { const b = e.target.closest('.mlink'); if (b) { selected = b.dataset.id; fleet(); follow(); $('follow').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' }); } });

// ---------- follow one reading ----------
function follow() {
  const m = machines().find(x => x.machine_id === selected);
  if (!m) { $('follow').innerHTML = ''; return; }
  if (!m.received_ms) {
    $('follow').innerHTML = `<div class="step"><h3>${esc(m.machine_id)} has sent nothing</h3><p>${esc(SILENT[m.machine_id] || 'No messages are stored for this machine.')}</p>
      <p>The health models mark it <b>${esc(COND[m.status?.condition] || m.status?.condition || 'unknown')}</b>${m.status?.last_reading_at ? `, last heard from at ${esc(tIST(Date.parse(m.status.last_reading_at)))} IST on ${esc(ISTD.format(new Date(m.status.last_reading_at)))}` : ''}.${m.status?.learning ? ` It had learned ${num(m.status.learning.hours_done)} of the ${num(m.status.learning.hours_needed)} running hours its normal needs when it went quiet.` : ''}</p></div>`;
    return;
  }
  const f0 = m.frames[0], fl = m.frames[m.frames.length - 1], topic = `hicore/${m.customer}/${m.machine_id}/telemetry`;
  const viaWeb = f0.source && f0.source !== 'sim';
  const sent = { v: 1, machine_id: m.machine_id, unit: f0.unit, source: f0.source, boot: f0.boot,
    frames: [Object.fromEntries([['ts', f0.ts], ['seq', f0.seq], ['state', f0.state], ...RAW.filter(([k]) => f0[k] != null).map(([k]) => [k, f0[k]])]), `… ${m.frames.length - 1} more frames, 10 s apart`] };
  const q = new Set(fl.q || []);
  const stored = kv([
    ...RAW.filter(([k]) => fl[k] != null).map(([k, l, u]) => `<dt>${esc(l)}${q.has(k) ? '<span class="tag q">flagged</span>' : ''}</dt><dd class="${q.has(k) ? 'q' : ''}">${num(fl[k])} ${esc(u)}</dd>`),
    ...DERIVED.filter(([k]) => fl[k] != null).map(([k, l, u, how]) => `<dt>${esc(l)}<span class="tag d">worked out</span></dt><dd class="d">${num(fl[k])} ${esc(u)}</dd>`),
    `<dt>Deletes itself on</dt><dd>${fl.expires_at ? esc(ISTD.format(new Date(fl.expires_at * 1000))) : '–'}</dd>`]);
  const flagNote = q.size ? `<p><b>${[...q].map(k => RAW.find(r => r[0] === k)?.[1] || k).join(', ')}</b> is outside what is physically possible, so ingest stores it but flags it. That is a fixed range check. The health models then treat it as a broken sensor, not as a sick machine.</p>` : '';
  const st = m.status || {};
  $('follow').innerHTML = `<div class="steps">
    ${viaWeb ? `<div class="step"><h3><span class="k">1</span>Sent by the outside sender</h3><p>One HTTPS request to <code>POST /telemetry</code> carrying a message per machine; this machine’s has ${m.frames.length} frames of 14 sensor values. Rebuilt here from what was stored.</p>
      <pre>${esc(JSON.stringify(sent, null, 1))}</pre></div>
    <div class="step"><h3><span class="k">2</span>Checked at the web entrance</h3><p>hicore-push compares the write key, checks that the cloud is connected and that the machine is known, then stamps when it arrived:</p>
      ${kv([`<dt>machine</dt><dd>${esc(m.machine_id)}</dd>`, `<dt>received_ms</dt><dd>${m.received_ms}</dd>`, `<dt>that is</dt><dd>${esc(msIST(m.received_ms))} IST</dd>`])}</div>
    <div class="step"><h3><span class="k">3</span>Stored by the push function</h3>`
    : `<div class="step"><h3><span class="k">1</span>Sent by the cloud simulator</h3><p>Topic <code>${esc(topic)}</code>, one message with ${m.frames.length} frames of 14 sensor values. Rebuilt here from what was stored.</p>
      <pre>${esc(JSON.stringify(sent, null, 1))}</pre></div>
    <div class="step"><h3><span class="k">2</span>Received by IoT Core</h3><p>The rule reads the topic and adds two fields before passing the message on:</p>
      <pre>${esc(RULE_SQL)}</pre>${kv([`<dt>topic_machine</dt><dd>${esc(m.machine_id)}</dd>`, `<dt>received_ms</dt><dd>${m.received_ms}</dd>`, `<dt>that is</dt><dd>${esc(msIST(m.received_ms))} IST</dd>`])}</div>
    <div class="step"><h3><span class="k">3</span>Stored by ingest</h3>`}<p>The newest of its ${m.frames.length} rows, frame ${esc(fl.seq)} at ${esc(tIST(tsMs(fl.ts)))} IST, machine ${esc(fl.state || '–')}:</p>${stored}${flagNote}</div>
    <div class="step"><h3><span class="k">4</span>Graded by the health models</h3>${graded(st)}</div>
    <div class="step"><h3><span class="k">5</span>Served to the dashboard</h3>${kv([`<dt>condition</dt><dd>${esc(COND[st.condition] || st.condition || '–')}</dd>`, `<dt>health</dt><dd>${st.health != null ? num(st.health) + ' / 100' : '–'}</dd>`, `<dt>graded at</dt><dd>${st.assessed_at ? esc(tIST(Date.parse(st.assessed_at))) + ' IST' : '–'}</dd>`, `<dt>model</dt><dd>${esc(st.model_version || '–')}</dd>`])}
      <p>${st.placeholder ? 'This is a placeholder row: the health models have not graded this machine yet.' : 'The dashboard reads this row through the API every time it refreshes. The alert text is the same one the dashboard shows.'}</p></div>
  </div>
  <p class="when">Frames stamped ${esc(tIST(tsMs(f0.ts)))} to ${esc(tIST(tsMs(fl.ts)))} IST · received by ${viaWeb ? 'the web entrance' : 'IoT Core'} at ${esc(msIST(m.received_ms))} · first seen by this page at ${esc(tIST(firstSeen[m.machine_id]))}. The sender sends the six frames of the minute that just ended together, as a real unit will.</p>`;
}

// ---------- getting data ----------
async function getLive() {
  const r = await fetch('api/flow', { cache: 'no-store' });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error || `The website answered ${r.status}`);
  const st = Number(r.headers.get('X-HICORE-Server-Time'));
  if (st) clockOffset = st - Date.now();
  return body;
}
// Replay: turn the recording into the same answers /api/flow gives, one recorded minute every 10 s.
let rp = null;
function replayInit() {
  const F = REPLAY.fields, ix = Object.fromEntries(F.map((f, i) => [f, i]));
  const msgs = {};                          // machine -> [[received_ms, frames]]
  for (const [mid, rows] of Object.entries(REPLAY.rows)) {
    const g = {};
    for (const r of rows) { const o = {}; F.forEach((f, i) => { if (r[i] != null) o[f] = r[i]; }); (g[o.received_ms] ||= []).push(o); }
    msgs[mid] = Object.entries(g).map(([k, fr]) => [Number(k), fr.sort((a, b) => a.ts < b.ts ? -1 : 1)]).sort((a, b) => a[0] - b[0]);
  }
  const n = Math.max(...Object.values(msgs).map(a => a.length));
  rp = { msgs, n, start: performance.now() };
}
function getReplay() {
  if (!rp) replayInit();
  const k = Math.floor((performance.now() - rp.start) / 10000) % rp.n;
  const ms = Object.keys(FLEET).map(mid => {
    const list = rp.msgs[mid] || [], m = list[Math.min(k, list.length - 1)];
    const st = REPLAY.status?.[mid] || { condition: 'nodata', placeholder: true };
    return { machine_id: mid, customer: mid.slice(0, 3), received_ms: m ? m[0] : null, frames: m ? m[1] : [], status: st };
  });
  const top = Math.max(...ms.map(m => m.received_ms || 0));
  const graded = new Date(Math.floor(top / 60000) * 60000 + 68000).toISOString().slice(0, 19) + 'Z';   // the models run just after each minute's messages
  ms.forEach(m => { if (m.status.assessed_at) m.status = { ...m.status, assessed_at: graded }; });
  clockOffset = top + 6000 - Date.now();       // pretend "now" is 6 s after the newest recorded message
  return { v: 1, server_ms: top + 6000, sim: { last_run_utc: new Date(Math.floor(top / 60000) * 60000).toISOString().slice(0, 19) + 'Z', machines: 22 },
    machines: ms, metrics: REPLAY.metrics };
}

async function tick() {
  clearTimeout(timer);
  if (document.hidden) return;              // nobody is looking at this tab: stop asking; the cloud carries on
  try {
    const d = REPLAY ? getReplay() : await getLive();
    if (!Array.isArray(d.machines)) throw new Error('Unexpected answer from the website');
    data = d;
    $('err').hidden = true;
    const fresh = machines().filter(m => m.received_ms && m.received_ms !== lastSeen[m.machine_id]).sort((a, b) => a.received_ms - b.received_ms);
    fresh.forEach((m, i) => {
      lastSeen[m.machine_id] = m.received_ms; firstSeen[m.machine_id] = d.server_ms;
      spawn(WRITE_ROUTE, i * 110, m.frames.some(f => f.q?.length) ? 'warn' : 'write');
    });
    const run = Math.max(0, ...machines().map(m => Date.parse(m.status?.assessed_at) || 0));
    if (run && run !== lastRun) { spawn(MODEL_ROUTE, fresh.length * 110 + 300, 'model'); lastRun = run; }
    if (REPLAY) spawn(READ_ROUTE, fresh.length * 110 + 200, 'read');
    else {                                  // one green dot per new read by anyone, up to 8 per answer
      const nr = newReads(d.activity), n = Math.min(8, nr.dashboard + nr.flow);
      for (let i = 0; i < n; i++) spawn(READ_ROUTE, fresh.length * 110 + 200 + i * Math.floor(4500 / Math.max(n, 1)), 'read');
    }
    if (!selected) selected = (machines().find(m => m.frames.some(f => f.q?.length)) || machines().find(m => m.received_ms))?.machine_id || null;
    counts(); minutesChart(); models(); fleet(); follow();
    fresh.forEach(m => $(`m-${m.machine_id}`)?.classList.add('ping'));
    if (!REPLAY && d.control && !ctrl) applySource(d.control.source);
    const off = !REPLAY && (ctrl ? !ctrl.connected : d.control?.connected === false);
    $('mode').textContent = REPLAY ? 'Replay · 6× speed' : off ? 'Cloud disconnected' : 'Live'; $('mode').className = `pill ${REPLAY ? 'replay' : off ? '' : 'live'}`;
  } catch (e) {
    $('err').textContent = `Couldn’t read the cloud just now: ${e.message}. Trying again in 5 seconds.`; $('err').hidden = false;
    $('mode').textContent = 'Not connected'; $('mode').className = 'pill';
  }
  stamp();
  timer = setTimeout(tick, REPLAY ? 2500 : POLL_MS);
}
function stamp() {
  if (!data) return;
  $('upd').textContent = REPLAY
    ? `Recorded traffic from ${tIST(Math.min(...Object.values(rp.msgs).flat().map(m => m[0])))} to ${tIST(Math.max(...Object.values(rp.msgs).flat().map(m => m[0])))} IST, 15 Dec 2026. The live page reads the cloud every 5 s.`
    : `Last read ${ago((Date.now() - (data.server_ms - clockOffset)) / 1000)}.`;
}
setInterval(stamp, 1000);
document.addEventListener('visibilitychange', () => {               // no reads while the tab is hidden
  if (document.hidden) clearTimeout(timer); else { readsSeen = null; tick(); }
});
if (REPLAY) {
  $('lede').textContent = 'Each dot is one real message that one excavator sent into the cloud. This copy replays traffic recorded from the cloud, so it works without a connection; the version on the website reads the cloud live.';
}

// ---------- cloud connection: read the switch, change it with the password ----------
let ctrl = null;                                 // {connected, source, since, until, ended, ready}
const sendState = { lastMinute: null };
const fmtLeft = ms => { const m = Math.max(0, Math.round(ms / 60000)); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
const SRC_NAME = { cloud: 'the cloud simulator', outside: 'the outside sender' };
function showCtrl() {
  const st = $('cstate'), on = !!ctrl?.connected;
  st.textContent = !ctrl ? 'Unknown' : on ? 'Connected' : 'Disconnected';
  st.className = `cstate ${!ctrl ? '' : on ? 'on' : 'off'}`;
  const until = ctrl?.until ? Date.parse(ctrl.until) : null;
  $('cnow').textContent = !ctrl ? 'Could not read the switch just now.'
    : on ? `Connected, fed by ${SRC_NAME[ctrl.source]}, until ${tIST(until)} IST (${fmtLeft(until - nowServer())} left). It then disconnects on its own.`
    : `Disconnected${ctrl.since ? ` since ${tIST(Date.parse(ctrl.since))} IST` : ''}${ctrl.ended === 'time' ? ', because the chosen hours ran out' : ''}. Nothing in the cloud is running.`;
  document.querySelectorAll('.src label').forEach(l => {
    l.querySelector('.cur')?.remove();
    if (on && l.querySelector('input').value === ctrl.source) l.querySelector('b').insertAdjacentHTML('afterend', '<span class="cur">in use now</span>');
  });
  $('bconnect').textContent = on ? 'Restart the time' : 'Connect';
  $('bsource').disabled = !on;
  $('bdisc').disabled = !on;
  if (ctrl && !ctrl.ready) { $('cmsg').textContent = 'Connect and disconnect are not set up yet: the operator password has not been added to this website in Vercel.'; $('cmsg').className = 'sm cmsg bad'; }
  if (ctrl) applySource(ctrl.source);
  senderLine();
}
async function readSwitch() {
  if (REPLAY) return;
  try {
    const r = await fetch('api/switch', { cache: 'no-store' });
    const b = await r.json();
    if (!r.ok) throw new Error(b.error);
    const first = !ctrl;
    ctrl = b;
    if (first) { const i = document.querySelector(`.src input[value="${b.source}"]`); if (i) i.checked = true; }
  } catch { ctrl = null; }
  showCtrl();
  if (data) counts();
}
async function act(action) {
  const pw = $('pw').value, src = document.querySelector('.src input:checked')?.value, msg = $('cmsg');
  if (!pw) { msg.textContent = 'Type the operator password first.'; msg.className = 'sm cmsg bad'; $('pw').focus(); return; }
  const body = { action, password: pw };
  if (action !== 'disconnect') body.source = src;
  if (action === 'connect') body.hours = Number($('hours').value);
  document.querySelectorAll('#cform button').forEach(b => { b.disabled = true; });
  msg.textContent = action === 'disconnect' ? 'Disconnecting…' : action === 'connect' ? 'Connecting…' : 'Changing the source…'; msg.className = 'sm cmsg';
  try {
    const r = await fetch('api/switch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(b.error || `The website answered ${r.status}`);
    ctrl = b; $('pw').value = '';
    msg.textContent = action === 'disconnect' ? 'Disconnected. The health models and the senders have stopped.'
      : `Connected until ${tIST(Date.parse(b.until))} IST, fed by ${SRC_NAME[b.source]}.`;
    msg.className = 'sm cmsg good';
    if (b.connected && b.source === 'outside') readSender();
  } catch (e) {
    msg.textContent = e.message; msg.className = 'sm cmsg bad';
  }
  showCtrl();
  if (data) { counts(); minutesChart(); }
}
$('cform').addEventListener('submit', e => { e.preventDefault(); act('connect'); });
$('bsource').addEventListener('click', () => act('source'));
$('bdisc').addEventListener('click', () => act('disconnect'));

// ---------- the outside sender: run by the cloud's clock; this page only shows what it did ----------
function senderLine() {
  const el = $('sender');
  if (!ctrl?.connected || ctrl.source !== 'outside') { el.textContent = ''; return; }
  const last = sendState.lastMinute;
  el.textContent = last
    ? `Outside sender: last sent the minute ending ${tIST(last + 60000)} IST. The cloud’s clock asks it once a minute, with or without this page open.`
    : 'Outside sender: starting. The cloud’s clock asks it to send at the start of each minute.';
}
async function readSender() {
  if (REPLAY || !ctrl?.connected || ctrl.source !== 'outside') { senderLine(); return; }
  try {
    const r = await fetch('api/sender', { cache: 'no-store' });
    const b = await r.json();
    if (r.ok && b.last_minute_utc) sendState.lastMinute = Date.parse(b.last_minute_utc);
  } catch { /* keep the last line */ }
  senderLine();
}
setInterval(() => { if (!document.hidden) { readSwitch(); readSender(); } }, 20000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { readSwitch(); readSender(); } });
if (REPLAY) $('ctl').hidden = true;

layout = svg.clientWidth && svg.clientWidth < 700 ? 'v' : 'h';
draw(); stages(); readSwitch().then(readSender); tick();
}
