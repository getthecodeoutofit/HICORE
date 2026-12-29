// Market prices behind spares and repair costs (a Vercel Function, served at /api/market).
//
// The dashboard's Costs page builds each spare's price from the markets it follows: hydraulic oil from crude oil,
// imported pumps from the rupee, steel parts from iron ore. This function fetches those markets from FRED (Federal
// Reserve Economic Data, the St. Louis Fed's free public data service, no key needed) on the server, so office PCs
// only ever talk to this website. When FRED doesn't answer, oil comes from the U.S. Energy Information Administration's
// prices (the open oil-prices data set) and currencies from the European Central Bank (frankfurter.dev).
// It never fails the page: a market that can't be fetched anywhere comes from the saved copy
// in _market-snapshot.js and is marked live: false.
//
//   GET -> { fetched_at, live, source, series: { brent, inr, ore, eur, gbp } }    (eur and gbp only for showing money in other currencies)
//          each series: { id, name, unit, freq, live, last, points: [["YYYY-MM-DD", value], ...] }
//
// FRED publishes a few days to a few weeks late (daily prices about a week, iron ore's monthly average about two
// months), so "last" says how far each series reaches. The answer is cached for 6 hours on the server and Vercel's CDN
// (1 hour when iron ore came from the saved copy, 5 minutes when another market did).
import https from 'node:https';
import { SNAPSHOT } from './_market-snapshot.js';

const SERIES = {
  brent: { id: 'DCOILBRENTEU', name: 'Brent crude oil', unit: 'US$ per barrel', freq: 'daily' },
  inr: { id: 'DEXINUS', name: 'Rupees per US dollar', unit: '₹ per US$', freq: 'daily' },
  ore: { id: 'PIORECRUSDM', name: 'Iron ore', unit: 'US$ per tonne', freq: 'monthly' },
  eur: { id: 'DEXUSEU', name: 'US dollars per euro', unit: 'US$ per €', freq: 'daily' },
  gbp: { id: 'DEXUSUK', name: 'US dollars per pound', unit: 'US$ per £', freq: 'daily' }
};
const DAYS = 430;                       // enough for 6 months of history plus the 90 days the trend is fitted on
const KEEP_MS = 3600 * 1000;
let cache = null;                       // { at, body } per warm server instance

const json = (body, status = 200, keep = 21600) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    // Vercel's CDN keeps one copy for everyone; the browser asks each time (the page has its own copy in memory).
    'Vercel-CDN-Cache-Control': `max-age=${keep}, stale-while-revalidate=${keep * 4}` }
});

// One FRED series as [[date, value]]. FRED's CSV: a header, then "YYYY-MM-DD,value", with "." where there is none.
export function parseCsv(text, id) {
  const lines = String(text).trim().split(/\r?\n/);
  if (!lines.length || !new RegExp(`^(observation_date|DATE),${id}$`, 'i').test(lines[0].trim())) throw new Error('not FRED CSV');
  const pts = [];
  for (const line of lines.slice(1)) {
    const [d, v] = line.split(',');
    const x = Number(v);
    if (/^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(x) && x > 0) pts.push([d, Math.round(x * 1e4) / 1e4]);
  }
  return pts;
}

// FRED's server closes HTTP/2 (HyperText Transfer Protocol, second version) streams from fetch(), which Node 26 uses by
// default, so this asks over plain HTTPS 1.1.
const getText = (url, ms) => new Promise((ok, no) => {
  const q = https.get(url, { headers: { 'User-Agent': 'HICORE-dashboard/1.0', Accept: 'text/csv,*/*' } }, r => {
    if (r.statusCode !== 200) { r.resume(); no(new Error('FRED ' + r.statusCode)); return; }
    let t = '';
    r.setEncoding('utf8');
    r.on('data', d => { t += d; });
    r.on('end', () => ok(t));
    r.on('error', no);
  });
  q.on('error', no);
  q.setTimeout(ms, () => q.destroy(new Error('no answer in ' + ms / 1000 + ' s')));
});

