// Shared records (a Vercel Function, served at /api/records). What they are and every rule: api/_records.js.
//   GET                -> { items: [{ k, id, d, u }], slots: ["M-01#2026-12-28"] }  what this user may see
//   POST { op, ... }   -> { ok, items }  the records the action changed, or { error } in words for the person
// Both need the pass from /api/session (Authorization: Bearer ...).
import { OPS, out, query, visible } from './_records.js';
import { body, json, who } from './_session.js';

const busy = new Map();                                          // user -> times of their last writes: 60 a minute is plenty
export async function GET(request) {
  try {
    const u = await who(request); if (u === 'off') return json({ error: 'Shared records are not set up on this site' }, 503); if (!u) return json({ error: 'Sign in again' }, 401);
    const [rows, slots] = await Promise.all([visible(request, u), query(request, 'SLOT')]);
    return json({ v: 1, items: rows.map(out), slots: slots.map(s => s.sk.S) });
  } catch (e) { console.error('records GET', e?.message); return json({ error: 'The shared records are not answering' }, 503); }
}
export async function POST(request) {
  const [b, bad] = await body(request); if (bad) return bad;
  try {
    const u = await who(request); if (u === 'off') return json({ error: 'Shared records are not set up on this site' }, 503); if (!u) return json({ error: 'Sign in again' }, 401);
    const t = Date.now(), past = (busy.get(u.email) || []).filter(x => t - x < 60000); if (past.length >= 60) return json({ error: 'Too many changes in a minute. Wait a moment.' }, 429); busy.set(u.email, [...past, t]);
    const op = Object.hasOwn(OPS, b.op) ? OPS[b.op] : null; if (!op) return json({ error: 'Unknown action' }, 400);
    const items = await op(request, u, b);
    return json({ ok: true, items: items.map(out) });
  } catch (e) {
    if (e.status) return json({ error: e.message }, e.status);
    if (e.code === 'taken') return json({ error: 'Someone changed this a moment ago. Here is the latest.' }, 409);
    console.error('records POST', b?.op, e?.message); return json({ error: 'The shared records are not answering' }, 503);
  }
}
const no = () => json({ error: 'Not allowed' }, 405);
export const PUT = no, PATCH = no, DELETE = no;
