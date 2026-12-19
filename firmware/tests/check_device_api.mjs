// Tests flow-site/api/device.js without AWS: a stand-in _aws.js and a stand-in fetch for the cloud.
// Usage: node check_device_api.mjs out/b.jsonl
import { mkdtempSync, copyFileSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), api = join(here, 'bridge');
const dir = mkdtempSync(join(tmpdir(), 'dev-'));
copyFileSync(join(api, 'device.js'), join(dir, 'device.js'));
copyFileSync(join(api, '_auth.js'), join(dir, '_auth.js'));
writeFileSync(join(dir, '_aws.js'), `
export const state = { connected: true };
export async function readControl() { return { connected: globalThis.__connected, source: 'cloud' }; }
export async function cloud() { return { base: 'https://x.execute-api.ap-southeast-2.amazonaws.com', token: 'API' }; }
export async function ssmParam(r, n) { return n === '/hicore/push-token' ? 'PUSH' : null; }
export function forgetParam() {}`);
import { randomUUID } from 'node:crypto';
const fixture = randomUUID();
process.env.FLOW_SWITCH_PASSWORD = fixture;
globalThis.__connected = true;
const calls = [];
globalThis.fetch = async (url, opt = {}) => {
  calls.push({ url, opt });
  if (url.endsWith('/telemetry')) {
    const m = JSON.parse(opt.body).messages[0];
    return new Response(JSON.stringify({ stored: m.frames.length, duplicates: 0, rejected: 0 }), { status: 200 });
  }
  if (url.includes('/machines/HCL-0001/status')) return new Response(JSON.stringify({ condition: 'ok', health: null, learning: { hours_done: 0.4, hours_needed: 50 } }), { status: 200 });
  return new Response('{}', { status: 404 });
};
const dev = await import(join(dir, 'device.js'));
const H = (o = {}) => ({ host: 'hicore-flow.vercel.app', origin: 'https://hicore-flow.vercel.app', 'content-type': 'application/json', 'x-forwarded-for': '1.2.3.4', ...o });
const post = (body, h) => dev.POST(new Request('https://hicore-flow.vercel.app/api/device', { method: 'POST', headers: H(h), body: JSON.stringify(body) }));
let bad = 0;
const need = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } else console.log('ok  ', m); };

const g = await (await dev.GET(new Request('https://hicore-flow.vercel.app/api/device'))).json();
need(g.ready && Math.abs(g.server_ms - Date.now()) < 1000 && g.connected === true, 'GET: ready, server time, connected');

const msg = JSON.parse(readFileSync(process.argv[2], 'utf8').trim().split('\n').at(-1));
const now = new Date(); now.setUTCSeconds(Math.floor(now.getUTCSeconds() / 10) * 10, 0);
msg.frames[0].ts = now.toISOString().replace('.000Z', 'Z');

need((await post({ password: fixture, message: msg }, { origin: 'https://evil.example' })).status === 403, 'other site refused');
let t = Date.now();
const w = await post({ password: randomUUID(), message: msg });
need(w.status === 401 && Date.now() - t >= 1400, 'wrong password: 401 after a pause');

calls.length = 0;
const r = await post({ password: fixture, message: msg });
const a = await r.json();
const sent = JSON.parse(calls.find(c => c.url.endsWith('/telemetry')).opt.body).messages[0];
need(r.status === 200 && a.stored === 1 && a.verdict === 'learning' && a.learning.hours_needed === 50, 'good frame stored, grade returned (learning)');
need(calls[0].opt.headers.Authorization === 'Bearer PUSH' && calls[1].opt.headers.Authorization === 'Bearer API', 'write key for storing, read key for the grade');
need(!('rig' in sent.frames[0]) && !('build' in sent) && sent.frames[0].oil_flow_lpm === msg.frames[0].oil_flow_lpm && sent.frames[0].pump_inlet_pressure_bar_g === null, 'only cloud fields forwarded; nulls kept as null');

const old = structuredClone(msg); old.frames[0].ts = '2026-01-01T00:00:00Z';
const o = await (await post({ password: fixture, message: old })).json();
need(o.stored === 0 && o.dropped === 1 && o.resync === true, 'frame from a wrong clock dropped, resync asked');
const nots = structuredClone(msg); nots.frames[0].ts = null;
const n = await (await post({ password: fixture, message: nots })).json();
need(n.dropped === 1 && n.resync === true, 'frame without time dropped, resync asked');
const str = structuredClone(msg); str.frames[0].oil_flow_lpm = '3.3';
need((await (await post({ password: fixture, message: str })).json()).dropped === 1, 'text instead of a number refused');
const other = structuredClone(msg); other.machine_id = 'SEM-0001';
need((await post({ password: fixture, message: other })).status === 400, 'another machine refused');
globalThis.__connected = false;
need((await post({ password: fixture, message: msg })).status === 423, 'cloud disconnected: 423');
console.log(bad ? `${bad} FAILED` : 'device API: all passed');
process.exit(bad ? 1 : 0);
