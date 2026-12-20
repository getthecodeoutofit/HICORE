import { excavators } from './_excavators.js';
// HICORE data gateway (a Vercel Function, served at /api/data).
//
// Why it exists: the HICORE cloud on AWS (Amazon Web Services) needs a secret token. A browser can't keep a
// secret, so the page asks THIS function on the same website, and the function adds the token on the server
// and forwards the request to AWS. Visitors never see the token or the AWS address.
//
// Rules it enforces:
//   - GET only. Nothing a visitor sends can change data in the cloud.
//   - source=demo runs the local excavator simulator without cloud credentials or AWS writes.
//   - The rig adapter owns its cloud routes. The standard API below supports machines, fleet and status.
//   - Vercel's own _vercel... query settings (such as a share link) are ignored.
//   - Only machine IDs on the allowed list, in the form SEM-0007 (3-letter customer code, 4-digit number).
//   - Only the fields listed in STATUS_FIELDS are passed on; anything else the cloud sends is dropped.
//   - Nothing is cached, and every answer carries the server's clock (X-HICORE-Server-Time).
//
// Settings (Vercel > Project > Settings > Environment Variables). With none set, the dashboard works on
// sample data and the status route answers 503 "HICORE cloud not connected yet".
//   HICORE_CLOUD_URL     address of the HICORE cloud API (AWS API Gateway in Sydney, ap-southeast-2)
//   HICORE_CLOUD_TOKEN   the secret token the cloud API checks (optional when AWS_ROLE_ARN is set)
//   AWS_ROLE_ARN         AWS role this function may take on to read the token itself (keyless, see cloudToken())
//   HICORE_MACHINE_IDS   comma-separated machine IDs the dashboard may show (default: HCL-0001)


import { cloud, forgetToken } from './_cloud.js';

const DEFAULT_IDS = ['HCL-0001'];

// What the cloud's status answer may contain. js/api.js documents each field.
const STATUS_FIELDS = ['machine_id', 'assessed_at', 'last_reading_at', 'condition', 'health', 'health_daily', 'problem',
  'service_hours', 'inspect_now', 'part_scores', 'evidence', 'sensor_fault', 'learning', 'readings', 'normal',
  'engine_hours', 'queued_readings', 'signal', 'note', 'component_risk'];

const validId = v => typeof v === 'string' && /^[A-Z]{3}-\d{4}$/.test(v);
const allowedIds = () => new Set((process.env.HICORE_MACHINE_IDS || DEFAULT_IDS.join(','))
  .split(',').map(x => x.trim()).filter(validId));
const pick = (r, keys) => Object.fromEntries(keys.filter(k => r && Object.hasOwn(r, k)).map(k => [k, r[k]]));
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    // The server's clock, so the page can measure data age without trusting the visitor's clock.
    'X-HICORE-Server-Time': String(Date.now()) }
});

import {rig} from './_rig.js'
export async function GET(request) {
  const params = new URL(request.url).searchParams;
  if (params.get("source") === "demo") return excavators(params, json);
  if(process.env.HICORE_WS_URL)return rig(request,json)
  const q = new URL(request.url).searchParams;
  const kind = q.get('kind'), mid = q.get('machine'), ids = allowedIds();
  if (!['machines', 'fleet', 'status'].includes(kind) || [...q.keys()].some(k => !['kind', 'machine'].includes(k) && !k.startsWith('_vercel'))) return json({ error: 'Unknown route' }, 404);
  if (kind === 'machines') return json([...ids].map(machine_id => ({ machine_id })));
  if (kind === 'status' && (!validId(mid) || !ids.has(mid))) return json({ error: 'Unknown machine' }, 404);
  if (kind === 'fleet' && mid !== null) return json({ error: 'Unknown route' }, 404);

  const c = await cloud(request);
  if (!c) return json({ error: 'HICORE cloud not connected yet' }, 503);
  if (c === 'invalid') return json({ error: 'HICORE cloud address is not valid' }, 503);
  const path = kind === 'fleet' ? '/fleet/status' : `/machines/${encodeURIComponent(mid)}/status`;
  try {
    const r = await fetch(c.base + path, {
      method: 'GET', headers: { Authorization: `Bearer ${c.token}` },
      redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10000)
    });
    // 401/403: the cloud refused the token, so to the page the cloud is simply not connected yet.
    if (r.status === 401 || r.status === 403) { forgetToken(); return json({ error: 'HICORE cloud did not accept the token' }, 503); }
    if (r.status === 503) {                 // switched off on the flow site (cloud connect/disconnect)
      const b = await r.json().catch(() => ({}));
      if (b && b.connected === false) return json({ error: 'HICORE cloud is disconnected', disconnected: true }, 503);
    }
    if (!r.ok) return json({ error: 'HICORE cloud unavailable' }, r.status === 404 ? 404 : 502);
    const data = await r.json();
    if (kind === 'fleet') {
      // One call for the whole fleet (the cloud allows about 5 calls a second), cut down to the allowed machines.
      if (!Array.isArray(data)) return json({ error: 'Unexpected answer from the HICORE cloud' }, 502);
      return json(data.filter(d => d && ids.has(d.machine_id)).map(d => pick(d, STATUS_FIELDS)));
    }
    if (!data || data.machine_id !== mid) return json({ error: 'Unexpected answer from the HICORE cloud' }, 502);
    return json(pick(data, STATUS_FIELDS));
  } catch {
    return json({ error: 'HICORE cloud unavailable' }, 502);
  }
}

// This public endpoint never changes anything.
const noWrite = () => json({ error: 'Read-only' }, 405);
export const POST = noWrite;
export const PUT = noWrite;
export const PATCH = noWrite;
export const DELETE = noWrite;
