/* Shared records, the browser's side (the server's: api/records.js).
   Everyone signed in reads the same bookings, site logs, reports and alert marks, a few seconds after they are written.
     signIn()  gets a signed pass from the server. It is kept for this tab only, so two tabs can be two people.
     load()    everything this user may see
     send()    a site entry, alert update or job cost, checked by the server. It answers with the changed records or an error
     later()   the site manager's entries. A site has patchy signal, so each is kept on this device until the server has it
   With no server behind the page (or no table) shared() is false and app.js keeps everything in this browser, as before. */
(function () {
  'use strict';
  const HC = (window.HC = window.HC || {}), PK = 'hicore-pass', OK = 'hicore-outbox';
  const get = (st, k) => { try { return st().getItem(k); } catch (e) { return null; } }, put = (st, k, v) => { try { if (v == null) st().removeItem(k); else st().setItem(k, v); } catch (e) { /* storage blocked */ } };
  const tab = () => sessionStorage, dev = () => localStorage;
  let pass = get(tab, PK), own = null, box = [], busy = false, onArrive = () => {};
  try { box = JSON.parse(get(dev, OK) || '[]').filter(x => x && x.op); } catch (e) { box = []; }
  const keep = () => put(dev, OK, box.length ? JSON.stringify(box) : null);

  async function call(path, method, body) {
    const o = { method, cache: 'no-store', headers: {} };
    if (pass) o.headers.Authorization = 'Bearer ' + pass;
    if (body) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(body); }
    if (window.AbortSignal && AbortSignal.timeout) o.signal = AbortSignal.timeout(12000);
    let r; try { r = await fetch(path, o); } catch (e) { return { ok: false, status: 0, error: 'No connection right now.' }; }
    const d = await r.json().catch(() => null);
    return d && typeof d === 'object' ? Object.assign(d, { ok: r.ok, status: r.status }) : { ok: false, status: r.status === 200 ? 404 : r.status, error: 'The website gave no answer.' };
  }

  const R = (HC.records = {
    shared: () => !!pass,
    waiting: () => box.length,
    /* Does this site have shared records, and its own password? null until the server has answered. */
    async about() { const r = await call('/api/session', 'GET'); own = r.ok ? r : { shared: false, own: false }; return own; },
    async signIn(email, password) {
      const r = await call('/api/session', 'POST', { email, password });
      if (r.ok && r.pass) { pass = r.pass; put(tab, PK, pass); return { ok: true, status: 200 }; }
      pass = null; put(tab, PK, null); return { ok: false, status: r.status, own: r.own || own?.own, error: r.error || 'Sign-in unavailable.' };
    },
    signOut() { pass = null; put(tab, PK, null); },
    load: () => call('/api/records', 'GET'),
    send: (op, x) => call('/api/records', 'POST', Object.assign({ op }, x)),
    /* key: an entry not sent yet with the same key is replaced, so ten taps on one form are one message. */
    later(op, x, key) { const by = HC.auth.user() && HC.auth.user().email; box = box.filter(b => !(b.key === key && b.by === by)); box.push({ op, x, key, by, t: Date.now() }); keep(); clearTimeout(R.timer); R.timer = setTimeout(R.flush, 700); },
    /* This user's entries that the server doesn't have yet, so a refresh never hides them. */
    unsent: () => box.filter(b => HC.auth.user() && b.by === HC.auth.user().email),
    onArrive(f) { onArrive = f; },
    async flush() {
      if (busy || !pass) return; busy = true;
      try {
        for (const b of R.unsent()) {
          if (!pass || HC.auth.user()?.email !== b.by) break;
          if (!box.includes(b)) continue;
          if (b.op==='cost' && Date.now()-b.t>7*86400000) { box=box.filter(z=>z!==b); keep(); continue; }
          const r = await R.send(b.op, b.x);
          if (r.status===425) continue;
          if (!r.ok && (r.status === 0 || r.status === 401 || r.status === 429 || r.status >= 500)) break;      /* try again later */
          if (!box.includes(b) || HC.auth.user()?.email !== b.by) continue;
          box = box.filter(z => z !== b); keep(); onArrive(r.ok ? r.items : [], r.ok ? null : r.error);
        }
      } finally { busy = false; }
    }
  });
  addEventListener('online', () => R.flush());
})();
