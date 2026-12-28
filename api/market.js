// Market prices behind spares and repair costs (a Vercel Function, served at /api/market).
//
// The dashboard's Costs page builds each spare's price from the markets it follows: hydraulic oil from crude oil,
// imported pumps from the rupee, steel parts from iron ore. This function fetches those markets from FRED (Federal
// Reserve Economic Data, the St. Louis Fed's free public data service, no key needed) on the server, so office PCs
// only ever talk to this website. It never fails the page: a market that can't be fetched comes from the saved copy
// in _market-snapshot.js and is marked live: false.
//
//   GET -> { fetched_at, live, source, series: { brent, inr, ore, eur, gbp } }    (eur and gbp only for showing money in other currencies)
//          each series: { id, name, unit, freq, live, last, points: [["YYYY-MM-DD", value], ...] }
//
// FRED publishes a few days to a few weeks late (daily prices about a week, iron ore's monthly average about two
// months), so "last" says how far each series reaches. The answer is cached for 6 hours on the server and Vercel's CDN
// (5 minutes when a market came from the saved copy).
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
const KEEP_MS = 6 * 3600 * 1000;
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
  const q = https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; HICORE-dashboard/1.0; +https://hicore.vercel.app)', Accept: 'text/csv,*/*' } }, r => {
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
  const pts = parseCsv(await getText(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${s.id}&cosd=${start}`, 5000), s.id);
  if (pts.length < (s.freq === 'daily' ? 60 : 4)) throw new Error('too few points');
  return pts;
}

export async function GET() {
  if (cache && Date.now() - cache.at < KEEP_MS) return json(cache.body);
  const start = new Date(Date.now() - DAYS * 864e5).toISOString().slice(0, 10);
  const keys = Object.keys(SERIES);
  const got = await Promise.allSettled(keys.map(k => fetchOne(SERIES[k], start)));
  const series = {};
  keys.forEach((k, i) => {
    const s = SERIES[k];
    if (got[i].status !== 'fulfilled') console.warn('market', k, String(got[i].reason && got[i].reason.message || got[i].reason).slice(0, 120), String(got[i].reason && got[i].reason.cause || '').slice(0, 160));
    if (got[i].status === 'fulfilled') series[k] = { ...s, live: true, points: got[i].value };
    else if (SNAPSHOT && SNAPSHOT.series && SNAPSHOT.series[k]) series[k] = { ...s, live: false, saved: SNAPSHOT.saved, points: SNAPSHOT.series[k] };
    if (series[k]) series[k].last = series[k].points[series[k].points.length - 1][0];
  });
  const live = keys.every(k => series[k] && series[k].live);
  const body = { fetched_at: new Date().toISOString(), live, source: 'FRED, Federal Reserve Bank of St. Louis', series };
  if (live) cache = { at: Date.now(), body };
  return json(body, Object.keys(series).length ? 200 : 503, live ? 21600 : 300);    // a saved copy is kept 5 minutes only, then FRED is asked again
}

const notAllowed = () => json({ error: 'Read-only' }, 405);
export const POST = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
