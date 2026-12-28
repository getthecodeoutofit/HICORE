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
  let pass = get(tab, PK), own = null, busy = false, onArrive = () => {};
  // One key per account and form. A stale tab must never replace another tab's queue.
  const prefix=OK+':';
  const memory=new Map();
  const slot=b=>prefix+JSON.stringify([b.by,b.key]);
  function saveEntry(b) {
    const name=slot(b);
    try { dev().setItem(name,JSON.stringify(b)); memory.delete(name); return true; }
    catch { memory.set(name,b); return false; }
  }
  function read(name) {
    if (memory.has(name)) return memory.get(name);
    try { return JSON.parse(get(dev,name)); } catch { return null; }
  }
  function unsent() {
    const email=HC.auth.user()?.email;
    if (!email) return [];
    const keys=new Set(memory.keys());
    try { for (const k of Object.keys(dev())) if(k.startsWith(prefix)) keys.add(k); } catch {}
    return [...keys].map(read).filter(b=>b?.by===email && b.op && b.key).sort((a,b)=>a.t-b.t);
  }
  const current=b=>read(slot(b))?.ticket===b.ticket;
  function remove(b) {
    if (!current(b)) return;
    memory.delete(slot(b));
    put(dev,slot(b),null);
  }
  // Carry forward pending submissions from the previous dashboard.
  try {
    const legacy=JSON.parse(get(dev,OK)||'[]');
    if (Array.isArray(legacy) && legacy.every(b=>!b?.op || !b.key || !b.by ||
        read(slot(b)) || saveEntry({...b,ticket:crypto.randomUUID()}))) put(dev,OK,null);
  } catch {}

  async function call(path, method, body) {
    const o = { method, cache: 'no-store', headers: {} };
    if (pass) o.headers.Authorization = 'Bearer ' + pass;
    if (body) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(body); }
    if (window.AbortSignal && AbortSignal.timeout) o.signal = AbortSignal.timeout(12000);
    let r; try { r = await fetch(path, o); } catch (e) { return { ok: false, status: 0, error: 'No connection right now.' }; }
    const d = await r.json().catch(() => null);
    if (path==='/api/records' && r.ok && !Array.isArray(d?.items)) return {ok:false,status:502,error:'Incomplete records response.'};
    return d && typeof d === 'object' ? Object.assign(d, { ok: r.ok, status: r.status }) : { ok: false, status: r.status === 200 ? 404 : r.status, error: 'The website gave no answer.' };
  }

  const R = (HC.records = {
    shared: () => !!pass,
    waiting: () => unsent().length,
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
    later(op,x,key) {
      const by=HC.auth.user()?.email;
      if (!by || !pass) return;
      saveEntry({op,x,key,by,t:Date.now(),ticket:crypto.randomUUID()});
      clearTimeout(R.timer); R.timer=setTimeout(R.flush,700);
    },
    unsent,
    onArrive(f) { onArrive = f; },
    async flush() {
      if (busy || !pass) return; busy = true;
      try {
        const session=pass;
        for (const b of unsent()) {
          if (session!==pass || HC.auth.user()?.email!==b.by) break;
          if (!current(b)) continue;
          const r=await R.send(b.op,b.x);
          if (session!==pass || HC.auth.user()?.email!==b.by) break;
          if (!current(b)) continue;
          if (r.status===425) continue; // Maintenance hasn't committed this job yet.
          if (!r.ok && ![400,403,409,422].includes(r.status)) break;
          remove(b);
          onArrive(r.ok?r.items:[],r.ok?null:r.error);
        }
      } finally { busy = false; }
    }
  });
  addEventListener('online', () => R.flush());
})();
