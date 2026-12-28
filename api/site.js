// Weather and elevation at the fleet's sites (a Vercel Function, served at /api/site).
//
// The page asks this function, which asks Open-Meteo (open-meteo.com: free weather data from national weather
// services, no key needed) on the server, so office PCs only ever talk to this website.
//
//   GET ?p=12.83,79.95;26.92,70.90   up to 12 points, latitude,longitude with at most 2 decimals each
//   -> [{ lat, lon, elevation_m, time, utc_offset_s, temp_c, feels_c, humidity_pct, rain_mm, wind_kmh,
//         code, day, high_c, low_c }, ...] in the same order
//
// "time" is the site's local time of the reading (Open-Meteo's current values are 15-minute averages).
// Elevation is Open-Meteo's terrain height at the point (90 m terrain model), the altitude shown on the dashboard.
// Answers are cached for 10 minutes on the server and Vercel's CDN.
const MAX = 12;
const KEEP_MS = 10 * 60 * 1000;
const cache = new Map();                    // query -> { at, body }

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    'Vercel-CDN-Cache-Control': 'max-age=600, stale-while-revalidate=1800' }
});

export function parsePoints(p) {
  if (typeof p !== 'string' || !p || p.length > 400) return null;
  const pts = p.split(';').map(s => s.split(','));
  if (pts.length > MAX || pts.some(x => x.length !== 2)) return null;
  const out = [];
  for (const [a, b] of pts) {
    if (!/^-?\d{1,2}(\.\d{1,2})?$/.test(a) || !/^-?\d{1,3}(\.\d{1,2})?$/.test(b)) return null;
    const lat = Number(a), lon = Number(b);
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    out.push([lat, lon]);
  }
  return out;
}

const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
export function shape(r, [lat, lon]) {
  const c = r.current || {}, d = r.daily || {};
  return { lat, lon, elevation_m: num(r.elevation), time: c.time || null, utc_offset_s: num(r.utc_offset_seconds),
    temp_c: num(c.temperature_2m), feels_c: num(c.apparent_temperature), humidity_pct: num(c.relative_humidity_2m),
    rain_mm: num(c.precipitation), wind_kmh: num(c.wind_speed_10m), code: num(c.weather_code), day: c.is_day === 1,
    high_c: num((d.temperature_2m_max || [])[0]), low_c: num((d.temperature_2m_min || [])[0]) };
}

export async function GET(request) {
  const q = new URL(request.url).searchParams;
  if ([...q.keys()].some(k => k !== 'p' && !k.startsWith('_vercel'))) return json({ error: 'Unknown route' }, 404);
  const pts = parsePoints(q.get('p'));
  if (!pts) return json({ error: 'Give p=lat,lon;lat,lon (up to 12 points, 2 decimals)' }, 400);
  const key = pts.map(x => x.join(',')).join(';'), hit = cache.get(key);
  if (hit && Date.now() - hit.at < KEEP_MS) return json(hit.body);
  const u = new URL('https://api.open-meteo.com/v1/forecast');
  u.searchParams.set('latitude', pts.map(x => x[0]).join(','));
  u.searchParams.set('longitude', pts.map(x => x[1]).join(','));
  u.searchParams.set('current', 'temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,is_day');
  u.searchParams.set('daily', 'temperature_2m_max,temperature_2m_min');
  u.searchParams.set('forecast_days', '1');
  u.searchParams.set('timezone', 'auto');
  try {
    const r = await fetch(u, { headers: { 'User-Agent': 'HICORE dashboard (hicore.vercel.app)' }, cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!r.ok) return json({ error: 'Weather service unavailable' }, 502);
    const d = await r.json();
    const list = Array.isArray(d) ? d : [d];
    if (list.length !== pts.length) return json({ error: 'Unexpected answer from the weather service' }, 502);
    const body = list.map((x, i) => shape(x, pts[i]));
    cache.set(key, { at: Date.now(), body });
    if (cache.size > 50) cache.delete(cache.keys().next().value);
    return json(body);
  } catch {
    return json({ error: 'Weather service unavailable' }, 502);
  }
}

const notAllowed = () => json({ error: 'Read-only' }, 405);
export const POST = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