async function fetchOne(s, start) {
  const pts = parseCsv(await getText(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${s.id}&cosd=${start}`, 4000), s.id);
  if (pts.length < (s.freq === 'daily' ? 60 : 4)) throw new Error('too few points');
  return pts;
}

// The same markets from their other public sources, for when FRED doesn't answer: { brent, inr, eur, gbp } as [[date, value]].
async function others(start) {
  const get = async url => { const r = await fetch(url, { signal: AbortSignal.timeout(6000) }); if (!r.ok) throw new Error('status ' + r.status); return r; };
  const [oil, fx] = await Promise.allSettled([
    get('https://raw.githubusercontent.com/datasets/oil-prices/main/data/brent-daily.csv').then(r => r.text()),
    get(`https://api.frankfurter.dev/v1/${start}..?base=USD&symbols=INR,EUR,GBP`).then(r => r.json())
  ]), out = {}, keep = (k, pts) => { const p = pts.filter(([d, v]) => d >= start && Number.isFinite(v) && v > 0).map(([d, v]) => [d, Math.round(v * 1e4) / 1e4]); if (p.length >= 60) out[k] = p; };
  if (oil.status === 'fulfilled') keep('brent', oil.value.trim().split(/\r?\n/).slice(1).map(l => l.split(',')).filter(([d]) => /^\d{4}-\d{2}-\d{2}$/.test(d)).map(([d, v]) => [d, Number(v)]));
  if (fx.status === 'fulfilled') { const days = Object.entries(fx.value.rates || {}).sort((a, b) => a[0] < b[0] ? -1 : 1); keep('inr', days.map(([d, x]) => [d, x.INR])); keep('eur', days.map(([d, x]) => [d, 1 / x.EUR])); keep('gbp', days.map(([d, x]) => [d, 1 / x.GBP])); }
  return out;
}
const FROM = { brent: 'U.S. Energy Information Administration', inr: 'European Central Bank', eur: 'European Central Bank', gbp: 'European Central Bank' };

export async function GET() {
  if (cache && Date.now() - cache.at < KEEP_MS) return json(cache.body);
  const start = new Date(Date.now() - DAYS * 864e5).toISOString().slice(0, 10);
  const keys = Object.keys(SERIES);
  const got = await Promise.allSettled(keys.map(k => fetchOne(SERIES[k], start)));
  const alt = got.some(g => g.status !== 'fulfilled') ? await others(start) : {};
  const series = {};
  keys.forEach((k, i) => {
    const s = SERIES[k];
    if (got[i].status !== 'fulfilled') console.warn('market', k, String(got[i].reason && got[i].reason.message || got[i].reason).slice(0, 120), String(got[i].reason && got[i].reason.cause || '').slice(0, 160));
    if (got[i].status === 'fulfilled') series[k] = { ...s, live: true, from: 'FRED', points: got[i].value };
    else if (alt[k]) series[k] = { ...s, live: true, from: FROM[k], points: alt[k] };
    else if (SNAPSHOT && SNAPSHOT.series && SNAPSHOT.series[k]) series[k] = { ...s, live: false, saved: SNAPSHOT.saved, points: SNAPSHOT.series[k] };
    if (series[k]) series[k].last = series[k].points[series[k].points.length - 1][0];
  });
  // Iron ore is a monthly average published months late, so a saved copy of it doesn't hold the others back.
  const live = keys.every(k => series[k] && series[k].live), usable = keys.every(k => series[k] && (series[k].live || k === 'ore'));
  const body = { fetched_at: new Date().toISOString(), live: usable, source: [...new Set(Object.values(series).map(s => s.from || 'a saved FRED copy'))].join(', '), series };
  if (usable) cache = { at: Date.now(), body };
  return json(body, Object.keys(series).length ? 200 : 503, live ? 21600 : usable ? 3600 : 300);    // a saved copy is kept a short time only, then the sources are asked again
}

const notAllowed = () => json({ error: 'Read-only' }, 405);
export const POST = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
