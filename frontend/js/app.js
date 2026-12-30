/* HICORE dashboard app.
   Reads:  window.HICORE_CONFIG (config.js), HC sample data (js/sample-data.js), HC.auth (js/auth.js), HC.api (js/api.js).
   Does:   keeps the list of machines (sample + cloud), asks the HICORE cloud for new data on a timer,
           and draws whichever page the address (#today, #m-sem-0007 …) points at. */
(function () {
  'use strict';
  const C = window.HICORE_CONFIG || {}, HC = window.HC, API = HC.api, MK = HC.market, EP = HC.ep;
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------- dates, numbers ---------- */
  const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fd = d => `${WD[d.getDay()]} ${d.getDate()} ${MO[d.getMonth()]}`;
  const ft = d => { const h = d.getHours(), m = String(d.getMinutes()).padStart(2, '0'); return `${h % 12 || 12}:${m} ${h < 12 ? 'am' : 'pm'}`; };
  /* "Now" comes from HC.api.now(): the server's clock when we know it, so a wrong PC clock can't shift any date. */
  const nowD = () => new Date(API.now());
  const day0 = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const addD = n => { const d = day0(nowD()); d.setDate(d.getDate() + n); return d; };
  const dayIdx = d => Math.round((day0(d) - day0(nowD())) / 864e5);
  const ago = m => m == null ? 'never' : m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
  const since = m => { const d = new Date(API.now() - m * 6e4); return m < 1440 ? ft(d) : `${fd(d)}, ${ft(d)}`; };
  /* Money is worked out in rupees, because the parts are priced in India, and shown in the currency chosen in Settings. */
  const CURS = { INR: ['₹', 'en-IN', 'Rupee ₹'], USD: ['US$', 'en-US', 'US dollar'], EUR: ['€', 'en-IE', 'Euro €'], GBP: ['£', 'en-GB', 'Pound £'], AED: ['AED ', 'en-AE', 'UAE dirham'] };
  let curr = 'INR'; try { const c = localStorage.getItem('hicore-currency'); if (CURS[c]) curr = c; } catch (e) { /* storage blocked: rupees */ }
  const inr = n => {
    if (curr === 'INR') return '₹' + Math.round(n).toLocaleString('en-IN');
    const v = n / HC.market.fx()[curr], s = Math.abs(v) >= 1000 ? 10 : 1;
    return CURS[curr][0] + (Math.round(v / s) * s).toLocaleString(CURS[curr][1]);
  };
  const r100 = v => Math.round(v / 100) * 100;   /* estimates are shown to the nearest ₹100: finer would be false precision */
  const num = (v, dp) => typeof v === 'number' && isFinite(v) ? v.toLocaleString('en-IN', { minimumFractionDigits: dp, maximumFractionDigits: dp }) : '—';

  /* ---------- condition words: one colour and one icon each, everywhere ---------- */
  const IC = {
    act: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.8 15 14.2H1z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M8 6.2v3.6M8 11.9v.1" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    plan: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.3" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 4.6V8l2.4 1.7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    ok: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.3" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m5.1 8.2 2 2 3.9-4.1" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    nd: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="3 2.2"/><path d="M5.2 8h5.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    sc: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10.4 2.2a3.4 3.4 0 0 0-4 4.4L2.2 10.8a1.4 1.4 0 0 0 2 2l4.2-4.2a3.4 3.4 0 0 0 4.4-4l-2 2-1.9-.5-.5-1.9z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>'
  };
  IC.dr = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="5" r="2.8" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M2.6 14.2a5.4 5.4 0 0 1 10.8 0" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
  const SN = { act: 'Act now', plan: 'Plan service', ok: 'Healthy', nd: 'No data', sc: 'Sensor check', dr: 'Site report' };
  const chip = s => `<span class="chip ${s}">${IC[s]}${SN[s]}</span>`;
  /* A small line drawing of an excavator, shown beside machine IDs in lists. */
  const EXC = '<span class="exc" aria-hidden="true"><svg viewBox="0 0 32 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="16.5" width="16" height="4.5" rx="2.25"/><path d="M4 16.5V11.5h12.5v5"/><path d="M5.5 11.5V7.5h4.5l1.8 4"/><path d="M15 11.5 21 4.5l6 3.5"/><path d="m27 8 1.8 5.2h-4.6Z"/></svg></span>';
  /* Health as a ring: the filled arc is the health out of 100, coloured by condition. */
  const ring = (v, st, sz) => {
    const r = (sz - 8) / 2, c = 2 * Math.PI * r, off = v == null ? c : c * (1 - Math.max(0, Math.min(100, v)) / 100);
    return `<svg class="ring" width="${sz}" height="${sz}" viewBox="0 0 ${sz} ${sz}" role="img" aria-label="Health ${v == null ? 'unknown' : v + ' out of 100'}"><circle cx="${sz / 2}" cy="${sz / 2}" r="${r}" class="rt"/>` +
      (v == null ? '' : `<circle cx="${sz / 2}" cy="${sz / 2}" r="${r}" class="rv" stroke="var(--${st})" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" style="--c:${c.toFixed(1)};--o:${off.toFixed(1)}" transform="rotate(-90 ${sz / 2} ${sz / 2})"/>`) +
      `<text x="50%" y="50%" dy=".35em" text-anchor="middle" style="font-size:${Math.round(sz * (sz > 50 ? .27 : .32))}px">${v == null ? '—' : v}</text></svg>`;
  };
  const pct = v => v == null ? '—' : v < 0.01 ? '<1%' : v > 0.99 ? '>99%' : Math.round(v * 100) + '%';
  const srcTag = m => m.src === 'live' ? `<span class="src live${m.linkOff ? ' off' : ''}">${esc(m.tag || 'Live')}</span>` : m.cloud ? '<span class="src sample" title="The HICORE cloud knows this machine and has no assessment for it yet, so you see sample data">Sample, cloud linked</span>' : '<span class="src sample">Sample data</span>';
  /* A machine whose data is made up for the demo says so wherever its name is shown. */
  const isSample = id => sampleIds.has(id) && !(S.live[id] && S.live[id].st !== 'nd');
  const nmT = id => esc(nm(id));
  const RANK = { act: 0, plan: 1, nd: 2, ok: 3 };
  const site = m => HC.SITE[m.s] || HC.SITE.lab;
  const nm = id => HC.machineName(id), code = m => HC.custCode(m.id || m), size = m => (m && (m.cls || m.type));   /* its name, its owner, and the machine size whose prices it uses */

  /* ---------- state: shared through the server when it can be (js/records.js), otherwise kept in this browser ---------- */
  const KEY = 'hicore-dashboard-v3';   /* v3: jobs carry their recorded cost; prices come from the market */
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { saved = {}; }
  /* A job is one service visit on one machine:
       s     'todo' (needs a mechanic) | 'sched' (booked) | 'done' | 'cx' (booking cancelled)
       mech  the certified mechanic's ID, or null for an outside mechanic; who = the mechanic's name; cert = HICORE-certified?
       due   the booked day; done = the day the job was done; conf = the mechanic has confirmed the booking
       note  what the customer said the problem is; rep = the job done record { found, did, parts, fault }
       fresh = recorded in this browser (not part of the sample history) */
  const freshJobs = () => HC.J0.map(j => { const { dueIn, doneIn, ...rest } = j; return Object.assign(rest, { due: ymd(addD(dueIn)), done: doneIn != null ? ymd(addD(doneIn)) : null }); });
  function ymd(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
  const pd = s => { const [y, mo, da] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, mo - 1, da); };
  /* A booked job keeps the mechanic's ID; take the name from the current list so a renamed mechanic shows the same everywhere. */
  if (Array.isArray(saved.jobs)) for (const j of saved.jobs) if (j && j.mech && HC.MECH[j.mech]) j.who = HC.MECH[j.mech].name;
  const S = {
    showSample: typeof saved.showSample === 'boolean' ? saved.showSample : C.showSampleFleet !== false,
    poll: [5, 15, 30, 60].includes(saved.poll) ? saved.poll : (C.fleetRefreshSec || 30),
    /* A day with a machine down: the owner's own figure. Every spare and repair price comes from the market and the
       costs recorded on jobs (js/market.js), so the old hand-entered price list is gone. */
    down: typeof saved.down === 'number' && saved.down >= 0 ? saved.down : saved.rates && saved.rates.down >= 0 ? saved.rates.down : HC.DOWN0,
    sets: saved.sets && typeof saved.sets === 'object' ? saved.sets : {},   /* 'SEM|down', 'SEM|rate-oil' -> what that owner set */
    alertState: saved.alertState || {},
    jobs: Array.isArray(saved.jobs) ? saved.jobs : freshJobs(),
    reports: Array.isArray(saved.reports) ? saved.reports : [],   /* what operators noticed, sent by the site manager: { id, m, k, note, by, t } */
    logs: saved.logs && typeof saved.logs === 'object' ? saved.logs : {},   /* 'SEM-0003#2026-12-25' -> that machine's day (js/site-log.js) */
    days: saved.days && typeof saved.days === 'object' ? saved.days : {},   /* 'chn#2026-12-25' -> that site's day: dust and ground */
    slots: new Set(),                                           /* 'M-01#2026-12-28': days on which someone booked a mechanic */
    sh: { state: '', at: null },                                /* shared records: '' not asked yet | ok | off */
    live: {},
    wx: {},                                                     /* site id -> current weather from /api/site */
    api: { state: 'connecting', roster: [], lastOk: null }
  };
  const REC = HC.records, LG = HC.LOG;
  /* Shared records belong to everyone, so this browser then keeps only its own two settings. */
  const save = () => { try {
    if (!REC.shared()) saved = { down: S.down, sets: S.sets, alertState: S.alertState, jobs: S.jobs, reports: S.reports, logs: S.logs, days: S.days };
    localStorage.setItem(KEY, JSON.stringify(Object.assign({}, saved, { showSample: S.showSample, poll: S.poll })));
  } catch (e) { /* storage blocked: work without it */ } };
  /* Today's prices of every spare and repair, plus the owner's downtime cost: what HC.COST works with. */
  /* Jobs with their recorded cost brought to the 20-tonne scale, so a job on any machine size moves the one price list. */
  const jobF = j => { const m = byId(j.m), f = HC.clsOf(size(m)).f, it = MK.JOB_ITEMS[j.f] || [], w = it.reduce((t, [k, q]) => t + q * MK.ITEM[k].base, 0);
    return w ? it.reduce((t, [k, q]) => t + q * MK.ITEM[k].base * f[k], 0) / w : 1; };
  const JN = () => S.jobs.map(j => j.cost > 0 ? Object.assign({}, j, { cost: j.cost / jobF(j) }) : j);
  /* Today's prices for one machine's size (20-tonne when no machine is given), plus the owner's downtime cost. */
  const R = m => { const cu = m ? code(m) : myCode(), r = MK.rates(downOf(cu), JN()), f = HC.clsOf(size(m)).f; for (const k in f) if (k in r) r[k] *= f[k] * ownF(k, cu); return r; };
  /* An owner's own price for an item: exact on the day they set it, then it moves with the market behind that item.
     ownF = that price today against the market's own, 1 when the owner has set none. */
  const myCode = () => { const u = HC.auth.user() || {}; return u.customer || (u.role === 'admin' ? custF : ''); };
  const downOf = cu => { const o = S.sets[cu + '|down']; return o && typeof o.v === 'number' ? o.v : (HC.auth.user() || {}).role === 'admin' ? HC.DOWN0 : S.down; };
  const ownOf = (k, cu) => { const o = S.sets[cu + '|rate-' + k]; return o && o.v > 0 ? o : null; };
  function ownNow(k, cu) {
    const o = ownOf(k, cu); if (!o) return null;
    if (!MK.ready()) return o.v;
    const age = Math.max(0, Math.min(380, -dayIdx(pd(o.day)))), h = MK.series(k, age + 1, 1, []).hist;
    return o.v * h[h.length - 1].v / h[0].v;
  }
  const ownF = (k, cu) => { const v = ownNow(k, cu); return v == null ? 1 : v / MK.rates(0, JN())[k]; };
  let sample = [];
  const BASE = HC.sampleMachines({});   /* the sample fleet as it is, before any job or demo changes it */
  /* Demo replay: ten working days of one sample machine's pump wearing out, played in 80 seconds, for pitches. Never
     saved. Short unusual episodes come back more and more often (js/episodes.js): HICORE plans a service about six
     days before the failure and calls for action about three days before it. Each customer replays it on one of their
     own healthy machines; the admin on a Sample Mining machine, to show a pattern learned on other customers' machines
     being caught on a new one. */
  const DEMO_FOR = { SEM: 'SEM-0001', SMN: 'SMN-0004', SIP: 'SIP-0004' };
  const demoId = () => { const u = HC.auth.user(); return u && u.role === 'customer' ? DEMO_FOR[u.customer] : 'SMN-0004'; };
  const DM = { id: 'SEM-0001', dur: 80000, p: 0, on: false, playing: false, t0: 0, start: 0, crossed: {}, timer: 0, state: null, failSaid: false };
  const DEMO_SEED = 77;
  /* The demo machine on its current day: health history, condition and service window from its episodes. */
  function demoFix() {
    const b = BASE.find(m => m.id === DM.id), hpd0 = (HC.SITE[b.s] || {}).hpd || 9;
    const top = Math.min(96, b.base || 94), st = EP.demo(DM.p, hpd0, DEMO_SEED), a = st.a, h = st.failed ? 8 : EP.health(a, hpd0, top);
    DM.state = st;
    const hi = b.hi.slice(0, 30 - st.day);
    for (let d = 1; d < st.day; d++) hi.push(EP.health(EP.demo(d / EP.DEMO_DAYS, hpd0, DEMO_SEED).a, hpd0, top));
    hi.push(h);
    const svc = a.cond === 'ok' ? null : a.merged || st.failed ? { kind: 'now' } : a.proj ? { kind: 'days', lo: Math.max(1, Math.floor(a.proj[0])), hi: Math.max(2, Math.ceil(a.proj[1])) } : null;
    const lastSpell = a.seen[a.seen.length - 1];   /* k: how far the wear has got, 1 = the full pattern in HC.FM; every reading follows it */
    return { f: a.cond === 'ok' ? null : 'pump', k: a.cond === 'ok' || !lastSpell ? 0 : Math.max(0.35, Math.min(1.7, (lastSpell.peak - 1) / 1.1)), note: a.watch ? EP.plain(a, st) : null, watch: a.watch ? 'pump' : null, fix: { hi, h, st: a.cond, svc } };
  }
  /* ---------- who is signed in, and what they may see ---------- */
  const U = () => HC.auth.user();
  let custF = '';                       /* admin only: show one customer's machines */
  const openJob = j => j.s === 'todo' || j.s === 'sched';
  function sees(m) {
    const u = U(); if (!u || !m) return false;
    if (u.role === 'mechanic') return S.jobs.some(j => j.m === m.id && j.mech === u.mechanic && j.s !== 'cx');
    return HC.auth.sees(u, m) && (u.role !== 'admin' || !custF || code(m) === custF);
  }
  /* A sample machine the cloud also knows stays on sample data until the cloud has assessed it
     (condition other than nodata); after that the cloud's version replaces it. */
  const sampleIds = new Set(HC.sampleMachines({}).map(m => m.id));
  function allMachines() {
    const out = [];
    if (S.showSample) for (const m of sample) {
      const l = S.live[m.id];
      out.push(!l ? m : l.st !== 'nd' ? l : Object.assign({}, m, { cloud: 'waiting' }));
    }
    for (const l of Object.values(S.live)) if (!(S.showSample && sampleIds.has(l.id))) out.push(l);
    return out;
  }
  const machines = () => allMachines().filter(sees);
  const visIds = () => new Set(machines().map(m => m.id));
  const custOf = m => HC.CUST[code(m)] || { code: '', name: '' };
  const byKey = k => machines().find(m => m.key === k) || sample.find(m => m.key === k) || Object.values(S.live).find(m => m.key === k);
  const byId = id => machines().find(m => m.id === id) || sample.find(m => m.id === id) || Object.values(S.live).find(m => m.id === id);
  const jobOf = m => S.jobs.find(j => j.m === m.id && openJob(j));
  /* Sample machines a mechanic has serviced in this browser: back to healthy, relearning their normal. */
  function overrides() {
    const over = {};
    for (const j of S.jobs) if (j.fresh && j.s === 'done') over[j.m] = { f: null, fin: null, on: null, why: null, svcd: true,
      note: `Serviced on ${fd(pd(j.done))} by ${j.who}${j.cert ? '' : ' (outside mechanic)'}. HICORE is relearning this machine’s normal levels after the service.` };
    if (DM.on && !over[DM.id]) over[DM.id] = demoFix();
    return over;
  }
  const rebuild = () => { sample = HC.sampleMachines(overrides()); };
  rebuild();

  /* ---------- shared records: everyone's bookings, site logs, reports and marks, laid over the sample jobs ---------- */
  const rec = new Map();                /* 'job|JB-118' -> { k, id, d, u }: the newest version of each record */
  const take = items => { for (const i of items || []) { const k = (i.c || '') + i.k + '|' + i.id, o = rec.get(k); if (!o || i.u >= o.u) rec.set(k, i); } };
  function lay() {
    const demo = Object.entries(S.alertState).filter(([id]) => id.startsWith('DM-'));
    S.jobs = freshJobs().concat(S.jobs.filter(j => j.demo)); S.alertState = Object.fromEntries(demo); S.reports = []; S.logs = {}; S.days = {}; S.down = HC.DOWN0; S.sets = {};
    for (const { k, id, d, c } of rec.values()) {
      if (k === 'job') { const n = S.jobs.findIndex(j => j.id === id), j = Object.assign({}, d); if (j.mech && HC.MECH[j.mech]) j.who = HC.MECH[j.mech].name; if (n < 0) S.jobs.push(j); else S.jobs[n] = j; }
      else if (k === 'alert') S.alertState[id] = d;
      else if (k === 'report') S.reports.push(Object.assign({ id }, d));
      else if (k === 'log') S.logs[id] = d;
      else if (k === 'day') S.days[id] = d;
      else if (k === 'set') { S.sets[c + '|' + id] = d; if (id === 'down' && (U() || {}).role === 'customer') S.down = d.v; }
    }
    const u = U();
    for (const { op, x, t } of u ? REC.unsent() : []) {          /* what this person wrote and the server doesn't have yet */
      if (op === 'log') S.logs[`${x.m}#${x.day}`] = Object.assign({}, x.log, { by: u.name, t });
      else if (op === 'day') S.days[`${u.site}#${x.day}`] = Object.assign({}, x.log, { by: u.name, t });
      else if (op === 'report' && !S.reports.some(r => r.id === x.id)) S.reports.push({ id: x.id, m: x.m, k: x.f, note: x.note, by: u.name, t: x.t });
    }
  }
  let pulling = false;
  async function pull() {
    const u = U(); if (!u || !REC.shared() || pulling) return;
    pulling = true;
    try {
      let r = await REC.load();
      if (r.status === 401) { const again = await HC.auth.signIn(u.email, HC.auth.DEMO_PASSWORD); if (again.error) { signOut(); toast('Your sign-in ran out. Sign in again'); return; } r = await REC.load(); }
      if (U() !== u) return;
      if (r.ok) { rec.clear(); take(r.items); S.slots = new Set(r.slots); S.sh = { state: 'ok', at: nowD() }; lay(); rebuild(); draftSafe(render); REC.flush(); }
      else S.sh.state = 'off';
    } finally { pulling = false; }
  }
  /* A refresh never wipes a form someone is filling in. */
  const typing = () => { const a = document.activeElement; return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.closest('form,.rates,.nrec') && a.closest('main')) || [...document.querySelectorAll('.view.on form :is(input,textarea)')].some(x => x.type !== 'checkbox' && x.value !== x.defaultValue); };
  const draftSafe = f => { if (!typing()) f(); };
  REC.onArrive((items, err) => { take(items); lay(); rebuild(); draftSafe(render); if (err) toast(err); });
  /* One action by an owner, a mechanic or a site manager. Shared: the server checks it and answers with the changed
     records, or says why not. In this browser only: here() does it. said() is what the person reads when it worked. */
  async function act(btn, op, x, here, said) {
    if (!REC.shared() || (DM.on && x.m === DM.id)) { here(); save(); rebuild(); render(); if (said) toast(said()); return true; }
    if (btn) btn.disabled = true;
    const r = await REC.send(op, x);
    if (btn) btn.disabled = false;
    if (!r.ok) { toast(r.status === 0 ? 'No connection, so nothing was changed. Try again' : r.error || 'That didn’t work. Try again'); if (r.status === 409 || r.status === 401) pull(); return false; }
    take(r.items); lay(); rebuild(); render(); if (said) toast(said(r)); pull(); return true;
  }

  /* ---------- alerts: sample ones from the data file, live ones from each live machine's state ---------- */
  /* A live alert keeps the time it was first seen in this tab, so the list doesn't jump at every reading. */
  const seenAt = {}, firstSeen = (id, at) => (seenAt[id] = seenAt[id] || (at ? new Date(at) : nowD()));
  function alerts() {
    const list = [];
    if (S.showSample) for (const a of HC.A0) {
      const m = sample.find(x => x.id === a.m);
      list.push(Object.assign({ t: new Date(API.now() - a.ago * 6e4) }, a, a.pat ? { msg: HC.patternMsg(a.f, m && m.type) } : {}, S.alertState[a.id] || {}));
    }
    if (DM.on) for (const st of ['plan', 'act']) if (DM.crossed[st]) {
      const id = 'DM-' + st, x = DM.crossed[st];
      list.push(Object.assign({ id, m: DM.id, st, f: 'pump', s: 'new', pat: st === 'plan' ? 1 : 0, t: new Date(x.t), msg: x.msg }, S.alertState[id] || {}));
    }
    for (const m of Object.values(S.live)) {
      if (m.st !== 'act' && m.st !== 'plan') continue;
      const id = `LV-${m.id}-${m.st}-${m.f || 'x'}`;
      const fx = m.f && HC.F[m.f];
      list.push(Object.assign({ id, m: m.id, st: m.st, f: m.f, s: 'new', live: true,
        t: firstSeen(id, m.assessedAt),
        msg: (m.st === 'act' ? 'Inspect: ' : 'Plan a service: ') + (m.brief ? [m.brief.title, m.brief.summary.split(' · ')[1]].filter(Boolean).join('. ') : fx ? probs(m).map(f => HC.F[f].short.toLowerCase()).join(' and ') : m.node && Rig.outlook(m) || 'see machine page') }, S.alertState[id] || {}));
    }
    for (const r of S.reports) if (LG.isFeel(r.k)) list.push(Object.assign({ id: r.id, m: r.m, st: 'dr', s: 'new', t: new Date(r.t), msg: `${LG.name(LG.FEELS, r.k)}${r.note ? ': “' + r.note + '”' : ''}. Told by ${r.by}, the site manager` }, S.alertState[r.id] || {}));
    const vis = visIds();
    return list.filter(a => vis.has(a.m)).sort((a, b) => b.t - a.t);
  }
  const openAlerts = () => alerts().filter(a => a.s !== 'closed');

  /* ---------- service window: one text for sample days, live operating hours, or "now" ---------- */
  const hpd = m => site(m).hpd || 10;
  /* The window in working days, [earliest, latest]: the cloud counts running hours, an owner plans in days. */
  const dayW = m => (m.svc.kind === 'days' ? [m.svc.lo, m.svc.hi] : [Math.max(1, Math.floor(m.svc.lo / hpd(m))), Math.max(2, Math.ceil(m.svc.hi / hpd(m)))]);
  /* The lab rig's window is in pump-hours: it runs when the lab runs it, so it never becomes dates. */
  const ph = v => (v < 10 ? Math.round(v * 10) / 10 : Math.round(v)).toLocaleString('en-IN');
  function win(m) {
    const v = m.svc; if (!v) return '';
    if (v.kind === 'now') return 'Inspect now';
    if (v.pump) return `within ${ph(v.lo)}–${ph(v.hi)} pump-hours`;
    return dayW(m).map(d => fd(addD(d))).join(' – ');
  }
  /* A visit that comes too late: its day has passed, or it is after the last day the repair should wait. */
  const lastDay = m => (!m || !m.svc || m.svc.pump ? null : m.svc.kind === 'now' ? 0 : dayW(m)[1]);
  function late(j) {
    if (!j || j.s !== 'sched') return '';
    const due = dayIdx(pd(j.due)), end = lastDay(byId(j.m)), w = due < 0 ? `Overdue. The visit was planned for ${fd(pd(j.due))}.` : end != null && due > end ? `Booked too late. Fix it by ${fd(addD(end))}.` : '';
    return w ? `<p class="late">${IC.act}<span>${w}</span></p>` : '';
  }
  /* When the mechanic must order the parts: their usual delivery time against the visit or the last safe day. */
  const LEAD = { pump: 5, filter: 2, contam: 3, heat: 1, cav: 2, water: 3, oil: 4 };
  function partsBy(m, j) {
    const days = m && (m.st === 'act' || m.st === 'plan') && LEAD[m.f]; if (!days) return '';
    const by = Math.min(lastDay(m) ?? Infinity, j && j.due ? dayIdx(pd(j.due)) : Infinity);
    return `<p class="sm mut">Parts: ${!Number.isFinite(by) ? 'check stock' : by <= days ? '<b class="now">order now</b>' : `order by ${fd(addD(by - days))}`} · <span>usual delivery ${days} ${days === 1 ? 'day' : 'days'}</span></p>`;
  }
  /* A new warning from a machine that reports through the cloud stays on top of every page until the owner opens it,
     marks it as seen or closes the bar. Home and Alerts already show it. */
  const barOff = new Set();
  function warnBar(fresh) {
    const v = (document.querySelector('.view.on') || { dataset: {} }).dataset.v, u = U(), l = u && u.role === 'customer' && !['brief', 'alerts', 'login'].includes(v) ? fresh.filter(a => a.live && !barOff.has(a.id)).sort((a, b) => (b.st === 'act') - (a.st === 'act')) : [], a = l[0], m = a && byId(a.m), bar = $('wbar'), here = m && l.length === 1 && location.hash === '#m-' + m.key;
    bar.hidden = !m || here; if (bar.hidden) return;
    bar.className = 'wbar no-print ' + a.st; bar.dataset.ids = l.map(x => x.id).join(' ');
    const h = `${IC[a.st]}<p><b>${esc(nm(a.m))}: ${esc((m.brief && m.brief.title) || (m.f && HC.F[m.f].short) || 'needs a look')}.</b> ${a.st === 'act' ? 'Act now' : 'Plan a repair'}${l.length > 1 ? `, and ${l.length - 1} more` : ''}</p><a class="btn" href="${l.length > 1 ? '#alerts' : '#m-' + esc(m.key)}">${l.length > 1 ? 'See alerts' : 'Open'}</a><button class="btn" type="button" data-wx="1">Close</button>`;
    if (bar.dataset.h !== h) { bar.innerHTML = h; bar.dataset.h = h; }
  }
  document.addEventListener('click', e => { if (!e.target.closest('[data-wx]')) return; const b = $('wbar'); (b.dataset.ids || '').split(' ').forEach(x => barOff.add(x)); b.hidden = true; });
  function winSub(m) {
    const v = m.svc; if (!v) return '';
    if (v.kind === 'now') return 'it has reached its service limit';
    if (v.pump) return 'of running, at the pace its warning signs are growing';
    if (v.kind === 'days') return `about ${Math.round(v.lo * hpd(m))}–${Math.round(v.hi * hpd(m))} operating hours at ${hpd(m)} h a day`;
    return `${v.lo}–${v.hi} operating hours, at about ${hpd(m)} h a day`;
  }
  /* Short phrase for sentences: 'service by Fri 18 Dec', 'service within 50-100 operating hours', 'inspection now'. */
  function byWhen(m) {
    const v = m.svc; if (!v) return '';
    if (v.kind === 'now') return 'inspection now';
    if (v.pump) return 'service ' + win(m);
    return 'service by ' + win(m).split(' – ').pop();
  }
  const daysLo = m => !m.svc ? Infinity : m.svc.kind === 'now' ? 0 : m.svc.kind === 'days' ? m.svc.lo : m.svc.lo / hpd(m);
  const byRank = (a, b) => RANK[a.st] - RANK[b.st] || (!!b.sensor - !!a.sensor) || daysLo(a) - daysLo(b) || (a.h == null ? 101 : a.h) - (b.h == null ? 101 : b.h);

  /* One-screen pages: from this window size up a page fills the window exactly (styles.css .fit) and its charts take the
     height that is left. Smaller windows and phones scroll as usual. room(el, used, lo, hi) = the height a chart may
     take inside el once "used" pixels are gone, kept between lo and hi. */
  const fitMq = matchMedia('(min-width: 900px) and (min-height: 560px)');
  const room = (el, used, lo, hi, plain) => (fitMq.matches && el && el.clientHeight ? Math.max(lo, Math.min(hi, el.clientHeight - used)) : plain);
  /* The tabs inside a page: one look and one behaviour everywhere. attr = the data attribute the click handler reads. */
  const tabBar = (box, list, on, attr) => {
    box.innerHTML = list.map(([k, l]) => `<button type="button" role="tab" data-${attr}="${k}" aria-selected="${on === k}" tabindex="${on === k ? 0 : -1}">${l}</button>`).join('');
    const b = box.querySelector('[aria-selected=true]'), l = b ? b.offsetLeft - box.offsetLeft : 0;                 /* on a phone the chosen tab may lie outside the bar: bring it in */
    if (b && box.scrollWidth > box.clientWidth && (l < box.scrollLeft || l + b.offsetWidth > box.scrollLeft + box.clientWidth)) box.scrollLeft = l - 24;
  };
  /* Lists are drawn again every few seconds. el.html = … touches the page only when something changed, so nothing
     flickers, a tap is never lost and scrolling stays smooth. */
  Object.defineProperty(Element.prototype, 'html', { set(h) { if (this._h !== h) { this._h = h; this.innerHTML = h; } } });
  const showPanel = (box, on) => box.querySelectorAll(':scope>section').forEach(x => { x.hidden = x.dataset.t !== on; });

  let tt;
  const toast = t => { const e = $('toast'); e.textContent = t; e.hidden = false; clearTimeout(tt); tt = setTimeout(() => { e.hidden = true; }, 2600); };

  /* ================= MACHINES: what needs attention first, every healthy machine one tap away ================= */
  let filt = '', siteF = '', query = '', offOpen = false;
  /* All machines, By site and HICORE units are three views of one list, so they share their tabs. */
  document.querySelectorAll('[data-pt]').forEach(n => { n.innerHTML = (['report', 'history'].includes(n.dataset.pt) ? [['report', 'Monthly report'], ['history', 'All events']] : [['today', 'All machines'], ['sites', 'By site'], ['units', 'Signal and units']]).map(([k, l]) => `<a href="#${k}"${n.dataset.pt === k ? ' aria-current="page"' : ''}>${l}</a>`).join(''); });
  function fillSiteSelect() {
    const used = new Set(machines().map(m => m.s));
    $('si').innerHTML = '<option value="">All sites</option>' + HC.SITES.filter(x => used.has(x.id)).map(x => `<option value="${x.id}"${x.id === siteF ? ' selected' : ''}>${esc(x.short)}</option>`).join('');
  }
  function actBtns(m, onPage) {
    const j = jobOf(m);
    let b = '';
    const mech = (U() || {}).role === 'mechanic';
    if (m.st === 'nd' && !m.linkOff && !mech) b += `<a class="btn" href="#units">Check the unit</a>`;
    else if (j && j.s === 'sched') b += `<a class="btn" href="#m-${esc(m.key)}" data-svc="1" title="${esc(j.who)}${j.conf ? '' : ', still to confirm'}">${IC.ok}Booked${onPage ? ': ' + esc(j.who.split(' ')[0]) + ', ' : ' '}${fd(pd(j.due))}</a>`;
    else if ((m.st === 'act' || m.st === 'plan') && m.f && !mech) b += `<button class="btn pri" type="button" data-bk="${esc(m.key)}">Book a mechanic</button>`;
    if (!onPage && !b) b = `<a class="btn ghost" href="#m-${esc(m.key)}">Open</a>`;
    return b;
  }
  /* How long there is, in the shortest form: "2–4 days", "Now". */
  const longTxt = m => { const v = m.svc; return !v ? '' : v.kind === 'now' ? 'Now' : v.pump ? `${ph(v.lo)}–${ph(v.hi)} pump-hours` : `${dayW(m).join('–')} days`; };
  /* One machine that needs something, as a row: its health, what is wrong, how long there is, what waiting costs, and
     the one thing to press. The three questions an owner asks, answered for the whole fleet on one screen. */
  function needRow(m, i) {
    const fx = m.f && HC.F[m.f], cs = m.f && HC.CLS[size(m)] && HC.COST[m.f], need = m.st === 'act' || m.st === 'plan', Rt = R(m), adm = (U() || {}).role === 'admin';
    const what = m.st === 'nd' ? (m.linkOff ? 'Not connected yet' : 'No data') : m.st === 'ok' ? `${m.sensor} sensor` : fx ? fx.short : 'Needs a look';
    const why = m.st === 'nd' ? (m.linkOff ? 'waiting for its cloud link' : m.last != null ? `since ${since(m.last)}` : '') : m.st === 'ok' ? 'check it at the next stop' : (m.also || []).length ? 'and ' + m.also.map(x => HC.F[x.f].short.toLowerCase()).join(', ') : '';
    const e = need && cs ? r100(cs.e(Rt)) : 0, b = need && cs ? r100(cs.b(Rt)) : 0;
    return `<article class="nr ${m.st === 'ok' ? 'sc' : m.st}" data-go="m-${esc(m.key)}" style="--i:${i}">${ring(m.h, m.st, 46)}
      <div class="nri"><a href="#m-${esc(m.key)}">${nmT(m.id)}</a><span>${esc(site(m).short)}${adm ? ' · ' + esc(custOf(m).name) : ''}</span></div>
      <div class="nrw">${IC[m.st === 'ok' ? 'sc' : m.st]}<div><b>${esc(what)}</b>${why ? `<span>${esc(why)}</span>` : ''}</div></div>
      <div class="nrt">${need && m.svc ? `<p><b>${esc(longTxt(m))}</b>${m.svc.kind === 'now' ? '' : `<span>${esc(m.svc.pump ? '' : 'by ' + win(m).split(' – ').pop())}</span>`}</p>` : ''}</div>
      <div class="nrc">${e ? `<p><b>${inr(e)}</b><span>now</span></p><small>${inr(b)} if it breaks</small>` : ''}</div>
      <div class="acts">${actBtns(m)}</div></article>`;
  }
  function today() {
    fillSiteSelect();
    const adm = (U() || {}).role === 'admin';
    $('cf-l').hidden = !adm;
    if (adm) $('cf').innerHTML = '<option value="">All customers</option>' + HC.CUSTOMERS.map(c => `<option value="${c.code}"${c.code === custF ? ' selected' : ''}>${esc(c.name)}</option>`).join('');
    const all = machines().filter(m => !siteF || m.s === siteF), c = { act: 0, plan: 0, ok: 0, nd: 0 };
    all.forEach(m => c[m.st]++);
    const pl = (n, a, b) => n === 1 ? a : b, nsc = all.filter(m => m.sensor).length, nw = all.filter(m => m.watch).length;
    const h = [];
    if (c.act) h.push(`${c.act} ${pl(c.act, 'machine needs', 'machines need')} action now`);
    if (c.plan) h.push(`${c.plan} ${pl(c.plan, 'needs', 'need')} a service planned`);
    $('th').textContent = !all.length ? 'No machines to show yet' : h.length ? h.join(', ') : 'All machines are healthy';
    $('ts').textContent = all.length ? `${all.length - c.nd} of ${all.length} machines sending data` + (nsc ? ` · ${nsc} ${pl(nsc, 'sensor needs', 'sensors need')} checking` : '') + (nw ? ` · ${nw} being watched` : '') :
      'No machines yet. Switch on the sample fleet in Settings to see a demo.';
    $('tk').innerHTML = ['act', 'plan', 'ok', 'nd'].map(s => `<button type="button" class="${s}" data-f="${s}" aria-pressed="${filt === s}" title="${filt === s ? 'Show every machine' : 'Show only these'}">${IC[s]}<b>${c[s]}</b>${SN[s]}</button>`).join('');
    const hit = all.filter(m => (!filt || m.st === filt) && (!query || (m.id + ' ' + nm(m.id)).toLowerCase().includes(query))).sort(byRank);
    const off = hit.filter(m => m.st === 'nd'), fold = off.length > 1 && !filt && !query;
    const need = hit.filter(m => m.st !== 'ok' && !(fold && m.st === 'nd') || m.st === 'ok' && m.sensor), fine = hit.filter(m => m.st === 'ok' && !m.sensor);
    $('tc').html = need.length ? `<div class="nrh" aria-hidden="true"><span></span><span>Machine</span><span>Problem</span><span>Time left to fix it</span><span>Cost to fix</span><span></span></div>${need.map(needRow).join('')}` : fold ? '' : filt && filt !== 'ok' || query && !fine.length ? '<p class="empty">No machines match.</p>' : '';
    $('to').html = !fold ? '' : `<button type="button" class="offb" data-off="1" aria-expanded="${offOpen}">${IC.nd}<span><b>${off.length} machines are not sending data</b><small>${esc(off.map(m => nm(m.id)).join(', '))}</small></span><em>${offOpen ? 'Hide' : 'Show'}</em></button>${offOpen ? off.map(needRow).join('') : ''}`;
    $('tb').html = fine.length ? `<h2 class="hth">Working normally <span>${fine.length}</span></h2><div class="hts">${fine.map(m => `<a class="ht" href="#m-${esc(m.key)}">${ring(m.h, m.st, 38)}<span><b>${nmT(m.id)}</b>${m.watch ? `<small class="wt">Watching ${esc(WATCH[m.watch])}</small>` : `<small>${esc(site(m).short)} · ${esc(String(m.type).replace(' excavator', ''))}</small>`}</span></a>`).join('')}</div>` : '';
  }

  /* ================= SITE WEATHER (Open-Meteo, through /api/site) ================= */
  /* The page asks its own server (api/site.js), which asks Open-Meteo, so office PCs only ever reach this website.
     Current values are Open-Meteo's 15-minute averages at the site; elevation is its terrain height there. Until an
     answer arrives (or if the service is down) each site shows its typical climate from js/sample-data.js. */
  const WMO = { 0: 'clear sky', 1: 'mainly clear', 2: 'partly cloudy', 3: 'overcast', 45: 'fog', 48: 'freezing fog', 51: 'light drizzle', 53: 'drizzle', 55: 'heavy drizzle',
    56: 'freezing drizzle', 57: 'freezing drizzle', 61: 'light rain', 63: 'rain', 65: 'heavy rain', 66: 'freezing rain', 67: 'freezing rain', 71: 'light snow', 73: 'snow',
    75: 'heavy snow', 77: 'snow grains', 80: 'light showers', 81: 'showers', 82: 'heavy showers', 85: 'snow showers', 86: 'heavy snow showers', 95: 'thunderstorm',
    96: 'thunderstorm with hail', 99: 'thunderstorm with hail' };
  const WX_SITES = () => HC.SITES.filter(x => typeof x.lat === 'number' && x.id !== 'lab');
  let wxAt = 0;
  async function loadWx() {
    if (document.hidden || Date.now() - wxAt < 9 * 60000) return;
    wxAt = Date.now();
    const list = WX_SITES(), p = list.map(x => `${x.lat.toFixed(2)},${x.lon.toFixed(2)}`).join(';');
    try {
      const r = await fetch('/api/site?p=' + encodeURIComponent(p), { cache: 'no-store' });
      const d = r.ok ? await r.json() : null;
      if (!Array.isArray(d) || d.length !== list.length) return;
      list.forEach((x, i) => { if (d[i] && typeof d[i].temp_c === 'number') S.wx[x.id] = Object.assign({ got: Date.now() }, d[i]); });
      render();
    } catch (e) { /* the typical climate stays on show */ }
  }
  const deg = v => `${String(Math.round(v)).replace('-', '−')} °C`;
  /* "29 °C, partly cloudy" now, or the typical climate when there is no live reading. */
  const wxNow = x => { const w = S.wx[x.id]; return w ? `${deg(w.temp_c)}, ${WMO[w.code] || 'weather code ' + w.code}` : x.amb; };
  /* "feels 33 °C · humidity 74 % · wind 12 km/h · low 24 °C, high 31 °C today · 2:15 pm at the site" */
  function wxMore(x) {
    const w = S.wx[x.id]; if (!w) return x.id === 'lab' ? '' : 'Typical for the site; live weather not loaded';
    const t = w.time ? w.time.slice(11, 16) : '', [hh, mm] = t.split(':').map(Number), at = t ? `${hh % 12 || 12}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'am' : 'pm'}` : '';
    return [w.feels_c != null && `feels ${deg(w.feels_c)}`, w.humidity_pct != null && `humidity ${Math.round(w.humidity_pct)} %`, w.wind_kmh != null && `wind ${Math.round(w.wind_kmh)} km/h`,
      w.rain_mm > 0 && `rain ${w.rain_mm} mm`, w.low_c != null && w.high_c != null && `low ${deg(w.low_c)}, high ${deg(w.high_c)} today`, at && `${at} at the site, Open-Meteo`].filter(Boolean).join(' · ');
  }

  /* ================= SITES ================= */
  function siteLine(x, ms) {
    const d = S.days[`${x.id}#${ymd(nowD())}`], f = ms.filter(m => LG.filled(S.logs[logKey(m, 0)])).length;
    return d || f ? `<p class="sln">${IC.ok}<span>Site log today: ${[d && (d.dust || d.ground) ? dayWords({ dust: d.dust, ground: d.ground }).toLowerCase() : '', `${f} of ${ms.length} machines filled`].filter(Boolean).join(', ')}</span></p>` : '';
  }
  function sitesView() {
    const all = machines(), used = HC.SITES.filter(x => all.some(m => m.s === x.id));
    $('sth').textContent = `${all.length} machines on ${used.length} ${used.length === 1 ? 'site' : 'sites'}`;
    $('sl').html = used.map((x, i) => {
      const ms = all.filter(m => m.s === x.id).sort(byRank), w = S.wx[x.id];
      return `<article class="site" style="--i:${i}"><div class="sih"><h2>${esc(x.name)}</h2><p title="${esc(wxMore(x))}">${esc(wxNow(x))}</p>${siteLine(x, ms)}</div>
        <ul class="gml">${ms.map(m => `<li class="${m.st}"><a href="#m-${esc(m.key)}">${m.sensor && m.st === 'ok' ? IC.sc : IC[m.st]}<b>${nmT(m.id)}</b><span>${esc(m.st === 'act' || m.st === 'plan' ? probTxt(m) : m.st === 'nd' ? 'No data' : m.sensor ? m.sensor + ' sensor to check' : m.watch ? 'Watching ' + WATCH[m.watch] : m.type)}</span>${ring(m.h, m.st, 32)}</a></li>`).join('')}</ul></article>`;
    }).join('');
  }

  /* ================= MACHINE ================= */
  let cur = null, backTo = 'today';
  /* The machines in the order of the list, the most urgent first: previous, next and a way to send this one to someone. */
  const lineUp = () => machines().filter(x => !siteF || x.s === siteF).sort(byRank);
  function stepper(m) {
    let l = lineUp(), i = l.findIndex(x => x.key === m.key); if (i < 0) { l = machines().sort(byRank); i = l.findIndex(x => x.key === m.key); }
    const a = (x, w, d) => x ? `<a class="stp" href="#m-${esc(x.key)}" data-step="1" aria-label="${w}: ${esc(nm(x.id))}" title="${w}: ${esc(nm(x.id))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg></a>` : `<span class="stp off" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="${d}"/></svg></span>`;
    return `<div class="stps2">${a(l[i - 1], 'Previous machine', 'm14.5 6-6 6 6 6')}<span class="sm mut">${i + 1} / ${l.length}</span>${a(l[i + 1], 'Next machine', 'm9.5 6 6 6-6 6')}<button class="stp" type="button" data-share="1" aria-label="Share this machine" title="Share this machine"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="12" r="2.4"/><circle cx="17.5" cy="6" r="2.4"/><circle cx="17.5" cy="18" r="2.4"/><path d="m8.2 10.9 7.1-3.8M8.2 13.1l7.1 3.8"/></svg></button></div>`;
  }
  /* A short message for WhatsApp or any app the phone offers. Nothing is sent until the person picks who gets it. */
  function shareText(m) {
    const cs = costNow(m), need = m.st === 'act' || m.st === 'plan', v = m.svc, j = jobOf(m);
    return [`*${nm(m.id)}*, ${site(m).name}`, m.st === 'nd' ? 'No data from this machine now.' : m.st === 'ok' ? `Working normally. Health ${m.h} of 100.` : `${probTxt(m)}. Health ${m.h} of 100.`,
      need && v ? (v.kind === 'now' ? 'Fix it now.' : `Fix it by ${win(m).split(' – ').pop()}.`) : '', need && cs ? `Repair about ${inr(cs)} now, ${inr(costBreak(m))} if it breaks.` : '', j && j.s === 'sched' ? `Booked: ${j.who}, ${fd(pd(j.due))}.` : '',
      m.src === 'live' ? '' : '(Sample data)', `${location.origin}/#m-${m.key}`].filter(Boolean).join('\n');
  }
  async function shareNow() {
    const m = cur && byKey(cur.key); if (!m) return; const text = shareText(m);
    if (navigator.share && matchMedia('(pointer:coarse)').matches) { try { await navigator.share({ text }); } catch (e) { /* closed without sending */ } return; }
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
  }
  /* Swipe the coloured box sideways for the next or previous machine. */
  let sw = null;
  $('mh').addEventListener('touchstart', e => { const t = e.touches[0]; sw = e.touches.length === 1 && e.target.closest('.ans') ? [t.clientX, t.clientY] : null; }, { passive: true });
  $('mh').addEventListener('touchend', e => {
    if (!sw) return; const t = e.changedTouches[0], dx = t.clientX - sw[0], dy = t.clientY - sw[1]; sw = null;
    if (Math.abs(dx) < 70 || Math.abs(dy) > 45) return;
    const a = $('mh').querySelectorAll('.stps2>:is(a,span.off)')[dx < 0 ? 1 : 0]; if (a && a.href) location.hash = a.getAttribute('href');
  }, { passive: true });
  const rel = r => Math.abs(r - 1) < 0.06 ? 'normal' : r >= 1.95 ? `${r.toFixed(1)}× normal` : r > 1 ? `${Math.round((r - 1) * 100)}% above normal` : `${Math.round((1 - r) * 100)}% below normal`;
  /* One screen: what is wrong, how long there is and what waiting costs, next to a picture of the oil's round trip.
     Everything else is one tap away in the tabs under it, in the same screen. */
  let mtab = 'signs', mpart = '', mread = '';
  const MTABS = [['signs', 'Warning signs'], ['read', 'Sensors'], ['svc', 'Repair'], ['parts', 'Details']];
  const NTABS = [['pred', 'Predictions'], ['past', 'History'], ['live', 'Sensors'], ['svc', 'Repair'], ['parts', 'Details']];
  /* Two tabs hold two boxes each: what to do with its cost comparison, and the parts with the machine's own facts. */
  const PANES = { svc: ['svc', 'wait'], parts: ['parts', 'info'] };
  /* What HICORE is watching on a machine that needs nothing yet, in the owner's words. */
  const WATCH = { pump: 'the pump', cav: 'the pump’s suction side', filter: 'the filter', contam: 'the oil', water: 'the oil', oil: 'the oil', heat: 'the cooling' };
  /* A machine can have several problems at once. m.f is the most urgent; m.also holds the others. */
  const probs = m => [m.f].concat((m.also || []).map(x => x.f)).filter(f => f && HC.F[f]);
  const probTxt = m => { const p = probs(m); return p.length ? HC.F[p[0]].short + (p.length > 1 ? `, and ${p.length - 1} more` : '') : 'Needs a look'; };
  const RISKW = { act: 'Signs now', plan: 'Rising risk', ok: 'Low risk', nd: 'No data' };
  /* What is off, as [reading, ratio to its normal]: from the cloud, or for sample machines the pattern of their problem,
     scaled by how far it has got (k, only the demo machine changes it). */
  const evOf = m => (m.src === 'live' ? m.ev : m.f && HC.F[m.f] ? HC.F[m.f].ev.map(([l, r]) => [l, 1 + (r - 1) * (m.k == null ? 1 : m.k)]).concat((m.also || []).flatMap(x => HC.F[x.f].ev.slice(0, 2).map(([l, r]) => [l, 1 + (r - 1) * (100 - x.h) / 60]))) : null) || [];
  /* The most telling reading, for the middle of the loop. */
  const MAIN = { pump: 'case', filter: 'dp', contam: 'part', heat: 'temp', cav: 'pin', water: 'water', oil: 'case' };   /* the reading each problem shows in first */
  function loopMid(m, R0) {
    const nd = m.st === 'nd'; if (nd || !R0.flow) return {};
    const ev = evOf(m), need = m.st === 'act' || m.st === 'plan', k = MAIN[m.f];
    if (need && !ev.length && k && R0[k]) return { label: CHK[k][1].replace(/ \(.*\)/, ''), value: num(R0[k][0], CHK[k][3]), unit: CHK[k][2], note: `normal ${num(R0[k][1], CHK[k][3])}`, st: m.st };
    if (need && ev.length) {
      const top = ev.slice().sort((a, b) => Math.abs(Math.log(b[1])) - Math.abs(Math.log(a[1])))[0];
      return { label: top[0], value: top[1] >= 1.95 ? `${top[1].toFixed(1)}×` : `${top[1] > 1 ? '+' : '−'}${Math.round(Math.abs(top[1] - 1) * 100)} %`, unit: top[1] >= 1.95 ? 'its normal' : 'against normal', note: '', st: m.st };
    }
    return { label: 'Oil flow', value: num(R0.flow[0], 0), unit: 'L/min', note: `normal ${num(R0.flow[1], 0)}`, st: '' };
  }
  function machineView(m) {
    if (!cur || cur.key !== m.key) { mpart = ''; mread = ''; }
    cur = m;
    const st = site(m), fx = m.f && HC.F[m.f], cs = m.f && HC.COST[m.f], live = m.src === 'live', Rt = R(m);
    let big, sub;
    if (m.st === 'nd') { big = m.linkOff ? 'Not connected yet' : m.last != null ? `No data since ${since(m.last)}` : 'No data yet'; sub = live ? (m.reason || '') : `The unit may be switched off with the machine, or out of signal. Last known health was ${m.h}. It stores its readings and sends them when it reconnects.`; }
    else if (m.st === 'ok') { big = m.learning ? 'Learning its normal levels' : 'Working normally'; sub = m.watch && !isDemo(m) ? `HICORE is watching ${WATCH[m.watch]}. It had short warning signs and came back to normal each time.` : m.note || (m.learning ? '' : 'Every reading is within this machine’s normal range.'); }
    else {
      big = (fx ? fx.sent : 'This machine needs a look.').replace(/\.$/, '');
      const eps = epsOf(m), d0 = eps && !live && eps.filter(e => e.d > -14 && e.d <= 0).reduce((a, e) => Math.min(a, e.d), 1);
      sub = live && eps && eps.length ? roughSince(m, eps) : d0 != null && d0 < 0 ? `First warning sign ${-Math.round(d0)} ${d0 > -1.5 ? 'day' : 'days'} ago.` : live && m.note ? m.note : '';
    }
    if (m.node) { const w = HC.node.words(m); big = w.big || big; sub = w.sub; }
    const tabs = m.node ? NTABS : MTABS; mtab = { wait: 'svc', info: 'parts' }[mtab] || mtab; if (!tabs.some(x => x[0] === mtab)) mtab = mtab === 'read' ? 'live' : mtab === 'live' ? 'read' : tabs[0][0];
    const also = (m.st === 'act' || m.st === 'plan') && (m.also || []).length ? `<ul class="rfl">${m.also.map(x => `<li><i class="${x.h != null && x.h < 40 ? 'act' : 'plan'}"></i><b>Also: ${esc(HC.F[x.f].short.toLowerCase())}</b><span>${x.h != null ? `health ${x.h}, ` : ''}same visit</span></li>`).join('')}</ul>` : '';
    const need = m.st === 'act' || m.st === 'plan', e = cs ? r100(cs.e(Rt)) : 0, b = cs ? r100(cs.b(Rt)) : 0;
    const v = m.svc, long = v ? (v.kind === 'now' ? 'No time left' : `${dayW(m).join('–')}<small> days</small>`) : m.st === 'ok' ? 'No repair due' : 'Unknown';
    const a3 = `<dl class="a3">
      <div class="ah"><dt>Health of 100</dt><dd>${ring(m.h, m.st === 'nd' ? 'nd' : m.st, 74)}</dd></div>
      <div><dt>Time left to fix it</dt><dd>${long}</dd><p>${v ? esc(v.kind === 'now' ? 'inspect it now' : win(m)) : m.st === 'ok' ? 'keep to the routine service' : need ? 'inspect it at the next stop' : 'until its readings return'}</p></div>
      <div><dt>Cost to fix</dt>${cs && need ? `<dd>${inr(e)}<small> now</small></dd><p>${inr(b)} if it breaks</p>` : m.st === 'ok' ? `<dd>₹0</dd><p>nothing to repair</p>` : `<dd>Unknown</dd><p>${need ? 'no price for this problem yet' : 'until its readings return'}</p>`}</div></dl>`;
    const dq = m.sensor ? `<p class="dq">${IC.sc}<span><b>${esc(m.sensor)} sensor needs checking.</b> ${esc(m.sensorWhy)}</span></p>` : '';
    const mech = (U() || {}).role === 'mechanic', R0 = readingsOf(m), cd = m.node ? HC.node.comps(m) : compData(m), parts = {};
    cd.forEach(x => { parts[x.c.key] = { h: x.h, st: x.st, word: x.word || (x.st === 'ok' && m.watch && x.c.parts.includes(HC.PART_OF[m.watch]) ? 'Watching' : RISKW[x.st]) }; });
    $('mh').html = `<div class="mxh"><a class="back" href="#${mech ? 'jobs' : backTo}" aria-label="Back">&larr;</a><div><h1><span>${esc(nm(m.id))}</span> ${srcTag(m)}</h1><p class="mut sm">${esc(m.type)} · ${esc(st.name)}${(U() || {}).role === 'admin' ? ' · ' + esc(custOf(m).name) : ''}</p></div>${mech ? '' : stepper(m)}${chip(m.st)}</div>
      <div class="mxt"><section class="ans ${m.st}"><div class="anh"><div><p class="big">${esc(big)}</p>${sub ? `<p class="asub">${esc(sub)}</p>` : ''}${also}</div><div class="acts">${actBtns(m, true)}</div></div>${a3}${dq}</section>
      <section class="lpb" aria-label="Where the problem is">${HC.loop.fleet({ parts, sel: mtab === 'parts' ? mpart : '', flow: m.st !== 'nd', mid: m.node ? HC.node.mid(m) : loopMid(m, R0) })}</section></div>`;
    tabBar($('mt'), tabs, mtab, 'mt'); showPanel($('mp'), mtab);
    $('mp').classList.toggle('multi', !!PANES[mtab]);
    if (PANES[mtab]) $('mp').querySelectorAll(':scope>section').forEach(x => { x.hidden = !PANES[mtab].includes(x.dataset.t) || x.dataset.t === 'wait' && !need; });
    if (m.node && ['pred', 'past', 'live', 'parts'].includes(mtab)) {
      if (mtab === 'pred') HC.node.predict(m, ring);
      else if (mtab === 'past') HC.node.history(m, chip);
      else if (mtab === 'live') nodeLive(m);
      else { $('mcomp').className = 'cg'; keepOpen($('mcomp'), () => { $('mcomp').innerHTML = HC.node.parts(m, ring, chip); }); }
    }
    else if (mtab === 'signs') { epView(m); healthView(m); }
    else if (mtab === 'parts') { $('mcomp').className = 'cg' + (cd.filter(x => x.isF).length > 1 ? ' fm' : cd.some(x => x.isF) ? ' f' + cd.findIndex(x => x.isF) : ''); keepOpen($('mcomp'), () => { $('mcomp').innerHTML = cd.map(x => compCard(m, x)).join(''); }); }
    if (mtab === 'svc' && need) $('mprice').innerHTML = priceWindow(m) || `<div class="box"><p class="empty">HICORE compares fixing now with waiting once it knows how much time is left. <a href="#costs">See today’s prices</a></p></div>`;
    if (mtab === 'svc') { todoView(m); svcView(m); }
    else if (mtab === 'read') techView(m);
    if (mtab === 'parts') infoView(m);
  }
  /* A redraw leaves the "More numbers" the reader opened open. */
  function keepOpen(box, draw) {
    const key = d => ((d.closest('[id^=pt-]') || {}).id || '') + '|' + d.firstElementChild.textContent, was = [...box.querySelectorAll('details[open]')].map(key);
    draw(); box.querySelectorAll('details').forEach(d => { if (was.includes(key(d))) d.open = true; });
  }
  function nodeLive(m) { HC.node.live(m, $('mp').clientWidth || innerWidth - 32, fitMq.matches ? $('mp').clientHeight : 0); }
  const nodeTurn = what => HC.node.turn(cur, what, () => { if (cur && cur.node && mtab === 'live' && document.querySelector('.view.on[data-v=machine]')) nodeLive(byKey(cur.key) || cur); });
  document.addEventListener('change', e => { if (e.target.id === 'nb-at') { e.target.blur(); nodeTurn('at'); } });
  function mGo(t) { mtab = t; if (cur) machineView(byKey(cur.key) || cur); }
  /* Health trend: 30 days for sample machines; whatever daily history the cloud has sent for cloud machines. */
  function healthView(m) {
    if (m.hi) {
      const n = m.hi.length;
      $('cht').textContent = `Health, last ${Math.min(30, n)} days`;
      $('chs').textContent = m.pr ? 'Dashed line: what HICORE expects next.' : m.st === 'nd' && m.last != null ? `Data stops on ${since(m.last)}.` : m.st === 'act' ? 'It has reached the breakdown zone.' : m.st === 'plan' ? 'Below its usual level.' : 'Steady.';
      $('cb').hidden = false; $('mrisk').innerHTML = '';
      draw();
    } else {
      $('cb').hidden = true; $('chs').textContent = '';
      $('mrisk').innerHTML = `<p class="dq">${IC.nd}<span>${m.linkOff ? 'This machine is not connected to the HICORE cloud yet, so there is no health history.' : 'The health history starts once the cloud has two days of readings for this machine.'}</span></p>`;
    }
  }
  function todoView(m) {
    const fx = m.f && HC.F[m.f];
    let todo;
    if (m.st === 'nd') todo = m.linkOff ? ['Nothing to do yet: this machine is not connected to the HICORE cloud.', 'Once it is, this page fills in by itself within a few minutes.'] : ['Check the machine is running and at its site.', 'If it is running, look at the light on the HICORE unit: slow amber blinking means no signal.', 'Readings are kept on the unit for up to 30 days and upload when it reconnects.'];
    else if (m.st === 'ok') todo = m.sensor ? [`Check the ${m.sensor.toLowerCase()} sensor and its cable at the next stop.`, 'Nothing else extra. Keep to the routine service schedule.'] : ['Nothing extra. Keep to the routine service schedule.'];
    else todo = fx ? fx.todo : ['Ask a mechanic to inspect the pump and filter.'];
    const why = compWhy(m);
    $('mdo').innerHTML = `${why ? `<h2>What is happening</h2><p class="cwhy">${esc(why)}</p>` : ''}<h2>What to do</h2><ol class="do">${todo.map(t => `<li>${esc(t)}</li>`).join('')}</ol><p class="mut sm nb">HICORE supports your inspection schedule; it doesn’t replace it.</p>`;
  }
  function infoView(m) {
    const st = site(m), live = m.src === 'live', f = (l, v, more) => (v ? `<div><dt>${l}</dt><dd>${v}</dd>${more ? `<p>${more}</p>` : ''}</div>` : '');
    $('mcx').innerHTML = `<div class="box"><h2>Machine and site</h2><dl class="fx">` + f('Type', esc(m.type)) + f('Engine hours', m.hrs ? m.hrs.toLocaleString('en-IN') : '—') + (live ? '' : f('Work today', esc(m.today))) +
      f('HICORE unit', esc(m.unit), m.linkOff ? 'not connected yet' : `signal ${esc(String(m.sig).toLowerCase())}`) + f('Last data', m.last == null ? '—' : ago(m.last), m.q && m.last <= 15 ? `uploading ${m.q.toLocaleString('en-IN')} stored readings` : '') +
      (live ? f('Last assessment', m.assessedAt ? `${fd(new Date(m.assessedAt))}, ${ft(new Date(m.assessedAt))}` : '—') : '') +
      f('Weather now', esc(wxNow(st))) + f('Typical use', `${st.hpd} hours a day`) + `</dl></div>` + logBox(m);
  }
  /* What the site manager wrote, newest first. */
  function logBox(m) {
    const ds = Array.from({ length: 7 }, (_, i) => [-i, dayLog(m, -i)]), any = ds.some(x => x[1]), wr = S.logs[logKey(m, 0)];
    return `<div class="box slg"><h2>Site log, last 7 days</h2>${any ? `<ul>${ds.map(([d, l]) => `<li${l && l.said ? ' class="said"' : ''}><b>${d === 0 ? 'Today' : d === -1 ? 'Yesterday' : fd(addD(d))}</b><span>${esc(dayWords(l))}${l && l.told ? l.told.filter(r => r.note).map(r => ` “${esc(r.note)}”`).join('') : ''}</span></li>`).join('')}</ul><p class="mut sm">${wr ? `Today’s by ${esc(wr.by)}, ${ft(new Date(wr.t))}. ` : ''}${ds.some(x => x[1] && x[1].sample) ? 'Earlier days are sample data.' : 'Written by the site manager.'}</p>` : `<p class="mut">Nothing written for this machine yet. The site manager fills it in on their own page.</p>`}</div>`;
  }

  /* ---------- readings: { key: [now, normal] } for sample machines (worked out) and cloud machines (sent) ---------- */
  function readingsOf(m) {
    if (m.src !== 'live') return HC.sampleReadings(m);
    const r = {};
    for (const [k, , , , f] of HC.CH) { const a = (m.readings || {})[f], b = (m.normal || {})[f]; if (typeof a === 'number' || typeof b === 'number') r[k] = [a, b]; }
    return r;
  }
  const CHK = Object.fromEntries(HC.CH.map(c => [c[0], c]));
  const offNorm = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(b) > 1e-9 && Math.abs(a / b - 1) > 0.15;
  const readingCell = (m, k, v) => { const [, l, u, dp] = CHK[k]; return m.sensor && l.startsWith(m.sensor) ? `<span class="mut">${esc(m.sensorVal)}</span>` : typeof v === 'number' ? `<b>${num(v, dp)}</b> ${u}` : '—'; };

  /* ---------- components: pump, filter, oil ---------- */
  const compWhy = m => (m.st === 'act' || m.st === 'plan') ? [...probs(m).map(f => HC.F[f].what), isDemo(m) ? '' : m.why, m.src === 'live' && m.note].filter(Boolean).join(' ') : '';
  function compData(m) {
    return HC.COMP.map(c => {
      const scs = c.parts.map(p => m.sc ? m.sc[p] : null).filter(v => typeof v === 'number');
      const score = scs.length ? Math.max(...scs) : null, h = score == null ? null : Math.round(100 * (1 - score));
      const need = m.st === 'act' || m.st === 'plan', main = !!m.f && need && c.parts.includes(HC.PART_OF[m.f]), isF = main || (need && (m.also || []).some(x => c.parts.includes(HC.PART_OF[x.f])));
      const st = m.st === 'nd' ? 'nd' : main ? m.st : h == null ? 'nd' : h < 40 ? 'act' : h < 70 ? 'plan' : 'ok';
      let risk = null;
      if (m.src === 'live') risk = (m.risk || {})[c.key] || null;
      else if (score != null && m.st !== 'nd') {
        const w = main && m.svc ? (m.svc.kind === 'now' ? { now: 1 } : m.svc.kind === 'days' ? { lo: m.svc.lo * hpd(m), hi: m.svc.hi * hpd(m) } : { lo: m.svc.lo, hi: m.svc.hi }) : null;
        risk = HC.sampleRisk(score, w);
      }
      return { c, score, h, st, isF, risk };
    });
  }
  const more = h => (h ? `<details class="xtra"><summary>More numbers</summary>${h}</details>` : '');
  function compCard(m, x) {
    const { c, h, st, isF, risk } = x, R0 = readingsOf(m);
    const rk = risk ? `<div><h4>Chance it needs service within</h4><div class="rk">${HC.HORIZONS.map((t, i) => { const v = risk[i], col = v >= 0.5 ? 'act' : v >= 0.2 ? 'plan' : 'ok'; return `<span>${t} hours</span><span class="rb"><i style="width:${Math.max(v > 0.005 ? 2 : 0, v * 100).toFixed(1)}%;background:var(--${col})"></i></span><span class="rp">${pct(v)}</span>`; }).join('')}</div></div>`
      : st === 'nd' ? '<p class="mut sm">No recent readings for this part.</p>' : '<p class="mut sm">The cloud hasn’t sent a risk estimate for this part yet.</p>';
    const ev = isF ? evOf(m).filter(([l], i, a) => a.findIndex(e => e[0] === l) === i && (!(m.also || []).length || c.ch.some(k => CHK[k] && CHK[k][1].replace(/ \(.*\)/, '').slice(0, 9) === l.replace(/ \(.*\)/, '').slice(0, 9)))) : [];
    const seen = ev.length ? `<div><h4>What HICORE sees</h4><div class="rows">${ev.slice(0, (m.also || []).length ? 2 : 3).map(([l, r]) => { const off = Math.abs(r - 1) >= 0.06; return `<div class="rw"><span>${esc(l.replace(/ \(.*\)/, ''))}</span><span class="v">${rel(r)}</span><span class="bar" aria-hidden="true"><i style="width:${Math.min(r / 3, 1) * 100}%;background:${off ? `var(--${st})` : 'var(--mut)'}"></i><u style="left:33.3%"></u></span></div>`; }).join('')}</div></div>` : '';
    const kr = !isF && st !== 'nd' ? c.ch.filter(k => R0[k] && typeof R0[k][0] === 'number').slice(0, 2).map(k => { const [a, b] = R0[k], [, l, u, dp] = CHK[k]; return `<p class="krl${offNorm(a, b) ? ' off' : ''}"><span>${esc(l.replace(/ \(.*\)/, ''))}</span><b>${readingCell(m, k, a)}</b></p>`; }).join('') : '';
    return `<article class="cc ${st}${isF ? ' wide' : ''}${mpart === c.key ? ' sel' : ''}" id="pt-${c.key}"><div class="cch">${ring(h, st, 48)}<div><h3>${esc(c.name)}</h3><span class="rsk ${st}">${RISKW[st]}</span></div>${chip(st)}</div>
      ${isF ? `<div class="ccb2${seen ? ' s2' : ''}">${seen}${rk}</div>` : st === 'nd' ? rk : `${kr}${more(rk)}`}</article>`;
  }

  /* Readings: every value against this machine's normal; tap one for its last 30 days, or save them all as a file. */
  const TILE = { case: 'Case drain flow', pin: 'Pump inlet', pout: 'Pump outlet', fin: 'Filter inlet', fout: 'Filter outlet', dp: 'Filter drop', rise: 'Pump rise' };
  const shortL = l => l.replace(/ \(RMS.*\)/, '').replace(/ \(inlet − outlet\)| \(outlet − inlet\)| \(from the vibration spectrum\)/, '');
  function readDays() { return Array.from({ length: HC.readings.DAYS }, (_, i) => addD(i - HC.readings.DAYS + 1)); }
  function techView(m) {
    if (m.linkOff) { $('mtd').innerHTML = `<div class="box"><p class="mut">No readings yet: this machine is not connected to the HICORE cloud.</p></div>`; return; }
    const R0 = readingsOf(m), ch = HC.CH.filter(c => R0[c[0]]), hist = HC.readings.history(m, R0, ymd(nowD()));
    if (!ch.length) { $('mtd').innerHTML = '<div class="box"><p class="mut">No readings yet.</p></div>'; return; }
    const days = readDays(), pw = $('mp').clientWidth || innerWidth - 32, bad = l => m.sensor && l.startsWith(m.sensor), src = m.src === 'live' ? 'Each day’s average while digging' : 'One value a day';
    const draw1 = (k, W, H, mini) => { const c = CHK[k]; return hist && hist[k] ? HC.readings.chart({ vals: hist[k], normal: R0[k][1], W, H, unit: c[2], dp: c[3], st: offNorm(...R0[k]) ? (m.st === 'act' ? 'act' : 'plan') : 'ok', dates: days.map((d, i) => (mini && i && i < days.length - 1 ? '' : fd(d).replace(mini ? /^\w+ / : /^$/, ''))), label: `${c[1]}, last 30 days` }) : '<p class="mut sm">Its history starts after two days of readings.</p>'; };
    const val1 = ([k, l, u, dp]) => { const [a, b] = R0[k], o = offNorm(a, b); return `<b>${bad(l) || typeof a !== 'number' ? '—' : num(a, dp)}<small>${esc(u)}</small></b><em>${bad(l) ? 'sensor fault' : typeof b === 'number' ? `${o ? (a > b ? 'Higher than normal' : 'Lower than normal') : 'Normal'} (${num(b, dp)})` : ''}</em>`; };
    const save = hist ? '<button class="btn" type="button" id="rdcsv">Save for Excel</button>' : '';
    if (mread && R0[mread]) {
      const c = CHK[mread];
      $('mtd').innerHTML = `<div class="box sbig"><div class="sbh"><button class="btn" type="button" data-rd="">&larr; All sensors</button><h2>${esc(shortL(c[1]))}</h2><p class="sbv">${val1(c)}</p>${save}</div><div class="epc">${draw1(mread, Math.max(280, pw - 40), room($('mp'), 118, 170, 460, 260))}</div><p class="mut sm">${src}, in ${esc(c[2])}, last 30 days. Green dashes: this machine’s normal.</p></div>`;
      return;
    }
    /* Which reading left its normal first: the first day it was more than 15 % away and stayed there. */
    const moved = hist ? ch.filter(([k, l]) => !bad(l) && hist[k] && offNorm(...R0[k])).map(([k, l]) => { const v = hist[k]; let i = v.length - 1; while (i > 0 && v[i - 1] != null && offNorm(v[i - 1], R0[k][1])) i--; return { l: TILE[k] || shortL(l), i }; }).sort((a, b) => a.i - b.i) : [];
    const cols = pw >= 1180 ? 5 : pw >= 900 ? 4 : pw >= 620 ? 3 : pw >= 340 ? 2 : 1, cw = Math.floor((pw - 16 - (cols - 1) * 10) / cols) - 24;
    $('mtd').innerHTML = `<div class="sall"><div class="sbh"><h2>All sensors</h2><p class="mut sm">${src}, last 30 days. Tap one to make it bigger.</p>${save}</div>
      ${moved.length ? `<p class="mvd">${IC[m.st] || IC.plan}<span><b>${esc(moved[0].l)} moved first, ${fd(days[moved[0].i])}.</b>${moved.length > 1 ? ` Then ${moved.slice(1, 5).map(x => `${esc(x.l.toLowerCase())} (${dayMon(days[x.i])})`).join(', ')}.` : ''}</span></p>` : ''}
      <div class="sgrid" style="--n:${cols}">${ch.slice().sort((a, b) => offNorm(...R0[b[0]]) - offNorm(...R0[a[0]])).map(c => `<button type="button" class="scd${offNorm(...R0[c[0]]) ? ' plan' : ''}" data-rd="${c[0]}"><span>${esc(TILE[c[0]] || shortL(c[1]))}</span>${val1(c)}${draw1(c[0], Math.max(120, cw), 96, true)}</button>`).join('')}</div></div>`;
  }
  function saveReadings() {
    const m = cur; if (!m) return;
    const hist = HC.readings.history(m, readingsOf(m), ymd(nowD())); if (!hist) return;
    const url = URL.createObjectURL(new Blob([HC.readings.csv({ ch: HC.CH, hist, days: readDays().map(ymd) })], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = `HICORE ${m.id} readings ${ymd(nowD())}.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast(`${m.id}: 30 days of readings saved`);
  }

  /* ---------- unusual episodes (js/episodes.js) ---------- */
  /* The demo machine's episodes come from the replay, sample machines have a history that fits their condition, and
     cloud machines bring the spells the cloud counted (cloud/lambdas/ml/spells.py). */
  const isDemo = m => DM.on && m.id === DM.id && DM.state;
  function epsOf(m) {
    if (isDemo(m)) return DM.state.eps;
    if (m.src === 'sample' && m.st !== 'nd') return EP.history(m, hpd(m));
    if (m.spells) return m.spells.list.map(([i, h0, min, low, sig]) => ({ d: i - m.spells.days.length + 1, h0, min, peak: low < 40 ? 2.3 : low < 70 ? 1.6 : 1.3, sig: [sig] }));
    return null;
  }
  /* How often they came back: the replay's or the sample history's own count, or the cloud's. */
  const epSum = (m, eps) => isDemo(m) ? DM.state.a : m.spells ? { cond: m.st, last3: m.spells.last3, prev3: m.spells.prev3, merged: m.spells.share >= EP.MERGE, seen: eps } : EP.assess(eps, hpd(m), 1);
  const dayMon = d => fd(d).replace(/^\w+ /, '');
  /* A cloud machine's headline fact: since when it has had warning signs on every working day. */
  function roughSince(m, eps) {
    const has = new Set(eps.map(e => e.d)), on = m.spells.days; let k = 0;
    while (k < on.length && has.has(-k)) k++;
    return k >= 14 ? 'Warning signs on every working day for two weeks.' : k >= 2 ? `Warning signs on every working day since ${dayMon(pd(on[on.length - k]))}.` : EP.plain(epSum(m, eps), eps);
  }
  let epM = null;
  function epView(m) {
    const eps = epsOf(m), box = $('mep-c');
    epM = m;
    if (!eps) { $('mep-s').textContent = ''; $('mep-k').hidden = true; box.innerHTML = `<p class="mut">${m.st === 'nd' ? 'No readings to look at right now.' : 'Warning signs show here once the cloud sends them for this machine.'}</p>`; return; }
    const a = epSum(m, eps), n14 = eps.filter(e => e.d > -14).length, on = m.spells && m.spells.days, demo = isDemo(m);
    const date = d => { const s = on ? on[on.length - 1 + d] : null; return on ? (!s ? '' : s === ymd(nowD()) ? 'Today' : dayMon(pd(s))) : d === 0 ? 'Today' : dayMon(addD(d)); };
    const said = Array.from({ length: 14 }, (_, i) => -i).find(d => { const l = on && !on[on.length - 1 + d] ? null : dayLog(m, on ? dayIdx(pd(on[on.length - 1 + d])) : d); return l && l.said; });
    $('mep-s').textContent = !n14 ? 'None in two weeks. That is a good sign.'
      : m.watch && !demo ? `${n14} in two weeks, ${a.last3} of them in the last 3 days. If they come more often, HICORE plans a service.` : m.st === 'ok' && !demo ? `${n14 === 1 ? 'One' : n14} in two weeks, and ${n14 === 1 ? 'it' : 'they'} did not keep coming back. That is normal.` : EP.plain(a, eps, demo ? DM.state : null);
    $('mep-k').textContent = `Each dot is one time a part ran worse than normal. Bigger lasted longer, red was strong.${said == null || !n14 ? '' : ` The operator also noticed something ${said === 0 ? 'today' : 'on ' + date(said)}.`}`; $('mep-k').hidden = !n14;
    const W = Math.max(280, box.clientWidth || 560);
    box.innerHTML = !n14 ? '' : EP.dots({ eps, W, H: room($('mp'), [...box.parentElement.children].reduce((a, e) => a + (e === box ? 0 : e.offsetHeight + 4), 50), 110, 480, W < 420 ? 170 : 200), date, label: `${m.id}: ${n14} warning signs in the last 14 working days` });
  }
  let epW = 0;
  if (window.ResizeObserver) new ResizeObserver(en => { const w = Math.round(en[0].contentRect.width); if (w !== epW) { epW = w; if (epM && mtab === 'signs' && document.querySelector('.view.on[data-v=machine]')) epView(byKey(epM.key) || epM); } }).observe($('mep-c'));

  /* Health chart: daily history, where it is heading, the service window, and a hover read-out. */
  function draw() {
    const m = cur, box = $('cb'), svg = $('hc');
    if (!m || !m.hi || !box.clientWidth) return;
    const W = box.clientWidth, H = room($('mp'), 96, 112, 480, 200), L = 30, Rp = 12, T = 6, B = 24, pw = W - L - Rp, ph = H - T - B;
    const n = m.hi.length, p = m.pr, x0 = -(n - 1), x1 = p ? Math.min(30, Math.max(6, Math.ceil(p.dS) + 2)) : 3;
    const X = d => L + (d - x0) / (x1 - x0) * pw, Y = v => T + (1 - v / 100) * ph;
    let s = `<rect x="${L}" y="${Y(100)}" width="${pw}" height="${Y(70) - Y(100)}" fill="var(--okb)"/><rect x="${L}" y="${Y(70)}" width="${pw}" height="${Y(40) - Y(70)}" fill="var(--planb)"/><rect x="${L}" y="${Y(40)}" width="${pw}" height="${Y(0) - Y(40)}" fill="var(--actb)"/>`;
    s += `<text class="bl" x="${L + 8}" y="${Y(70) - 7}" fill="var(--okt)">Healthy</text><text class="bl" x="${L + 8}" y="${Y(40) - 7}" fill="var(--plant)">Plan service</text><text class="bl" x="${L + 8}" y="${Y(0) - 7}" fill="var(--actt)">Act now</text>`;
    [0, 40, 70, 100].forEach(v => { s += `<text class="ax" x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`; });
    const step = W < 520 ? 14 : 7;
    for (let d = -(Math.floor((n - 2) / step) * step); d <= x1; d += step) { const lab = d === 0 ? 'Today' : fd(addD(d)).slice(4); s += `<line x1="${X(d)}" x2="${X(d)}" y1="${T + ph}" y2="${T + ph + 4}" stroke="var(--mut)"/><text class="ax" x="${X(d)}" y="${T + ph + 18}" text-anchor="middle"${d === 0 ? ' font-weight="700"' : ''}>${lab}</text>`; }
    s += `<line x1="${X(0)}" x2="${X(0)}" y1="${T}" y2="${T + ph}" stroke="var(--ink)" stroke-dasharray="3 4" opacity=".45"/>`;
    S.jobs.filter(j => j.m === m.id && j.s === 'done' && j.done).forEach(j => { const d = dayIdx(pd(j.done)); if (d >= x0 && d <= 0) s += `<line x1="${X(d)}" x2="${X(d)}" y1="${T + 18}" y2="${T + ph}" stroke="var(--ok)" stroke-width="2"/><text class="bl" x="${X(d) + 5}" y="${T + 28}" fill="var(--ok)">${esc(j.id)} done</text>`; });
    if (p) {
      s += `<g class="pj"><path d="M${X(0)} ${Y(p.v)}L${X(p.dF)} ${Y(p.tg)}L${X(p.dS)} ${Y(p.tg)}Z" fill="var(--ink)" opacity=".13"/><path d="M${X(0)} ${Y(p.v)}L${X(p.dM)} ${Y(p.tg)}" stroke="var(--ink)" stroke-width="2" stroke-dasharray="6 5" fill="none"/></g>`;
    }
    s += `<polyline class="hl" pathLength="1" points="${m.hi.map((v, i) => `${X(i - (n - 1)).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round"/><circle class="pj" cx="${X(0)}" cy="${Y(m.h)}" r="4.5" fill="var(--ink)"/>`;
    s += `<g id="hx" visibility="hidden"><line id="hxl" y1="${T}" y2="${T + ph}" stroke="var(--mut)"/><circle id="hxc" r="5" fill="var(--bg)" stroke="var(--ink)" stroke-width="2"/></g><rect id="hr" x="${L}" y="${T}" width="${pw}" height="${ph}" fill="transparent"/>`;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.style.height = H + 'px'; svg.innerHTML = s;
    svg.setAttribute('aria-label', `Health of ${m.id} over ${n} days: from ${m.hi[0]} to ${m.h}.` + (p && m.lo != null ? ` Projected to reach ${p.tg} in ${m.lo} to ${m.hiD} days.` : ''));
    const hr = $('hr'), tip = $('tip');
    const mv = e => {
      const b = svg.getBoundingClientRect(), px = e.clientX - b.left;
      let d = Math.round(x0 + (px - L) / pw * (x1 - x0)); d = Math.max(x0, Math.min(0, d)); const v = m.hi[d + n - 1];
      $('hx').setAttribute('visibility', 'visible'); $('hxl').setAttribute('x1', X(d)); $('hxl').setAttribute('x2', X(d)); $('hxc').setAttribute('cx', X(d)); $('hxc').setAttribute('cy', Y(v));
      tip.hidden = false; tip.textContent = `${d === 0 ? 'Today' : fd(addD(d))} · health ${v}`; tip.style.left = Math.max(70, Math.min(W - 70, X(d))) + 'px'; tip.style.top = Math.max(0, Y(v) - 38) + 'px';
    };
    hr.addEventListener('pointermove', mv); hr.addEventListener('pointerdown', mv);
    hr.addEventListener('pointerleave', () => { $('hx').setAttribute('visibility', 'hidden'); tip.hidden = true; });
  }
  if (window.ResizeObserver) { const chartWatch = new ResizeObserver(() => draw()); chartWatch.observe($('cb')); }

  /* ================= ALERTS ================= */
  let af = 'open';
  const SL = { new: 'New', seen: 'Seen', job: 'Job booked', closed: 'Closed' };
  function alertsView() {
    const all = alerts(), o = all.filter(a => a.s !== 'closed').length;
    $('af').innerHTML = [['open', `Open (${o})`], ['closed', `Closed (${all.length - o})`], ['all', 'All']].map(([k, t]) => `<button type="button" data-af="${k}" aria-pressed="${af === k}">${t}</button>`).join('');
    const list = all.filter(a => af === 'all' || (af === 'open' ? a.s !== 'closed' : a.s === 'closed'));
    $('al').html = list.map(a => {
      const m = byId(a.m), j = a.job && S.jobs.find(x => x.id === a.job), key = m ? m.key : a.m.toLowerCase(), drv = a.st === 'dr';
      let b = '';
      if (a.s === 'new') b += `<button class="btn" type="button" data-ack="${esc(a.id)}">Mark as seen</button>`;
      if (a.s !== 'closed' && !a.job && (a.f || drv) && m && !jobOf(m)) b += `<button class="btn pri" type="button" data-bk="${esc(key)}">Book a mechanic</button>`;
      if (a.st === 'nd' && a.s !== 'closed') b += `<a class="btn" href="#units">Check the unit</a>`;
      if (a.st === 'sc' && a.s !== 'closed') b += `<a class="btn" href="#m-${esc(key)}" data-tab="read">See the sensor</a>`;
      const sub = j ? `${esc(j.id)}: ${j.s === 'done' ? 'done ' + fd(pd(j.done)) + ' by ' + esc(j.who) : j.s === 'sched' ? 'booked with ' + esc(j.who.split(' ')[0]) + ', ' + fd(pd(j.due)) : 'waiting to be booked'}` : esc(SL[a.s] || a.s);
      return `<div class="al ${a.st}${a.s === 'new' ? ' new' : ''}"><span class="ali" title="${esc(SN[a.st] || '')}">${IC[a.st] || IC.nd}</span><div class="alm"><a href="#m-${esc(key)}"><b>${nmT(a.m)}</b></a><span>${m ? esc(site(m).short) + ((U() || {}).role === 'admin' ? ' · ' + esc(custOf(m).name) : '') : ''}</span></div><div><p class="msg">${esc(a.msg)}</p><p class="sm mut">${sub}</p></div><time datetime="${a.t.toISOString()}">${dayIdx(a.t) === 0 ? 'Today' : dayIdx(a.t) === -1 ? 'Yesterday' : fd(a.t)}<br>${ft(a.t)}</time><div class="acts">${b}</div></div>`;
    }).join('') || `<p class="empty">${af === 'open' ? 'Nothing open. New alerts show here as soon as HICORE sees something.' : 'No alerts here.'}</p>`;
  }

  /* ================= SERVICE: booking a mechanic and recording a job done ================= */
  /* A mechanic's day, d days from today: 'booked' (a HICORE job, j), 'busy' (other work), 'off' or 'free'. */
  const dayNo = d => Math.round(day0(d).getTime() / 864e5);
  function dayState(mech, d) {
    const date = addD(d), y = ymd(date);
    const j = S.jobs.find(x => x.mech === mech.id && x.s === 'sched' && x.due === y);
    return j ? { st: 'booked', j, date } : { st: S.slots.has(mech.id + '#' + y) ? 'busy' : HC.mechBase(mech, dayNo(date), date.getDay()), date };
  }
  /* Bookable days: tomorrow to 30 days ahead. */
  const DAYS = () => Array.from({ length: HC.CAL_DAYS }, (_, i) => i + 1);
  const freeDays = mech => DAYS().filter(d => dayState(mech, d).st === 'free');
  const mechsFor = m => HC.MECHS.filter(x => x.covers.includes(m.s));
  const nextId = () => 'JB-' + (S.jobs.reduce((x, j) => Math.max(x, Number(String(j.id).slice(3)) || 0), 104) + 1);
  const closeAlerts = (m, s, job) => alerts().forEach(a => { if (a.m === m.id && a.s !== 'closed' && (a.f || s === 'closed')) S.alertState[a.id] = Object.assign({}, S.alertState[a.id], { s, job }); });

  /* Claim a mechanic's day for a job. In the browser this can't race, but in the cloud two customers could book
     the same mechanic at the same instant. There the booking Lambda does the same check-and-write as ONE DynamoDB
     conditional write (PutItem on hicore_slots with ConditionExpression "attribute_not_exists(slot_id)"), so the
     second write fails instead of double-booking. Here: check the day is still free, then write. */
  function claim(mech, y, job) {
    const d = dayIdx(pd(y));
    if (d < 1 || d > HC.CAL_DAYS || dayState(mech, d).st !== 'free') return false;
    Object.assign(job, { s: 'sched', due: y, mech: mech.id, who: mech.name, cert: true, conf: false, booked: API.now() });
    return true;
  }

  let bk = { key: '', mech: '', date: '' };   /* the booking panel open on a machine page */
  let jdOpen = '';                            /* the job done form open: a job ID, or 'out:<machine key>' for an outside mechanic */
  const FAULTS = () => [['', 'Not sure yet'], ...Object.keys(HC.F).map(k => [k, HC.F[k].short]), ['none', 'No fault found']];
  const problemNote = m => { const a = alerts().find(x => x.m === m.id && x.s !== 'closed' && x.f); return a ? a.msg + '.' : m.f ? HC.F[m.f].job + '.' : ''; };
  const repText = r => r ? [r.found && 'Found: ' + r.found, r.did && 'Done: ' + r.did, r.parts && 'Parts: ' + r.parts].filter(Boolean).join(' · ') : '';
  const whoP = j => esc(j.who) + (j.cert ? '' : ' (outside mechanic)');
  const whoLine = j => `${esc(j.who)} ${j.cert ? '<span class="pill ok">HICORE-certified</span>' : '<span class="pill">Outside mechanic</span>'}`;

  function bookPanel(m) {
    const ms = mechsFor(m);
    const rows = ms.map(x => {
      const fr = freeDays(x);
      return `<div class="mk"><p class="mkh"><b>${esc(x.name)}</b> <span class="sm mut">based in ${esc(HC.SITE[x.base].short)} · ${fr.length} free ${fr.length === 1 ? 'day' : 'days'} in the next ${HC.CAL_DAYS}</span></p>
        <div class="dcs" role="group" aria-label="Free days for ${esc(x.name)}">${fr.map(d => { const dt = addD(d), y = ymd(dt), on = bk.mech === x.id && bk.date === y;
          return `<button type="button" class="dc" data-pick="${x.id}|${y}" aria-pressed="${on}"><span>${WD[dt.getDay()]}</span><b>${dt.getDate()}</b><span>${MO[dt.getMonth()]}</span></button>`; }).join('') || '<p class="mut sm">No free days in the next 30.</p>'}</div></div>`;
    }).join('');
    const pick = bk.mech && HC.MECH[bk.mech];
    return `<div class="bk"><h3>Book a HICORE-certified mechanic</h3>
      <p class="mut sm">${ms.length ? `Mechanics who cover ${esc(site(m).short)}, with the days they are free. Days off and days already booked aren’t shown.${lastDay(m) != null ? ` <b>Best before ${fd(addD(lastDay(m)))}.</b>` : ''}` : `No certified mechanic covers ${esc(site(m).short)} yet. You can record a job done by an outside mechanic instead.`}</p>${rows}
      ${pick ? `<form class="fm" data-bkf="${esc(m.key)}"><label for="bk-note">What’s the problem?<textarea id="bk-note" rows="3">${esc(problemNote(m))}</textarea></label>
        <div class="acts"><button class="btn pri" type="submit">Book ${esc(pick.name)} for ${fd(pd(bk.date))}</button><button class="btn" type="button" data-bkx="1">Cancel</button></div></form>`
        : `<div class="acts"><button class="btn" type="button" data-bkx="1">Close</button></div>`}</div>`;
  }
  /* One form for both: a certified mechanic's own record (job = their booking), or an outside mechanic's, filled by the customer. */
  function doneForm(m, job) {
    const outside = !job, today = ymd(nowD());
    const lab = (id, t, el) => `<label for="${id}">${t}${el}</label>`;
    return `<form class="fm jd" data-jdf="${outside ? 'out:' + esc(m.key) : esc(job.id)}"><h3>${outside ? 'Record a job done by an outside mechanic' : `Job done: ${esc(job.id)}`}</h3>
      ${outside ? `<label class="check" for="jd-out"><input type="checkbox" id="jd-out" checked> The mechanic isn’t HICORE-certified</label><p class="mut sm">A HICORE-certified mechanic records the job from their own login, so book them above instead.</p>` + lab('jd-name', 'Mechanic’s name', '<input id="jd-name" type="text" autocomplete="off" required>') : ''}
      <div class="fm2">${lab('jd-date', 'Date of the service', `<input id="jd-date" type="date" max="${today}" value="${job && job.due && job.due <= today ? job.due : today}" required>`)}
      ${lab('jd-fault', 'Fault it confirms', `<select id="jd-fault">${FAULTS().map(([k, l]) => `<option value="${k}"${(job ? job.f : m.f) === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`)}</div>
      ${lab('jd-found', 'What was found', '<textarea id="jd-found" rows="2"></textarea>')}
      ${lab('jd-did', 'What was done', '<textarea id="jd-did" rows="2"></textarea>')}
      ${lab('jd-parts', 'Parts replaced', '<input id="jd-parts" type="text" autocomplete="off" placeholder="None">')}
      ${lab('jd-cost', 'Cost of the job: parts and labour (₹)', '<input id="jd-cost" type="number" min="0" step="100" inputmode="numeric" placeholder="Leave empty if you don’t know it yet">')}
      <p class="mut sm" style="margin-top:-6px">The cost moves the prices on the Costs page towards what you really pay.</p>
      <p class="err" id="jd-err" role="alert" hidden></p>
      <div class="acts"><button class="btn pri" type="submit">Save the job done</button><button class="btn" type="button" data-jdx="1">Cancel</button></div></form>`;
  }
  const freeTxt = j => (j.free === true ? ' The site manager says the machine will stand free.' : j.free === false ? ' <b>The site manager says it can’t stand free that day.</b>' : '');
  /* The Service box on a machine page. */
  function svcView(m) {
    const u = U() || {}, j = jobOf(m), mech = u.role === 'mechanic';
    const past = S.jobs.filter(x => x.m === m.id && x.s === 'done').sort((a, b) => b.done.localeCompare(a.done));
    let h = '<h2 id="svc-h">Service</h2>';
    if (j && j.s === 'sched') h += `<div class="bkd"><p><b>${esc(j.id)}: ${fd(pd(j.due))}</b> with ${whoLine(j)}</p><p class="sm">${j.conf ? 'Confirmed by the mechanic.' : 'Waiting for the mechanic to confirm.'}${freeTxt(j)}${j.note ? ' Problem: ' + esc(j.note) : ''}</p>
      <div class="acts">${mech ? (j.conf ? '' : `<button class="btn pri" type="button" data-cf="${esc(j.id)}">Confirm the booking</button>`) + (jdOpen === j.id ? '' : `<button class="btn${j.conf ? ' pri' : ''}" type="button" data-jd="${esc(j.id)}">Record the job done</button>`)
        : `<button class="btn" type="button" data-cx="${esc(j.id)}">Cancel the booking</button>`}</div></div>`;
    else if (!mech) h += `<p class="mut sm">${m.st === 'act' || m.st === 'plan' ? 'This machine needs a service. Book a HICORE-certified mechanic, or record a job an outside mechanic has done.' : 'No service booked.'}</p>
      <div class="acts">${bk.key === m.key ? '' : `<button class="btn${m.st === 'act' || m.st === 'plan' ? ' pri' : ''}" type="button" data-bk="${esc(m.key)}">Book a mechanic</button>`}${jdOpen === 'out:' + m.key ? '' : `<button class="btn" type="button" data-jd="out:${esc(m.key)}">Record a job done</button>`}</div>`;
    if (!mech && bk.key === m.key && !(j && j.s === 'sched')) h += bookPanel(m);
    if (jdOpen === 'out:' + m.key && !mech) h += doneForm(m, null);
    if (j && jdOpen === j.id && mech) h += doneForm(m, j);
    if (m.st === 'act' || m.st === 'plan') h += (m.also || []).map(x => `<h2 class="sv2">In the same visit: ${esc(HC.F[x.f].short.toLowerCase())}</h2><ol class="do">${HC.F[x.f].todo.map(t => `<li>${esc(t)}</li>`).join('')}</ol>`).join('');
    if (past.length) h += `<h3 class="pj3">Jobs done on this machine</h3><ul class="jdl">${past.map(x => `<li><p><b>${fd(pd(x.done))}</b> · ${esc(x.task)} · ${whoLine(x)}${x.cost > 0 ? ` · ${inr(x.cost)}` : ''}</p>${x.rep ? `<p class="sm mut">${esc(repText(x.rep))}</p>` : ''}${verdict(x)}</li>`).join('')}</ul>`;
    $('msvc').innerHTML = h;
  }

  /* After a repair, the people who saw the machine say whether HICORE's warning was right. That is the only thing the
     track record counts. j.pf = the problem HICORE had warned of (the sample jobs carry it in f). */
  const warned = j => (j.s !== 'done' ? null : j.pf !== undefined ? j.pf : j.fresh ? null : j.f), VW = { yes: 'Yes, it was right', part: 'Partly right', no: 'No, it was wrong' };
  function verdict(j) {
    const f = warned(j), u = U() || {}; if (!HC.F[f] || !(u.role === 'customer' || u.role === 'admin' || u.mechanic === j.mech)) return '';
    return `<div class="vd"><p><span>HICORE warned:</span> <b>${esc(HC.F[f].short)}</b>. <span>Was it right?</span></p><div class="chs" role="group" aria-label="Was the warning right?">${Object.entries({ yes: 'Yes', part: 'Partly', no: 'No' }).map(([k, l]) => `<button type="button" class="chb" data-vd="${esc(j.id)}:${k}" aria-pressed="${j.ok === k}">${l}</button>`).join('')}</div></div>`;
  }
  const record = js => { const a = js.filter(j => HC.F[warned(j)]), c = a.filter(j => j.ok); return { asked: a.length, said: c.length, yes: c.filter(j => j.ok === 'yes').length, part: c.filter(j => j.ok === 'part').length, no: c.filter(j => j.ok === 'no').length }; };

  /* Customer and admin: what needs a mechanic, what is booked, what is done. */
  function serviceView() {
    const vis = visIds(), js = S.jobs.filter(j => vis.has(j.m));
    const need = machines().filter(m => (m.st === 'act' || m.st === 'plan') && m.f && !jobOf(m)).sort(byRank);
    $('kbs').textContent = `${need.length} ${need.length === 1 ? 'machine needs' : 'machines need'} a mechanic · ${js.filter(j => j.s === 'sched').length} booked`;
    const Rt = R();
    const card = (j, k) => {
      const m = byId(j.m), c = HC.COST[j.f] || HC.COST.pump, key = m ? m.key : j.m.toLowerCase(), Rt = R(m);
      return `<div class="job"><p class="sm mut">${esc(j.id)} · <a href="#m-${esc(key)}">${nmT(j.m)}</a>${m ? ' · ' + esc(site(m).short) : ''}</p><p><b>${esc(j.task)}</b></p>
        <p class="sm">${k === 'done' ? `Done ${fd(pd(j.done))} by ${whoP(j)}${j.cost > 0 ? `, cost ${inr(j.cost)}` : ''}.${HC.COST[j.f] ? ` Saved about ${inr(r100(c.b(Rt) - earlyCost(j, Rt)))}.` : ''}` : `${fd(pd(j.due))} with ${whoP(j)}, about ${inr(r100(c.e(Rt)))}. ${j.conf ? 'Confirmed.' : 'Not confirmed yet.'}`}</p>
        ${k === 'sched' ? late(j) : ''}${k === 'done' && j.rep ? `<p class="sm mut">${esc(repText(j.rep))}</p>` : ''}${k === 'done' ? verdict(j) : ''}</div>`;
    };
    const cols = [
      ['Needs a mechanic', need.map(m => `<div class="job"><p class="sm mut"><a href="#m-${esc(m.key)}">${nmT(m.id)}</a> · ${esc(site(m).short)}</p><p><b>${esc(HC.F[m.f].job)}</b></p><p class="sm">${chip(m.st)} ${m.svc ? (m.svc.kind === 'now' ? 'Fix it now' : m.svc.pump ? esc(byWhen(m)) : 'Fix it by ' + esc(win(m).split(' – ').pop())) : 'Fix it soon'}.</p><div class="acts"><button class="btn pri" type="button" data-bk="${esc(m.key)}">Book a mechanic</button></div></div>`)],
      ['Booked', js.filter(j => j.s === 'sched').sort((a, b) => a.due.localeCompare(b.due)).map(j => card(j, 'sched'))],
      ['Done', js.filter(j => j.s === 'done').sort((a, b) => b.done.localeCompare(a.done)).map(j => card(j, 'done'))]
    ];
    $('kb').html = cols.map(([t, items]) => `<div class="col"><h2>${t}<span class="mut">${items.length}</span></h2>${items.join('') || '<p class="empty">Nothing here.</p>'}</div>`).join('');
  }

  /* What the site said about a machine this week, for the mechanic who is coming. */
  function fromSite(j) {
    const t = S.reports.filter(r => r.m === j.m && API.now() - r.t < 7 * 864e5).sort((a, b) => b.t - a.t).slice(0, 2).map(r => `“${esc(LG.name(LG.FEELS, r.k))}${r.note ? ': ' + esc(r.note) : ''}” (${esc(r.by)}, ${fd(new Date(r.t))})`);
    return (t.length ? `<p class="sm">From the site: ${t.join('; ')}</p>` : '') + (freeTxt(j) ? `<p class="sm">${freeTxt(j)}</p>` : '');
  }
  /* Mechanic: their bookings, soonest first, then what they have done. */
  function jobsView() {
    const u = U(), me = HC.MECH[u.mechanic], mine = S.jobs.filter(j => j.mech === me.id);
    const up = mine.filter(j => j.s === 'sched').sort((a, b) => a.due.localeCompare(b.due)), done = mine.filter(j => j.s === 'done').sort((a, b) => b.done.localeCompare(a.done));
    const toConf = up.filter(j => !j.conf).length;
    $('jh').textContent = up.length ? `${up.length} ${up.length === 1 ? 'job' : 'jobs'} booked` : 'No jobs booked';
    $('js').textContent = `${me.name} · covers ${me.covers.map(s => HC.SITE[s].short).join(' and ')}${toConf ? ` · ${toConf} to confirm` : ''}`;
    const row = j => {
      const m = byId(j.m), key = m ? m.key : j.m.toLowerCase(), a = m && alerts().find(x => x.m === m.id && x.s !== 'closed' && x.f);
      return `<article class="mjob ${m ? m.st : ''}"><div class="mjd"><span>${WD[pd(j.due || j.done).getDay()]}</span><b>${pd(j.due || j.done).getDate()}</b><span>${MO[pd(j.due || j.done).getMonth()]}</span></div>
        <div><p class="sm mut" style="margin:0">${esc(j.id)} · ${esc(custOf(j.m).name)} · ${m ? esc(site(m).name) : ''}</p>
        <h3><a href="#m-${esc(key)}">${nmT(j.m)}</a> · <span>${esc(j.task)}</span></h3>
        ${j.s === 'done' ? `<p class="sm">${esc(repText(j.rep)) || 'Done.'}${j.cost > 0 ? ` · cost ${inr(j.cost)}` : ''}</p>${verdict(j)}` : `${a ? `<p class="sm">${chip(a.st)} ${esc(a.msg)}</p>` : ''}${j.note && !(a && j.note.replace(/\.$/, '') === a.msg) ? `<p class="sm mut">Owner’s note: ${esc(j.note)}</p>` : ''}${late(j)}${partsBy(m, j)}${fromSite(j)}`}
        <div class="acts">${j.s === 'sched' ? (j.conf ? '<span class="pill ok">Confirmed</span>' : `<button class="btn pri" type="button" data-cf="${esc(j.id)}">Confirm</button>`) + `<a class="btn" href="#m-${esc(key)}" data-jdgo="${esc(j.id)}">Open the machine and record the job</a>` : ''}</div></div>
        ${m && j.s === 'sched' ? `<div class="mjr">${ring(m.h, m.st, 56)}</div>` : ''}</article>`;
    };
    $('jl').innerHTML = (up.length ? up.map(row).join('') : '<p class="empty">Nothing booked. New bookings from customers appear here.</p>') + (done.length ? `<h2>Done</h2>${done.map(row).join('')}` : '');
  }

  /* A 30-day calendar, weeks starting on Monday. Used for a mechanic's own page and the admin's mechanics page. */
  const CALW = { free: 'Free', off: 'Off', busy: 'Other work', booked: 'Booked' };
  function calendar(mech, small) {
    const first = addD(1), lead = (first.getDay() + 6) % 7;
    let h = `<div class="cal${small ? ' sm' : ''}">` + (small ? '' : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => `<span class="cw">${d}</span>`).join(''));
    if (!small) for (let i = 0; i < lead; i++) h += '<span></span>';
    for (const d of DAYS()) {
      const x = dayState(mech, d), dt = x.date;
      h += small ? `<i class="${x.st}" title="${fd(dt)}: ${CALW[x.st]}${x.j ? ' ' + x.j.m : ''}"></i>`
        : `<div class="cd ${x.st}"><b>${dt.getDate()}${dt.getDate() === 1 || d === 1 ? ' ' + MO[dt.getMonth()] : ''}</b><span>${x.j ? `<a href="#m-${esc(x.j.m.toLowerCase())}">${esc(nm(x.j.m))}</a>` : CALW[x.st]}</span></div>`;
    }
    return h + '</div>';
  }
  const legend = () => `<p class="lgnd">${['free', 'booked', 'busy', 'off'].map(k => `<span><i class="${k}"></i>${CALW[k]}</span>`).join('')}</p>`;
  function calView() {
    const me = HC.MECH[U().mechanic], fr = freeDays(me).length;
    $('ch').textContent = 'Your next 30 days';
    $('cs').textContent = `${fr} free ${fr === 1 ? 'day' : 'days'}. Customers who use HICORE can book you on these. Days with other work or off are kept from them.`;
    $('cl').innerHTML = legend() + calendar(me);
  }
  /* Admin: every certified mechanic, where they work and how booked they are. */
  function mechsView() {
    $('mks').textContent = `${HC.MECHS.length} mechanics covering ${new Set(HC.MECHS.flatMap(x => x.covers)).size} sites`;
    $('mkl').html = legend() + HC.MECHS.map(x => {
      const up = S.jobs.filter(j => j.mech === x.id && j.s === 'sched').length, fr = freeDays(x);
      return `<div class="mkr"><div><p style="margin:0"><b>${esc(x.name)}</b></p><p class="sm mut" style="margin:0">Covers ${x.covers.map(s => HC.SITE[s].short).join(', ')} · ${up} booked · ${fr.length ? 'next free ' + fd(addD(fr[0])) : 'no free days'}</p></div>${calendar(x, true)}</div>`;
    }).join('');
  }

  /* ================= SAVINGS ================= */
  function savingsView() {
    const Rm = id => R(byId(id)), vis = visIds(), money = id => { const m = byId(id); return !!(m && HC.CLS[size(m)]); };   /* the lab rig isn't a customer machine */
    const done = S.jobs.filter(j => j.s === 'done' && HC.COST[j.f] && vis.has(j.m) && money(j.m));
    const open = openAlerts().filter(a => a.f && HC.COST[a.f] && money(a.m)).filter((a, i, arr) => arr.findIndex(b => b.m === a.m) === i);
    let saved = done.reduce((t, j) => t + HC.COST[j.f].b(Rm(j.m)) - earlyCost(j, Rm(j.m)), 0);
    let stake = open.reduce((t, a) => t + HC.COST[a.f].b(Rm(a.m)) - HC.COST[a.f].e(Rm(a.m)), 0);
    saved = r100(saved); stake = r100(stake);
    $('svh').textContent = 'The last 30 days';
    $('sf').innerHTML = `<div><b>${inr(saved)}</b><span>saved by ${done.length} early ${done.length === 1 ? 'fix' : 'fixes'}</span></div><div><b>${inr(stake)}</b><span>at stake if ${open.length} open ${open.length === 1 ? 'problem is' : 'problems are'} left to break</span></div><div><b>${done.length}</b><span>${done.length === 1 ? 'breakdown' : 'breakdowns'} avoided</span></div>`;
    const items = [...done.map(j => ({ m: j.m, f: j.f, e: earlyCost(j, Rm(j.m)), b: r100(HC.COST[j.f].b(Rm(j.m))), lab: `${j.id}, done ${fd(pd(j.done))}${j.cost > 0 ? ', recorded cost' : ', estimated'}` })), ...open.map(a => ({ m: a.m, f: a.f, e: r100(HC.COST[a.f].e(Rm(a.m))), b: r100(HC.COST[a.f].b(Rm(a.m))), lab: 'Open' }))];
    const mx = Math.max(1, ...items.map(i => i.b));
    $('cmp').innerHTML = '<h2>Fixed early, against a breakdown</h2>' + (items.map(i => { return `<div class="it"><p style="margin:0"><b>${nmT(i.m)}</b> · ${esc(HC.F[i.f].short)} <span class="sm mut">${esc(i.lab)}</span></p>
      <div class="ln"><span>Fixed early</span><i style="width:${i.e / mx * 100}%;background:var(--ok)"></i><span>${inr(i.e)}</span></div>
      <div class="ln"><span>If it breaks</span><i style="width:${i.b / mx * 100}%;background:var(--act)"></i><span>${inr(i.b)}</span></div></div>`; }).join('') || '<p class="empty">No problems to compare yet.</p>');
  }
  /* The one cost the owner sets: what a day with a machine down costs them. Spare and repair prices come from the
     market and the costs recorded on jobs (Costs page). */
  function downForm() {
    $('rt').innerHTML = `<label for="r-down">A day with a machine down costs you (₹)<input id="r-down" type="number" min="0" step="500" inputmode="numeric" value="${S.down}"></label>`;
  }
  downForm();
  $('rt').addEventListener('change', e => { if (e.target.id !== 'r-down') return; const v = Math.round(Number(e.target.value)); if (e.target.value !== '' && isFinite(v) && v >= 0 && v <= 1e7) act(null, 'down', { v }, () => { S.down = v; S.sets[myCode() + '|down'] = { v }; }, () => `A day with a machine down counts as ${inr(v)}`); else downForm(); });

  /* ================= UNITS ================= */
  function unitsView() {
    const all = machines(), on = all.filter(m => m.last != null && m.last <= 15).length;
    $('sysh').textContent = `${on} of ${all.length} HICORE units sending data`;
    $('sys').html = all.slice().sort((a, b) => (b.last == null ? 1e9 : b.last) - (a.last == null ? 1e9 : a.last)).map(m => {
      return `<tr><td><a href="#m-${esc(m.key)}"><b>${nmT(m.id)}</b></a> <span class="sm mut">${esc(site(m).short)}</span></td><td>${esc(m.unit)}</td><td>${m.last == null || m.last > 15 ? chip('nd') + ' ' : ''}${ago(m.last)}</td><td>${esc(m.sig)}</td><td>${m.q ? `${m.q.toLocaleString('en-IN')} readings, ${m.last > 15 ? 'will upload on reconnect' : 'uploading now'}` : m.src === 'live' ? '—' : 'Nothing'}</td></tr>`;
    }).join('');
  }

  /* ================= DATA AND SETTINGS ================= */
  /* Only mentioned when this computer's clock is more than a minute off. */
  function clockText() {
    const c = API.clockInfo(), mins = Math.round(Math.abs(c.offsetMs) / 60000);
    if (c.source === 'none' || mins < 1) return '';
    const amount = mins >= 120 ? `${Math.round(mins / 60)} hours` : `${mins} minutes`;
    return `This computer\u2019s clock is ${amount} ${c.offsetMs > 0 ? 'behind' : 'ahead'}. Dates here use the correct time.`;
  }
  function dataView() {
    const a = S.api, u = U() || {}, cu = HC.CUST[u.customer] || {}, clk = clockText(), mc = HC.MECH[u.mechanic], own = u.role === 'customer' || u.role === 'admin';
    const link = a.state === 'disabled' ? (S.showSample ? 'Showing sample data' : 'Not connected yet') : { connecting: 'Connecting…', ok: Object.values(S.live).some(m => m.st !== 'nd') || !S.showSample ? 'Connected to the HICORE cloud' : 'Connected. No machine has an assessment yet, so you see sample data', partial: 'Connected, some machines not answering', off: 'Not connected yet', paused: 'HICORE cloud disconnected, so you see sample data', down: 'Can’t reach the HICORE cloud right now' }[a.state] || a.state;
    $('ds').innerHTML = `<dt>Signed in as</dt><dd>${esc(u.name)}, ${esc(u.title)}</dd><dt>Email</dt><dd>${esc(u.email)}</dd>` +
      (u.role === 'customer' ? `<dt>Company</dt><dd>${esc(cu.name)}</dd><dt>Customer code</dt><dd>${esc(cu.code)}</dd>` : u.role === 'site' ? `<dt>Site</dt><dd>${esc(HC.SITE[u.site].name)}</dd><dt>Company</dt><dd>${esc(cu.name)}</dd>` : u.role === 'admin' ? '<dt>Sees</dt><dd>Every customer, machine and mechanic</dd>' : `<dt>Covers</dt><dd>${esc(mc.covers.map(s => HC.SITE[s].name).join('; '))}</dd>`) +
      `<dt>Records</dt><dd>${REC.shared() ? (S.sh.state === 'off' ? 'Shared, but not answering right now' : 'Shared with everyone who may see them') + (REC.unsent().length ? `. ${REC.unsent().length} of yours waiting for signal` : '') : 'Kept in this browser only'}</dd>` +
      (!own ? '' : `<dt>Data</dt><dd>${esc(link)}</dd>`) +
      (a.lastOk ? `<dt>Last update</dt><dd>${ft(a.lastOk)}</dd>` : '') + (clk ? `<dt>Clock</dt><dd>${esc(clk)}</dd>` : '');
    document.querySelectorAll('.view[data-v=data] .own').forEach(x => { x.hidden = !own || x.classList.contains('cust') && u.role !== 'customer'; });
    $('dm-d').textContent = `Shows ten working days of a pump wearing out on ${demoId()}, in 80 seconds. Sample data only.`;
    $('o-sample').checked = S.showSample; $('o-poll').value = String(S.poll); if (!typing()) downForm();
  }

  /* ================= HISTORY: alerts raised and service jobs, newest first ================= */
  let hm = '', hf = '', ht = '';
  function events() {
    const ev = [], al = alerts(), vis = visIds();
    for (const a of al) ev.push({ t: a.t, m: a.m, st: a.st, k: a.pat ? 'Fleet pattern alert' : a.st === 'dr' ? 'Site report' : 'Alert', text: a.msg, sub: SL[a.s] });
    for (const j of S.jobs) {
      if (!vis.has(j.m)) continue;
      const by = `${j.who}${j.cert ? ' (HICORE-certified)' : ' (outside mechanic)'}`;
      if (j.booked) ev.push({ t: new Date(j.booked), m: j.m, st: 'plan', k: 'Booking', text: `${j.id}: ${j.who} booked for ${fd(pd(j.due))}`, sub: j.s === 'cx' ? 'Cancelled' : j.note || '' });
      const first = al.filter(a => a.job === j.id).sort((x, y) => x.t - y.t)[0];
      const made = j.created ? new Date(j.created) : first ? new Date(+first.t + 36e5) : null;
      if (made && !j.booked && !j.fresh) ev.push({ t: made, m: j.m, st: 'plan', k: 'Service job', text: `${j.id} created: ${j.task}`, sub: j.s === 'sched' ? `Booked for ${fd(pd(j.due))} with ${j.who}` : j.s === 'todo' ? 'Waiting to be booked' : '' });
      if (j.s === 'done' && j.done) { const d = j.fresh && j.doneAt && j.done === ymd(nowD()) ? new Date(j.doneAt) : pd(j.done); if (+d === +pd(j.done)) d.setHours(16, 0); const cs = HC.COST[j.f], Rt = R(byId(j.m));
        ev.push({ t: d, m: j.m, st: 'ok', k: 'Job done', text: `${j.id} done: ${j.task}`, sub: [`By ${by}`, repText(j.rep), j.cost > 0 ? `cost ${inr(j.cost)}` : '', cs ? `saved about ${inr(r100(cs.b(Rt) - earlyCost(j, Rt)))}` : ''].filter(Boolean).join(' · ') }); }
    }
    return ev.sort((a, b) => b.t - a.t);
  }
  function historyView() {
    const all = events(), ids = [...new Set(all.map(e => e.m))].sort();
    $('hm').innerHTML = '<option value="">All machines</option>' + ids.map(id => `<option${id === hm ? ' selected' : ''} value="${esc(id)}">${esc(nm(id))}</option>`).join('');
    const from = hf ? pd(hf) : null, to = ht ? pd(ht) : null; if (to) to.setHours(23, 59, 59);
    const list = all.filter(e => (!hm || e.m === hm) && (!from || e.t >= from) && (!to || e.t <= to));
    const u = U() || {}, cu = HC.CUST[u.customer] || {};
    $('hs').textContent = `${list.length} ${list.length === 1 ? 'event' : 'events'}${hm ? ' for ' + nm(hm) : ''} · ${cu.code ? cu.code + ' · ' + (cu.name || '') + ' · ' : ''}as of ${fd(nowD())}, ${ft(nowD())}`;
    let lastDay = '', html = '';
    const dayName = d => { const i = dayIdx(d); return i === 0 ? 'Today' : i === -1 ? 'Yesterday' : fd(d); };
    for (const e of list) {
      const dn = dayName(e.t);
      if (dn !== lastDay) { html += `<h3 class="hd3">${esc(dn)}</h3>`; lastDay = dn; }
      const m = byId(e.m);
      html += `<div class="he"${m ? ` data-go="m-${esc(m.key)}"` : ''}><time>${ft(e.t)}</time><span class="mid">${EXC}<span>${m ? `<a href="#m-${esc(m.key)}">${nmT(e.m)}</a>` : nmT(e.m)}<br><span class="sm mut">${esc(e.k)}</span></span></span><span><b>${esc(e.text)}</b>${e.sub ? `<br><span class="sm mut">${esc(e.sub)}</span>` : ''}</span>${chip(e.st)}</div>`;
    }
    $('hl').html = html || '<p class="empty">No events match these filters.</p>';
  }

  /* ================= HOME: the day in plain words ================= */
  const costNow = m => (m.f && HC.CLS[size(m)] && HC.COST[m.f] ? r100(HC.COST[m.f].e(R(m))) : 0), costBreak = m => (costNow(m) ? r100(HC.COST[m.f].b(R(m))) : 0);
  const savedBy = j => (HC.COST[j.f] ? r100(HC.COST[j.f].b(R(byId(j.m))) - earlyCost(j, R(byId(j.m)))) : 0);
  const pl = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  function briefView() {
    const u = U(), all = machines().sort(byRank), of = s => all.filter(m => m.st === s), act = of('act'), plan = of('plan'), nd = of('nd'), ok = of('ok'), todo = act.concat(plan), hr = nowD().getHours();
    $('bfh').textContent = `Good ${hr < 12 ? 'morning' : hr < 17 ? 'afternoon' : 'evening'}, ${u.name.split(' ')[0]}`;
    $('bfs').textContent = `${fd(nowD())} · ${(HC.CUST[u.customer] || {}).name || ''} · ${pl(all.length, 'machine', 'machines')}`;
    if (!all.length) { $('bf').html = '<p class="empty">No machines yet. Switch on the sample fleet in Settings to see a demo.</p>'; return; }
    const now = todo.reduce((t, m) => t + costNow(m), 0), brk = todo.reduce((t, m) => t + costBreak(m), 0), st = act.length ? 'act' : plan.length ? 'plan' : ok.length ? 'ok' : 'nd';
    const big = act.length ? `${pl(act.length, 'machine needs', 'machines need')} action today` : plan.length ? `Nothing urgent. ${pl(plan.length, 'machine needs', 'machines need')} a repair soon` : ok.length ? 'Nothing to repair today' : 'No machine is sending data';
    const card = m => { const j = jobOf(m), b = j && j.s === 'sched', e = costNow(m);
      return `<article class="bfc ${m.st}">${ring(m.h, m.st, 54)}<div class="bfm"><h3><a href="#m-${esc(m.key)}">${nmT(m.id)}</a> <small>${esc(site(m).short)}</small></h3><p><b>${esc(m.node && m.brief ? m.brief.title : m.f ? HC.F[m.f].short : 'Needs a look')}.</b> ${m.svc ? (m.svc.kind === 'now' ? 'Fix it now.' : `Fix it by ${esc(win(m).split(' – ').pop())}.`) : 'Have it inspected.'}</p>
        ${e ? `<p class="bfr"><b>${inr(e)}</b> to fix now <span>${inr(costBreak(m))} if it breaks</span></p>` : ''}</div>
        <div class="acts">${b ? `<p class="bfb">${IC.ok}<span>${esc(j.who.split(' ')[0])} comes ${fd(pd(j.due))}<small>${j.conf ? 'Confirmed' : 'Not confirmed yet'}</small></span></p>${late(j)}` : actBtns(m)}</div></article>`; };
    const mon = ymd(nowD()).slice(0, 7), done = S.jobs.filter(j => j.s === 'done' && String(j.done).startsWith(mon) && all.some(m => m.id === j.m)), saved = done.reduce((t, j) => t + savedBy(j), 0), ask = S.jobs.find(j => all.some(m => m.id === j.m) && HC.F[warned(j)] && !j.ok);
    const real = done.some(j => !isSample(j.m));
    $('bf').html = `<div class="bfg"><div><section class="bft ${st}"><i>${IC[st]}</i><div><p class="big">${esc(big)}</p>${now ? `<p>Fixing ${todo.length === 1 ? 'it' : todo.length === 2 ? 'both problems' : `all ${todo.length} problems`} now costs about <b>${inr(now)}</b>. If ${todo.length === 1 ? 'it breaks' : 'they break'} first, about <b>${inr(brk)}</b>.</p>` : st === 'nd' ? '<p>Check that the machines are switched on and in signal.</p>' : '<p>Keep to the routine service plan.</p>'}</div></section>
        ${todo.length ? `<h2 class="hth">What to do, most urgent first</h2>${todo.slice(0, 5).map(card).join('')}${todo.length > 5 ? `<p><a href="#today">See all ${todo.length}</a></p>` : ''}` : ''}</div>
      <aside><a class="bfl" href="#today">${IC.ok}<span><b>${pl(ok.length, 'machine', 'machines')} working normally</b><small>No action needed</small></span></a>
        ${nd.length ? `<a class="bfl nd" href="#today" data-nd="1">${IC.nd}<span><b>${pl(nd.length, 'machine', 'machines')} not sending data</b><small>${esc(nd.map(m => nm(m.id)).join(', '))}</small></span></a>` : ''}
        <a class="bfl sv" href="#report"><span><small>Saved this month, estimate${done.length && !real ? ' (sample machines)' : ''}</small><b class="n">${inr(saved)}</b><small>${pl(done.length, 'early repair', 'early repairs')}. See the monthly report</small></span></a>
        ${ask ? `<div class="bfl q"><div><b>One question about ${nmT(ask.m)}</b><small>Repaired ${fd(pd(ask.done))}</small>${verdict(ask)}</div></div>` : ''}</aside></div>`;
  }
  document.addEventListener('click', e => { if (e.target.closest('[data-nd]')) offOpen = true; });

  /* ================= MONTHLY REPORT: one page an owner can save as a PDF ================= */
  let rpM = '';
  const MLONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], mName = k => `${MLONG[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}`;
  function reportView() {
    const u = U(), adm = u.role === 'admin', d0 = nowD(), months = Array.from({ length: 6 }, (_, i) => ymd(new Date(d0.getFullYear(), d0.getMonth() - i, 1)).slice(0, 7));
    if (!months.includes(rpM)) rpM = months[0];
    $('rp-m').innerHTML = months.map(k => `<option value="${k}"${k === rpM ? ' selected' : ''}>${mName(k)}${k === months[0] ? ', so far' : ''}</option>`).join('');
    $('rp-cl').hidden = !adm; if (adm) $('rp-c').innerHTML = '<option value="">All customers</option>' + HC.CUSTOMERS.filter(c => c.code !== 'HCL').map(c => `<option value="${c.code}"${c.code === custF ? ' selected' : ''}>${esc(c.name)}</option>`).join('');
    const all = machines(), has = id => all.some(m => m.id === id), inM = d => ymd(d).startsWith(rpM), cur0 = rpM === months[0];
    const done = S.jobs.filter(j => j.s === 'done' && has(j.m) && String(j.done).startsWith(rpM)).sort((a, b) => a.done.localeCompare(b.done)), warn = alerts().filter(a => (a.st === 'act' || a.st === 'plan') && inM(a.t)).sort((a, b) => a.t - b.t);
    const saved = done.reduce((t, j) => t + savedBy(j), 0), paid = done.reduce((t, j) => t + (j.cost > 0 ? j.cost : 0), 0), rc = record(done), due = cur0 ? all.filter(m => m.st === 'act' || m.st === 'plan').sort(byRank) : [], nd = cur0 ? all.filter(m => m.st === 'nd') : [];
    const ids = [...new Set([...done.map(j => j.m), ...warn.map(a => a.m), ...due.map(m => m.id)])], smp = ids.filter(isSample), co = (HC.CUST[adm ? custF : u.customer] || {}).name || 'All customers';
    const tbl = (h, rows, none) => (rows.length ? `<table class="stack"><thead><tr>${h.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td data-l="${h[i]}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table>` : `<p class="mut">${none}</p>`);
    $('rep').innerHTML = `<header><img src="brand/mark.svg" alt="" width="40" height="40"><div><h2>HICORE monthly report</h2><p>${esc(co)} · ${mName(rpM)}${cur0 ? ', so far' : ''}</p></div><p class="mut sm">Made on ${fd(d0)} ${d0.getFullYear()}</p></header>
      <div class="rpk"><div><b>${inr(saved)}</b><span>breakdown costs avoided, estimate</span></div><div><b>${inr(paid)}</b><span>paid for early repairs</span></div><div><b>${warn.length}</b><span>${warn.length === 1 ? 'warning' : 'warnings'} raised</span></div><div><b>${rc.said ? `${rc.yes} of ${rc.said}` : '—'}</b><span>${rc.said ? `checked warnings were right${rc.part ? `, ${rc.part} partly` : ''}` : rc.asked ? 'warnings not checked yet' : 'no warning to check yet'}</span></div></div>
      ${smp.length ? `<p class="rpn">${smp.length === ids.length ? 'Every figure in this report comes from sample machines. It shows the layout, not a real result.' : 'SEM, SMN and SIP machines are sample data. Their figures are included in the totals.'}</p>` : ''}
      <h3>Repairs done early</h3>${tbl(['Date', 'Machine', 'Problem', 'Paid', 'If it had broken', 'Saved', 'Warning right?'], done.map(j => { const c = HC.COST[j.f]; return [dayMon(pd(j.done)), nmT(j.m), esc(HC.F[j.f] ? HC.F[j.f].short : j.task), j.cost > 0 ? inr(j.cost) : 'not recorded', c ? inr(r100(c.b(R(byId(j.m))))) : '—', c ? inr(savedBy(j)) : '—', !HC.F[warned(j)] ? 'no warning' : { yes: 'Yes', part: 'Partly', no: 'No' }[j.ok] || 'not checked']; }), 'No repairs were recorded this month.')}
      <h3>Warnings raised</h3>${tbl(['Date', 'Machine', 'Warning', 'Now'], warn.map(a => [dayMon(a.t), nmT(a.m), esc(a.msg), esc(SL[a.s] || '')]), 'No warnings this month.')}
      ${cur0 ? `<h3>Due next</h3>${tbl(['Machine', 'Problem', 'Fix by', 'To fix now', 'If it breaks', 'Mechanic'], due.map(m => { const j = jobOf(m); return [nmT(m.id), esc(probTxt(m)), m.svc ? esc(m.svc.kind === 'now' ? 'now' : win(m).split(' – ').pop()) : 'next stop', costNow(m) ? inr(costNow(m)) : '—', costBreak(m) ? inr(costBreak(m)) : '—', j && j.s === 'sched' ? `${esc(j.who)}, ${dayMon(pd(j.due))}` : 'not booked']; }), 'Nothing is due.')}` : ''}
      ${nd.length ? `<h3>Not sending data today</h3><p>${nd.map(m => nmT(m.id)).join(', ')}. HICORE can’t warn about these until their readings return.</p>` : ''}
      <footer class="mut sm">Saved = the estimated cost of a breakdown, at today’s prices, less the cost of the early repair with its downtime. A day with a machine down counts as ${inr(downOf(myCode() || 'SEM'))}. HICORE supports your inspection schedule; it doesn’t replace it.</footer>`;
  }
  function printReport() { reportView(); document.title = `HICORE report ${(HC.CUST[myCode()] || {}).name || 'all customers'} ${mName(rpM)}`; document.body.classList.add('print-r'); window.print(); }

  /* ================= HELP: how to read the page that is open ================= */
  const HELP = {
    brief: ['Home', ['The coloured box at the top says whether anything is urgent today.', 'Below it are the machines to repair, the most urgent first. Press “Book a mechanic” to pick a free day.', 'On the right: machines working normally, machines not sending data, and what early repairs saved this month.']],
    today: ['Machines', ['Red means act now. Amber means plan a repair. Green means healthy. Grey means no data.', 'The number in the ring is health out of 100.', 'Tap a machine to see its predictions and sensors.']],
    machine: ['One machine', ['The large box answers three questions: how healthy it is, how much time is left, and what the repair costs.', 'A warning sign is a short time when a part ran worse than this machine’s normal. One now and then is harmless. More and longer ones mean wear.', 'Predictions shows what may fail next. Sensors shows every reading. Repair says what to do and lets you book. Details lists each part.', 'Operating hours are hours the machine works, not hours on the clock.', '“Unknown” means the machine is not sending readings, so nobody can say.']],
    alerts: ['Alerts', ['Each line is one warning, the newest first.', 'Press “Mark as seen” when you have read it, or book a mechanic straight away.', 'An alert closes when the repair is recorded.']],
    service: ['Repairs', ['Three columns: machines that need a mechanic, visits that are booked, and jobs that are done.', 'After a job, tell us whether the warning was right. That builds HICORE’s track record.']],
    costs: ['Costs', ['“Fix or wait” compares repairing now with waiting some weeks.', '“Prices” shows today’s price of each repair. Type your own price if you pay something else.', 'Prices are estimates that follow the oil and currency markets and your recorded jobs.']],
    report: ['Reports', ['Pick a month and press “Save as PDF”. In the window that opens, choose “Save as PDF” as the printer.', '“All events” lists every alert, booking and job.']],
    home: ['Map', ['Each dot is a site. Its colour is the most urgent machine there.', 'Tap a site to see its machines. Drag to move the map.']],
    site: ['My site', ['Pick a machine on the left. The coloured box says whether it can work today.', 'Tap the buttons to fill in today’s log. It saves by itself.', 'If the operator noticed something, tap it and press “Tell the owner”.']],
    jobs: ['My jobs', ['New bookings are at the top. Press “Confirm” so the owner knows you are coming.', 'After the repair, open the machine and record the job.', 'Then say whether HICORE’s warning was right.']],
    cal: ['Calendar', ['Green days are free, and owners can book you on them.']]
  };
  HELP.sites = HELP.units = HELP.today; HELP.history = HELP.report; HELP.customers = ['Customers', ['Each card is one customer, with the machines that need work first.', 'Press “Open fleet” to see that customer’s sites on the map.']];
  /* Go to: one box that finds a machine, a site or a page. Opens from the header, or with the / key. */
  const PAGES = { brief: 'Home', today: 'Machines', sites: 'By site', units: 'Signal and units', alerts: 'Alerts', service: 'Repairs', costs: 'Costs', report: 'Reports', history: 'All events', home: 'Map', customers: 'Customers', mechs: 'Mechanics', rig: 'Lab rig', jobs: 'My jobs', cal: 'Calendar', site: 'My site', data: 'Settings' };
  function goList(q) {
    const u = U(), say = t => HC.lang.say(t), hit = t => !q || t.toLowerCase().includes(q) || say(t).toLowerCase().includes(q), ms = u.role === 'site' ? [] : machines().sort(byRank);
    const a = ms.filter(m => hit(`${m.id} ${nm(m.id)} ${site(m).name} ${m.st === 'act' || m.st === 'plan' ? probTxt(m) : ''}`)).slice(0, q ? 7 : 4).map(m => `<a href="#m-${esc(m.key)}" class="${m.st}">${IC[m.st]}<b>${esc(nm(m.id))}</b><span>${esc(m.st === 'act' || m.st === 'plan' ? probTxt(m) : SN[m.st])}</span></a>`);
    const p = VIEWS[u.role].filter(v => PAGES[v] && !(v === 'home' && u.role === 'admin') && hit(PAGES[v])).map(v => `<a href="#${v}">${esc(PAGES[v])}</a>`);
    $('go-l').innerHTML = (a.length ? `<h3>Machines</h3><div class="gom">${a.join('')}</div>` : '') + (p.length ? `<h3>Pages</h3><div class="gop">${p.join('')}</div>` : '') || '<p class="mut">Nothing matches. Try a machine number or a place.</p>';
  }
  function openGo() { if (!U() || $('go').open) return; $('go-q').value = ''; goList(''); $('go').showModal(); }
  $('go-q').addEventListener('input', e => goList(e.target.value.trim().toLowerCase()));
  $('go-q').addEventListener('keydown', e => { if (e.key === 'Enter') { const a = $('go-l').querySelector('a'); if (a) { e.preventDefault(); a.click(); } } });
  $('go').addEventListener('click', e => { if (e.target === $('go') || e.target.closest('a,.gx')) $('go').close(); });
  document.addEventListener('click', e => { if (e.target.closest('[data-go-open]')) openGo(); else if (e.target.closest('[data-share]')) shareNow(); });
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input,select,textarea,dialog,[role=tablist],[role=slider]')) return;
    if (e.key === '/') { e.preventDefault(); openGo(); }
    else if (cur && document.querySelector('.view.on[data-v=machine]') && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { const a = $('mh').querySelectorAll('.stps2>:is(a,span.off)')[e.key === 'ArrowRight' ? 1 : 0]; if (a && a.href) location.hash = a.getAttribute('href'); }
  });
  function openHelp() {
    const v = (document.querySelector('.view.on') || { dataset: {} }).dataset.v, h = HELP[v] || ['Help', ['Use the menu to move between pages.', 'Settings and sign out are under your initials.']];
    $('inf-h').innerHTML = `<span>How to read this page</span>: <span>${esc(h[0])}</span>`; $('inf-b').innerHTML = `<ul class="hlpl">${h[1].map(x => `<li>${esc(x)}</li>`).join('')}</ul>`; $('inf').showModal();
  }

  /* ================= MAP: the fleet on a globe ================= */
  /* Each site is a point on the globe: its dot takes the most urgent condition there, the ring around it shows the
     mix. Region and Health filters dim the other sites and turn the globe to the ones left; search jumps to a site,
     a city or a machine. Everything a site holds opens in its card; deeper pages are a tap away. */
  const REGIONS = ['North', 'North-East', 'East', 'West', 'South'];
  let G = null, gReg = '', gHea = '', gSel = '', gSig = '', gHi = '';
  const worstOf = c => ['act', 'plan', 'nd', 'ok'].find(k => c[k]) || 'nd';
  function siteAgg() {
    const by = {};
    for (const m of machines()) { const x = site(m); (by[x.id] = by[x.id] || { x, ms: [] }).ms.push(m); }
    return Object.values(by).filter(o => typeof o.x.lat === 'number').map(({ x, ms }) => {
      const c = { act: 0, plan: 0, ok: 0, nd: 0 }; ms.forEach(m => c[m.st]++);
      const hit = ms.filter(m => !gHea || m.st === gHea);
      return { id: x.id, short: x.short, name: x.name, lat: x.lat, lon: x.lon, region: x.region, n: ms.length, c, worst: worstOf(c), ms: ms.sort(byRank),
        dim: (gReg && x.region !== gReg) || (gHea && !hit.length) };
    });
  }
  const donut = (c, sz) => {
    const tot = c.act + c.plan + c.ok + c.nd || 1, r = sz / 2 - 9, C = 2 * Math.PI * r, gap = 3;
    let off = 0, arcs = '';
    for (const k of ['act', 'plan', 'nd', 'ok']) {
      if (!c[k]) continue;
      const len = C * c[k] / tot, show = Math.max(0.5, len - (Object.values(c).filter(Boolean).length > 1 ? gap : 0));
      arcs += `<circle cx="${sz / 2}" cy="${sz / 2}" r="${r}" fill="none" stroke="var(--${k})" stroke-width="10" stroke-dasharray="${show.toFixed(1)} ${(C - show).toFixed(1)}" stroke-dashoffset="${(-off).toFixed(1)}" transform="rotate(-90 ${sz / 2} ${sz / 2})"${gHea && gHea !== k ? ' opacity=".25"' : ''}/>`;
      off += len;
    }
    return `<svg viewBox="0 0 ${sz} ${sz}" width="${sz}" height="${sz}" role="img" aria-label="${c.act} act now, ${c.plan} plan service, ${c.ok} healthy, ${c.nd} no data"><circle cx="${sz / 2}" cy="${sz / 2}" r="${r}" fill="none" stroke="var(--line)" stroke-width="10"/>${arcs}<text x="50%" y="50%" dy=".1em" text-anchor="middle" class="dn">${tot === 1 && !(c.act + c.plan + c.ok + c.nd) ? 0 : c.act + c.plan + c.ok + c.nd}</text><text x="50%" y="50%" dy="1.9em" text-anchor="middle" class="dl">machines</text></svg>`;
  };
  /* The spares price index: each item against its own price at the start, weighted by a typical year's spend. */
  /* What the price data is, for the tag beside every price: live market data, a saved copy, or the sample market. */
  const mkTag = () => MK.status === 'live' ? 'Market data' : MK.status === 'saved' ? 'Saved market data' : MK.status === 'loading' ? 'Loading prices' : 'Sample prices';
  const spark = (hist, fc, w, h) => {
    const all = hist.concat(fc), lo = Math.min(...all), hi = Math.max(...all), n = all.length - 1;
    const X = i => (i / n * (w - 4) + 2).toFixed(1), Y = v => (h - 3 - (v - lo) / (hi - lo || 1) * (h - 6)).toFixed(1);
    const ph = hist.map((v, i) => `${X(i)},${Y(v)}`).join(' '), pf = [hist.length - 1, ...fc.map((_, i) => hist.length + i)].map((i, j) => `${X(i)},${Y(j ? fc[j - 1] : hist.at(-1))}`).join(' ');
    return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${ph}" fill="none" stroke="var(--lk)" stroke-width="1.6" vector-effect="non-scaling-stroke"/><polyline points="${pf}" fill="none" stroke="var(--lk)" stroke-width="1.6" stroke-dasharray="3 3" opacity=".7" vector-effect="non-scaling-stroke"/><circle cx="${X(hist.length - 1)}" cy="${Y(hist.at(-1))}" r="2.6" fill="var(--lk)"/></svg>`;
  };
  function homeView() {
    const adm = (U() || {}).role === 'admin';
    $('gcrumb').hidden = !adm;
    if (adm) $('gcrumb').innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>Customers<span>/</span><b>${esc((HC.CUST[custF] || {}).name || 'Every customer')}</b>`;
    const sites = siteAgg();
    $('gr').innerHTML = '<option value="">All</option>' + REGIONS.filter(r => sites.some(x => x.region === r)).map(r => `<option${r === gReg ? ' selected' : ''}>${r}</option>`).join('');
    $('gh').value = gHea;
    /* HUD: the region's machines (the health filter only highlights) */
    const inReg = sites.filter(x => !gReg || x.region === gReg), c = { act: 0, plan: 0, ok: 0, nd: 0 };
    inReg.forEach(x => { for (const k in c) c[k] += x.c[k]; });
    $('hdonut').innerHTML = donut(c, 132);
    const SHORT = { act: 'Act now', plan: 'Plan', ok: 'Healthy', nd: 'No data' };
    $('hleg').innerHTML = ['act', 'plan', 'ok', 'nd'].map(k => `<button type="button" class="${k}" data-gh="${k}" aria-pressed="${gHea === k}" title="${SN[k]}: show only these">${IC[k]}<b>${c[k]}</b><span>${SHORT[k]}</span></button>`).join('');
    const first = inReg.flatMap(x => x.ms).filter(m => m.st === 'act' || m.st === 'plan').sort(byRank).slice(0, 4);
    $('hact').innerHTML = first.map(m => `<li><a href="#m-${esc(m.key)}" class="${m.st}">${IC[m.st]}<b>${esc(nm(m.id))}</b><span>${esc(probTxt(m))}</span><time>${m.svc ? (m.svc.kind === 'now' ? 'now' : esc(win(m).split(' – ').pop())) : ''}</time></a></li>`).join('') || '<li class="none">Nothing to act on</li>';
    $('hsl').innerHTML = sites.map(x => `<button type="button" role="listitem" data-gs="${x.id}" class="${x.worst}${x.dim ? ' dim' : ''}" aria-pressed="${gSel === x.id}"><i></i>${esc(x.short)}<b>${x.n}</b></button>`).join('');
    /* status line */
    const a = S.api, live = Object.values(S.live).filter(m => m.st !== 'nd').length;
    $('glive').innerHTML = `<i class="${a.state === 'ok' || a.state === 'partial' ? 'on' : ''}"></i>${a.state === 'ok' || a.state === 'partial' ? `Live: ${live} reporting` : S.showSample ? 'Sample fleet' : 'Not connected'}<span>${ft(nowD())}</span>`;
    /* globe */
    if (!G) {
      G = HC.globe.mount($('gl'), {
        pad: () => innerWidth >= 900 ? { r: Math.min(360, $('hud').offsetWidth + 40), b: 0 } : { r: 0, b: $('hud').offsetHeight + 12 },
        onSelect: (id, tap) => { gSel = id || ''; if (tap) gHi = ''; siteCard(); homeHud(); }
      });
      G.sites(sites); G.fly(78, 20, 0.9, 0); setTimeout(() => G.fit(sites.filter(x => !x.dim).map(x => x.id), 2200), 120);
      gSig = gReg + '|' + gHea + '|' + custF;
    } else {
      G.sites(sites);
      const sig = gReg + '|' + gHea + '|' + custF;
      if (sig !== gSig) { gSig = sig; const keep = sites.filter(x => !x.dim).map(x => x.id); G.fit(keep.length ? keep : null); }
    }
    siteCard();
  }
  const homeHud = () => document.querySelectorAll('#hsl [data-gs]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.gs === gSel)));
  function siteCard() {
    const box = $('gsite'), x = gSel && siteAgg().find(s => s.id === gSel);
    if (!x) { box.hidden = true; return; }
    const S0 = HC.SITE[x.id];
    box.hidden = false;
    const w = S.wx[x.id];
    box.innerHTML = `<div class="gsh"><div><h2>${esc(S0.name)}</h2><p>${esc(S0.region)}<span>${esc(wxNow(S0))}</span></p>${w ? `<p class="gwx">${esc(wxMore(S0))}</p>` : ''}</div><button type="button" class="gx" data-gx="1" aria-label="Close the site card"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
      <ul class="gml">${x.ms.map(m => `<li class="${m.st}${m.id === gHi ? ' hi' : ''}${gHea && m.st !== gHea ? ' dim' : ''}"><a href="#m-${esc(m.key)}">${IC[m.st]}<b>${nmT(m.id)}</b><span>${esc(m.st === 'act' || m.st === 'plan' ? probTxt(m) : m.st === 'nd' ? 'No data' : m.type)}</span>${ring(m.h, m.st, 34)}</a></li>`).join('')}</ul>`;
  }
  /* Search: sites, cities, regions and machines, one list, arrow keys and Enter */
  let gOpts = [], gIdx = -1;
  function gSearch(q) {
    q = q.trim().toLowerCase();
    const sites = siteAgg(), out = [];
    if (!q) sites.forEach(x => out.push({ k: 'site', id: x.id, t: x.short, s: `${x.n} ${x.n === 1 ? 'machine' : 'machines'}`, st: x.worst }));
    else {
      REGIONS.filter(r => r.toLowerCase().includes(q) && sites.some(x => x.region === r)).forEach(r => out.push({ k: 'region', id: r, t: r, s: 'Region', st: '' }));
      sites.filter(x => (x.short + ' ' + x.name).toLowerCase().includes(q)).forEach(x => out.push({ k: 'site', id: x.id, t: x.short, s: HC.SITE[x.id].name, st: x.worst }));
      sites.flatMap(x => x.ms).filter(m => (m.id + ' ' + nm(m.id)).toLowerCase().includes(q) || String(m.type).toLowerCase().includes(q)).slice(0, 6).forEach(m => out.push({ k: 'machine', id: m.id, t: nm(m.id), s: `${m.type}, ${site(m).short}`, st: m.st }));
    }
    gOpts = out.slice(0, 9); gIdx = gOpts.length ? 0 : -1;
    const l = $('gql');
    l.innerHTML = gOpts.map((o, i) => `<li role="option" id="gqo-${i}" data-gi="${i}" aria-selected="${i === gIdx}"><i class="${o.st}"></i><b>${esc(o.t)}</b><span>${esc(o.s)}</span></li>`).join('') || '<li class="none">No match</li>';
    l.hidden = false; $('gq').setAttribute('aria-expanded', 'true'); $('gq').setAttribute('aria-activedescendant', gIdx >= 0 ? 'gqo-0' : '');
  }
  function gPick(o) {
    if (!o) return;
    $('gql').hidden = true; $('gq').setAttribute('aria-expanded', 'false'); $('gq').value = '';
    if (o.k === 'region') { gReg = o.id; gSel = ''; homeView(); return; }
    if (o.k === 'site') { gSel = o.id; gHi = ''; G.select(o.id); }
    if (o.k === 'machine') { const m = byId(o.id); if (!m) return; gSel = site(m).id; gHi = m.id; G.select(gSel); }
    siteCard(); homeHud();
  }
  $('gq').addEventListener('input', e => gSearch(e.target.value));
  $('gq').addEventListener('focus', e => gSearch(e.target.value));
  $('gq').addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); if (!gOpts.length) return;
      gIdx = (gIdx + (e.key === 'ArrowDown' ? 1 : gOpts.length - 1)) % gOpts.length;
      document.querySelectorAll('#gql [data-gi]').forEach(li => li.setAttribute('aria-selected', String(+li.dataset.gi === gIdx)));
      $('gq').setAttribute('aria-activedescendant', 'gqo-' + gIdx);
    } else if (e.key === 'Enter') { e.preventDefault(); gPick(gOpts[gIdx]); }
    else if (e.key === 'Escape') { $('gql').hidden = true; $('gq').setAttribute('aria-expanded', 'false'); }
  });
  $('gql').addEventListener('pointerdown', e => { const li = e.target.closest('[data-gi]'); if (li) { e.preventDefault(); gPick(gOpts[+li.dataset.gi]); } });
  $('gq').addEventListener('blur', () => setTimeout(() => { $('gql').hidden = true; $('gq').setAttribute('aria-expanded', 'false'); }, 120));
  $('gr').addEventListener('change', e => { gReg = e.target.value; gSel = ''; homeView(); });
  $('gh').addEventListener('change', e => { gHea = e.target.value; homeView(); });
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-gh],[data-gs],[data-gx]'); if (!t) return;
    if (t.dataset.gh) { gHea = gHea === t.dataset.gh ? '' : t.dataset.gh; homeView(); }
    else if (t.dataset.gs) { gSel = t.dataset.gs; gHi = ''; G.select(gSel); siteCard(); homeHud(); }
    else { gSel = ''; gHi = ''; G.select(null); siteCard(); homeHud(); }
  });

  /* ================= COSTS: market-driven prices, recorded costs, and what waiting costs ================= */
  let cr = 90, pk = 'oil', ctab = 'wait';
  const CTABS = [['wait', 'Fix or wait'], ['price', 'Prices'], ['saved', 'Saved']];
  const DAY = 864e5;
  const dLong = s => { if (!s) return '—'; const [y, mo, d] = s.split('-').map(Number); return `${d} ${MO[mo - 1]}${y !== nowD().getFullYear() ? ' ' + y : ''}`; };
  const mLong = s => { if (!s) return '—'; const [y, mo] = s.split('-').map(Number); return `${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][mo - 1]}${y !== nowD().getFullYear() ? ' ' + y : ''}`; };
  /* A done job's real cost of the early fix: what was recorded (parts and labour) plus its days down, else the estimate. */
  const earlyCost = (j, Rt) => Math.round((j.cost > 0 ? j.cost + HC.COST[j.f].downE * Rt.down : HC.COST[j.f].e(Rt)) / 100) * 100;
  /* Expected cost of a repair started w weeks from now: the repair at that week's prices (the market trend), plus the
     chance the problem turns into a breakdown first times the breakdown's cost. The chance grows as the service window
     runs out: p(w) = 1 - exp(-(days / T)^2), T = days to the end of the window. */
  function waitCurve(m, R0, fc) {
    const v = m.svc, T = !v ? 30 : v.kind === 'now' ? 3 : v.pump ? 7 : v.kind === 'days' ? Math.max(3, v.hi) : Math.max(3, v.hi / hpd(m));
    const C = HC.COST[m.f], pts = [], f = HC.clsOf(size(m)).f;
    for (let w = 0; w <= 12; w++) {
      const Rw = Object.assign({}, R0); if (w) for (const it of MK.ITEMS) Rw[it.k] = fc[it.k][7 * w - 1].v * (f[it.k] || 1) * ownF(it.k, code(m));
      const p = 1 - Math.exp(-Math.pow(7 * w / T, 2));
      pts.push({ w, cost: Math.round(((1 - p) * C.e(Rw) + p * C.b(Rw)) / 100) * 100, p });
    }
    return pts;
  }
  /* Machine sizes the viewer has (their own fleet; every size for the admin), biggest open problem first. */
  let ccls = '';
  function classesSeen() {
    const ms = machines().filter(m => HC.CLS[size(m)]), seen = [...new Set(ms.map(size))];
    const need = ms.filter(m => m.st === 'act' || m.st === 'plan').sort(byRank);
    return seen.sort((a, b) => (need.findIndex(m => size(m) === a) + 1 || 99) - (need.findIndex(m => size(m) === b) + 1 || 99));
  }
  /* A price series brought to one machine size; recorded costs shown only for jobs on machines of that size. */
  function seriesFor(k, days, ahead, type) {
    const s = MK.series(k, days, ahead, JN()), f = (HC.clsOf(type).f[k] || 1) * ownF(k, myCode()), sc = p => Object.assign({}, p, { v: p.v * f }, p.lo ? { lo: p.lo * f, hi: p.hi * f } : {});
    return Object.assign({}, s, { hist: s.hist.map(sc), fc: s.fc.map(sc), dots: s.dots.filter(p => { const m = byId(p.m); return m && size(m) === type; }).map(p => Object.assign(sc(p), { cost: p.cost * f })) });
  }
  /* Why prices might move, in plain words, from the last three months of the markets behind them. */
  function priceReasons(nRec) {
    const ch = k => { const x = MK.ready() && MK.status !== 'sample' ? MK.driver(k, 90) : null; return x ? x.pts.at(-1) / x.pts[0] * 100 - 100 : null; };
    const by = v => `${Math.abs(v).toFixed(Math.abs(v) < 10 ? 1 : 0)} %`, b = ch('brent'), r = ch('inr'), o = ch('ore');
    const out = [];
    out.push(['Hydraulic oil', b == null ? 'is refined from crude oil, so it follows crude prices with a delay of a month or two.'
      : Math.abs(b) < 2 ? 'is refined from crude oil, and crude has been steady for three months, so oil changes should cost about the same.'
      : `is refined from crude oil. Crude is ${b < 0 ? 'down' : 'up'} ${by(b)} over three months, so oil changes may get a little ${b < 0 ? 'cheaper' : 'dearer'} over the next month or two.`]);
    out.push(['Pumps, seals and bearings', r == null ? 'are largely imported, so they get dearer when the rupee weakens against the dollar.'
      : Math.abs(r) < 1 ? 'are largely imported, and the rupee has held steady against the dollar, so their prices should hold.'
      : `are largely imported. The rupee has ${r > 0 ? 'weakened' : 'strengthened'} ${by(r)} against the dollar in three months, so they may cost a little ${r > 0 ? 'more' : 'less'}.`]);
    out.push(['Steel parts', o == null ? 'follow the price of steel, which follows iron ore.' : Math.abs(o) < 3 ? 'follow the price of steel, and iron ore has been steady.' : `follow the price of steel. Iron ore is ${o < 0 ? 'down' : 'up'} ${by(o)} in three months.`]);
    out.push(['Labour', 'and local costs rise about 5 % a year.']);
    out.push(['Your own jobs', nRec ? `pull each price towards what you actually paid: ${nRec} recorded ${nRec === 1 ? 'cost' : 'costs'} so far.` : 'will pull each price towards what you actually pay, once a job’s cost is recorded.']);
    return out;
  }
  function costsView() {
    tabBar($('ct'), CTABS, ctab, 'ct'); showPanel($('cp'), ctab); $('cs-bar').hidden = ctab !== 'price';
    document.querySelectorAll('#cs-r [data-cr]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.cr === cr)));
    if (!MK.ready()) { $('cs-s').textContent = 'Loading prices…'; return; }
    if (ctab === 'saved') { savingsView(); return; }
    const cls = classesSeen(); if (!cls.includes(ccls)) ccls = cls[0] || '20 t excavator';
    if (ctab === 'price') { pricesView(cls); return; }
    /* the decision: what fixing now costs against waiting */
    const fc = priceAhead();
    const open = machines().filter(m => (m.st === 'act' || m.st === 'plan') && m.f && HC.COST[m.f] && HC.CLS[size(m)]);
    const rows = open.map(m => { const pts = waitCurve(m, R(m), fc); return { m, pts, extra: pts[4].cost - pts[0].cost }; }).sort((a, b) => b.extra - a.extra);
    const now = r100(rows.reduce((t, x) => t + x.pts[0].cost, 0)), more = r100(rows.reduce((t, x) => t + x.extra, 0));
    $('cs-s').innerHTML = rows.length ? `${rows.length} ${rows.length === 1 ? 'machine needs' : 'machines need'} work. Fixing ${rows.length === 1 ? 'it' : 'them'} now costs about <b>${inr(now)}</b>; waiting four weeks would add about <b>${inr(Math.max(0, more))}</b>, mostly from the risk of a breakdown.`
      : 'No machine needs a repair now, so nothing is waiting.';
    const box = $('waits'), bw = box.clientWidth || 900, n = rows.length, cols = bw < 640 ? 1 : n <= 4 && bw < 1500 ? 2 : Math.min(n, bw < 1500 ? 3 : 4), lines = Math.ceil(n / cols), W = Math.round((bw - 14 * (cols - 1)) / cols) - 36;
    const H = Math.max(96, Math.min(fitMq.matches ? 420 : 190, Math.floor((room($('cp'), 40, 200, 2000, 400 * lines) - 14 * (lines - 1)) / lines) - 104));
    box.style.gridTemplateColumns = `repeat(${cols},minmax(0,1fr))`;
    box.innerHTML = rows.map(({ m, pts, extra }) => `<a class="wc ${m.st}" href="#m-${esc(m.key)}"><span class="wh">${IC[m.st]}<b>${nmT(m.id)}</b><span>${esc(HC.F[m.f].short)}</span></span>
        <span class="wn"><span><em>Fix now</em><b>${inr(pts[0].cost)}</b></span><span><em>Wait 4 weeks</em><b>${inr(pts[4].cost)}</b></span></span>${waitChart(pts, W, H, m.st, true)}</a>`).join('');
  }
  /* Each item's price for the next 84 days, from the market trend: what waitCurve needs. */
  function priceAhead() { const fc = {}; for (const it of MK.ITEMS) fc[it.k] = MK.series(it.k, 2, 84, JN()).fc; return fc; }
  /* Prices for the viewer's machine sizes: six items on the left, the chosen one's trend on the right. */
  function pricesView(cls) {
    $('cs-c').innerHTML = cls.map(t => `<button type="button" data-cc="${esc(t)}" aria-pressed="${t === ccls}" title="${esc(HC.clsOf(t).ex)}">${esc(HC.clsOf(t).name.replace(' excavators', ''))}</button>`).join('');
    $('cs-c').hidden = cls.length < 2;
    $('pcards').innerHTML = MK.ITEMS.map(it => {
      const s = seriesFor(it.k, cr, 30, ccls), h = s.hist.map(p => p.v), v = h.at(-1), f = s.fc[29].v / v * 100 - 100, n = s.dots.length;
      const dir = Math.abs(f) < 1 ? 'steady' : `${f > 0 ? '▲' : '▼'} ${Math.abs(Math.round(f))} % next month`;
      return `<button type="button" class="pc${it.k === pk ? ' on' : ''}" data-pk="${it.k}" aria-pressed="${it.k === pk}"><span class="pn">${esc(it.name)}</span><b>${inr(ownOf(it.k, myCode()) ? Math.round(v) : Math.round(v / 50) * 50)}</b><span class="pd"><em class="fc">${dir}</em></span>${spark(h, s.fc.slice(0, 30).map(p => p.v), 200, 30)}${ownOf(it.k, myCode()) ? '<span class="mine">Your price</span>' : ''}${n ? `<span class="prec">${n} of your jobs</span>` : ''}</button>`;
    }).join('');
    bigChart(pk);
  }
  /* The longer explanations open in a small window, so the page itself stays short. */
  function openInfo(k) {
    const info = MK.info || {}, last = info.last || {}, nRec = new Set(Object.values(MK.ready() ? MK.anchor(JN()) : {}).flatMap(x => x.jobs.map(j => j.id))).size, Rt = R();
    const T = {
      why: ['Why prices might change', () => `<ul class="why">${priceReasons(nRec).map(([a, b]) => `<li><b>${esc(a)}</b> ${esc(b)}</li>`).join('')}</ul>`],
      src: ['Where the prices come from', () => `<p>Prices include parts and labour. Pump and oil prices are checked against Indian supplier listings (December 2026): aftermarket main pumps for 20-tonne excavators (Kawasaki K3V112DTP, as on the JCB JS200 to JS220) at about ₹1,10,000, and hydraulic oil (grade VG 68) at about ₹100–180 a litre in 210-litre barrels. Overhaul, filter, top-up and cooler prices are sample prices until your jobs record real ones.</p>
        <p>Other sizes are scaled from the 20-tonne prices by pump size and oil volume. Each job’s recorded cost moves the price for that size towards what was paid.</p>
        <p class="mut">${MK.status === 'sample' ? 'Market data could not be loaded, so the trend is a sample.' : `The trend ahead comes from public market data (${esc(info.source)}): crude oil to ${esc(dLong(last.brent))}, the rupee to ${esc(dLong(last.inr))}, iron ore to ${esc(mLong(last.ore))}.`}</p>`],
      how: ['How the savings are worked out', () => `<p>From today’s prices for each machine’s size and your downtime cost in <a href="#data">Settings</a>. A job with a recorded cost uses that cost.</p>
        <table class="stack tight"><thead><tr><th>Problem (20-tonne)</th><th>Fixed early</th><th>If it breaks</th></tr></thead><tbody>${Object.keys(HC.COST).map(f => `<tr><td><b>${esc(HC.F[f].short)}</b></td><td>${esc(HC.COST[f].et)}<br><span class="mut">${inr(HC.COST[f].e(Rt))}</span></td><td>${esc(HC.COST[f].bt)}<br><span class="mut">${inr(HC.COST[f].b(Rt))}</span></td></tr>`).join('')}</tbody></table>`]
    }[k];
    if (!T) return;
    $('inf-h').textContent = T[0]; $('inf-b').innerHTML = T[1](); $('inf').showModal();
  }
  $('inf-x').addEventListener('click', () => $('inf').close());
  $('inf').addEventListener('click', e => { if (e.target === $('inf') || e.target.closest('a')) $('inf').close(); });
  /* What the trend says, in one sentence under the chart: where the price is likely heading, when it is lowest, and
     how sure that is (a move smaller than the likely range is called uncertain). */
  function outlook(it, v, f, dt) {
    const n = f.length, at = Math.min(30, n), p30 = f[at - 1], ch = p30.v / v * 100 - 100, lo = f.reduce((a, p) => (p.v < a.v ? p : a)), hi = f.reduce((a, p) => (p.v > a.v ? p : a));
    const r50 = x => Math.round(x / 50) * 50, rng = `likely between ${inr(r50(p30.lo))} and ${inr(r50(p30.hi))}`;
    const unsure = Math.abs(p30.v - v) < (p30.hi - p30.lo) / 4;
    if (Math.abs(ch) < 1) return `<b>Outlook:</b> ${esc(it.name)} is likely to stay about ${inr(r50(p30.v))} for the next ${at} days. No reason to wait.`;
    const down = ch < 0, best = down ? lo : hi;
    return `<b>Outlook:</b> ${esc(it.name)} ${down ? 'might drop' : 'might rise'} to about ${inr(r50(p30.v))} in the next ${at} days (${rng}).`
      + (unsure ? ' The change is small, so it is not certain.' : down ? ` Lowest around ${dt(best.d)}.` : ' Buying sooner is likely cheaper.');
  }
  /* On a machine's page: how the repair's price may move inside its service window, against the risk of waiting. */
  function priceWindow(m) {
    const cs = m.f && HC.COST[m.f], v = m.svc;
    if (!cs || !v || v.pump || !MK.ready() || !HC.CLS[size(m)] || (m.st !== 'plan' && m.st !== 'act')) return '';
    const d1 = v.kind === 'now' ? 3 : v.kind === 'days' ? Math.max(1, Math.round(v.hi)) : Math.max(1, Math.ceil(v.hi / hpd(m)));
    const R0 = R(m), f = HC.clsOf(size(m)).f, at = (d, key) => { const Rw = Object.assign({}, R0); for (const it of MK.ITEMS) { const p = MK.series(it.k, 2, Math.max(1, d), JN()).fc[d - 1]; Rw[it.k] = p[key] * (f[it.k] || 1) * ownF(it.k, code(m)); } return Rw; };
    const now = r100(cs.e(R0)), end = r100(cs.e(at(d1, 'v'))), lo = r100(cs.e(at(d1, 'lo'))), hi = r100(cs.e(at(d1, 'hi')));
    const T = v.kind === 'now' ? 3 : d1, p = 1 - Math.exp(-Math.pow(d1 / T, 2)), risk = r100(p * (cs.b(at(d1, 'v')) - end)), save = now - end;
    const wait = save > risk, endD = fd(addD(d1));
    const ch = save === 0 ? 'about the same' : save > 0 ? `about ${inr(save)} less` : `about ${inr(-save)} more`;
    const pts = waitCurve(m, R0, priceAhead()), cw = $('mp').clientWidth, W = Math.max(280, Math.round(cw < 860 ? (cw || 360) - 40 : (cw - 14) / 2 - 38)), H = room($('mp'), 104, 100, 440, 170);
    return `<div class="two pw2"><section class="box pwin ${wait ? 'ok' : m.st}" aria-labelledby="pw-h"><h2 id="pw-h">Repair now, or wait for a better price?</h2>
      <dl class="pwf"><div><dt>Repair today</dt><dd>${inr(now)}</dd><p>${esc(cs.et)}</p></div>
        <div><dt>If it waits until ${esc(endD)}</dt><dd>${inr(end)}</dd><p>${ch}</p></div>
        <div><dt>Risk of waiting that long</dt><dd>${inr(risk)}</dd><p>about ${Math.round(p * 100)} % chance it breaks first</p></div></dl>
      <p class="pwv"><b>${wait ? 'Worth waiting' : 'Repair early'}.</b> ${save > 0 ? `Waiting might save ${inr(save)} on parts and labour, ${wait ? 'more than' : 'but that is far less than'} the ${inr(risk)} the breakdown risk adds.` : save < 0 ? `Prices are likely to rise by then, and waiting adds ${inr(risk)} of breakdown risk.` : `Prices should hold, and waiting adds ${inr(risk)} of breakdown risk.`}</p></section>
      <section class="box"><h2>What the repair is likely to cost</h2><p class="mut sm">If it starts now, or weeks from now</p><div class="epc">${waitChart(pts, W, H, m.st)}</div></section></div>`;
  }
  /* The expected cost of the repair against the week it starts. */
  function waitChart(pts, W, H, st, bare) {
    const L = 62, Rr = 14, T = 12, B = 24, mx = Math.max(...pts.map(p => p.cost)), X = w => L + w / 12 * (W - L - Rr), Y = v => T + (1 - v / (mx * 1.05)) * (H - T - B);
    const line = pts.map(p => `${X(p.w).toFixed(1)},${Y(p.cost).toFixed(1)}`).join(' '), step = mx > 4e5 ? 2e5 : mx > 15e4 ? 1e5 : mx > 6e4 ? 5e4 : 2e4, ty = []; for (let v = 0; v <= mx; v += step) ty.push(v);
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="Expected cost: ${inr(pts[0].cost)} if repaired now, ${inr(pts[4].cost)} after 4 weeks, ${inr(pts[12].cost)} after 12 weeks">
      ${ty.map(v => `<line x1="${L}" x2="${W - Rr}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="var(--line)"/><text class="ax" x="${L - 7}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${inr(v)}</text>`).join('')}
      <polygon points="${X(0)},${Y(0)} ${line} ${X(12)},${Y(0)}" fill="var(--${st})" opacity=".12"/><polyline points="${line}" fill="none" stroke="var(--${st})" stroke-width="2.4" stroke-linejoin="round"/>
      <circle cx="${X(0)}" cy="${Y(pts[0].cost).toFixed(1)}" r="5.5" fill="var(--ok)" stroke="var(--sf)" stroke-width="2"/>
      ${bare ? '' : `<text class="ax" x="${X(0) + 11}" y="${(Y(pts[0].cost) + 4).toFixed(1)}" style="font-weight:700;fill:var(--ink)">${inr(pts[0].cost)} now</text>`}
      ${[0, 4, 8, 12].map(w => `<text class="ax" x="${X(w).toFixed(1)}" y="${H - 6}" text-anchor="${w === 0 ? 'start' : w === 12 ? 'end' : 'middle'}">${w === 0 ? 'Now' : w + ' weeks'}</text>`).join('')}</svg>`;
  }
  /* The owner's own price: saved for everyone at the company, used in every cost on the site. */
  function ownForm(k, v) {
    const u = U() || {}, o = ownOf(k, myCode()); if (u.role !== 'customer') return o ? '<p class="mut sm">The owner set this price.</p>' : '';
    return `<form class="own-p" data-own="${k}" novalidate><label for="own-v">Your price (₹)<input id="own-v" type="number" min="1" step="any" inputmode="decimal" value="${Math.round(v)}"></label><button class="btn pri" type="submit">Save my price</button>${o ? `<button class="btn" type="button" data-ownx="${k}">Use the market price</button>` : ''}
      <p class="mut sm">${o ? `You set this on ${fd(pd(o.day))}. It has moved with the market since.` : 'Pay something else? Type it here. Every cost on the site follows it, and it keeps moving with the market.'}</p></form>`;
  }
  function bigChart(k) {
    const it = MK.ITEM[k], s = seriesFor(k, cr, Math.min(60, Math.round(cr / 2)), ccls), h = s.hist, f = s.fc, dots = s.dots;
    const a0 = s.anchor.n, all = h.map(p => p.v).concat(h.filter(p => p.lo).flatMap(p => [p.lo, p.hi]), f.map(p => p.hi), f.map(p => p.lo), dots.map(p => p.v));
    const W = Math.max(300, Math.round(($('pbig').clientWidth || 760) - 38)), H = room($('cp'), (a0 ? 262 : 226) + ((U() || {}).role === 'customer' ? 100 : 0), 130, 560, 240), L = 74, Rr = 16, T = 16, B = 28, lo = Math.min(...all) * 0.995, hi = Math.max(...all) * 1.005;
    const d0 = h[0].d, d1 = f.at(-1).d, X = d => L + (d - d0) / (d1 - d0) * (W - L - Rr), Y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
    const step = Math.pow(10, Math.floor(Math.log10((hi - lo) / 3))), ticks = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(v);
    const yt = ticks.length > 6 ? ticks.filter((_, i) => i % 2 === 0) : ticks;
    const dt = d => { const x = new Date(API.now() + d * DAY); return `${x.getDate()} ${MO[x.getMonth()]}`; };
    const xt = [h[0].d, Math.round(h[0].d / 2), 0, f.at(-1).d];
    const bp = h.filter(p => p.est && p.lo).concat(f), b0 = h.filter(p => !p.est).at(-1) || h[0];
    const band = `${X(b0.d).toFixed(1)},${Y(b0.v).toFixed(1)} ` + bp.map(p => `${X(p.d).toFixed(1)},${Y(p.hi).toFixed(1)}`).join(' ') + ' ' + bp.slice().reverse().map(p => `${X(p.d).toFixed(1)},${Y(p.lo).toFixed(1)}`).join(' ');
    const meas = h.filter(p => !p.est), est = h.filter((p, i) => p.est || (h[i + 1] && h[i + 1].est));
    const pl = pts => pts.map(p => `${X(p.d).toFixed(1)},${Y(p.v).toFixed(1)}`).join(' ');
    const a = s.anchor;
    $('pbig').innerHTML = `<div class="pbh"><h3>${esc(it.name)}, ${esc(HC.clsOf(ccls).name)}</h3></div>
      <div class="pbc"><svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(it.name)} price over ${cr} days and its trend ahead" id="pbs">
      ${yt.map(v => `<line x1="${L}" x2="${W - Rr}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="var(--line)"/><text x="${L - 8}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end" class="ax">${inr(v)}</text>`).join('')}
      ${xt.map(d => `<text x="${X(d).toFixed(1)}" y="${H - 8}" text-anchor="middle" class="ax">${d === 0 ? 'Today' : dt(d)}</text>`).join('')}
      <line x1="${X(0).toFixed(1)}" x2="${X(0).toFixed(1)}" y1="${T}" y2="${H - B}" stroke="var(--mut)" stroke-dasharray="2 3"/>
      <polygon points="${band}" fill="var(--lk)" opacity=".13"/>
      <polyline points="${pl(meas)}" fill="none" stroke="var(--lk)" stroke-width="2"/>
      ${est.length > 1 ? `<polyline points="${pl(est)}" fill="none" stroke="var(--lk)" stroke-width="2" stroke-dasharray="1.5 3.5" stroke-linecap="round"/>` : ''}
      <polyline points="${X(0).toFixed(1)},${Y(h.at(-1).v).toFixed(1)} ${pl(f)}" fill="none" stroke="var(--lk)" stroke-width="2" stroke-dasharray="6 4" opacity=".85"/>
      ${dots.map(p => `<g class="pdot"><circle cx="${X(p.d).toFixed(1)}" cy="${Y(p.v).toFixed(1)}" r="5.5" fill="var(--bg)" stroke="var(--acc)" stroke-width="2.4"/><title>${esc(p.id)} on ${esc(p.m)}: ${inr(p.cost)} recorded${p.cost !== Math.round(p.v) ? `, ${inr(p.v)} of it for this item` : ''}</title></g>`).join('')}
      <g id="pbx" hidden><line id="pbl" y1="${T}" y2="${H - B}" stroke="var(--ink)" stroke-width="1"/><circle id="pbd" r="4" fill="var(--lk)" stroke="var(--bg)" stroke-width="2"/></g>
      <rect x="${L}" y="${T}" width="${W - L - Rr}" height="${H - T - B}" fill="transparent" id="pbr"/></svg><div class="ptip" id="ptip" hidden></div></div>
      <p class="lgnd pl"><span><i class="ln s"></i>price</span><span><i class="ln d"></i>likely ahead</span><span><i class="ln b"></i>likely range</span><span><i class="dt"></i>what you paid on a job</span></p>
      <p class="pout">${outlook(it, h.at(-1).v, f, dt)}</p>
      ${a.n && !ownOf(k, myCode()) ? `<p class="sm">Your recorded costs put this price <b>${a.ratio >= 1 ? Math.round((a.ratio - 1) * 100) + ' % above' : Math.round((1 - a.ratio) * 100) + ' % below'}</b> the typical price (${a.n} ${a.n === 1 ? 'job' : 'jobs'}). Each recorded job moves it closer to what you pay.</p>` : ''}${ownForm(k, h.at(-1).v)}`;
    const svg = $('pbs'), pts = h.concat(f), tip = $('ptip');
    $('pbr').addEventListener('pointermove', e => {
      const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W, d = Math.round(d0 + (x - L) / (W - L - Rr) * (d1 - d0));
      const p = pts.find(q => q.d === d) || pts.reduce((a2, b2) => Math.abs(b2.d - d) < Math.abs(a2.d - d) ? b2 : a2);
      $('pbx').hidden = false; $('pbl').setAttribute('x1', X(p.d)); $('pbl').setAttribute('x2', X(p.d)); $('pbd').setAttribute('cx', X(p.d)); $('pbd').setAttribute('cy', Y(p.v));
      tip.hidden = false; tip.innerHTML = `<b>${inr(p.v)}</b><span>${p.d === 0 ? 'Today' : dt(p.d)}${p.d > 0 ? ', trend' : p.est ? ', estimated' : ''}</span>${p.lo ? `<span>${inr(p.lo)} to ${inr(p.hi)}</span>` : ''}`;
      const px = X(p.d) / W * r.width; tip.style.left = Math.min(r.width - 150, Math.max(0, px + 12)) + 'px'; tip.style.top = (Y(p.v) / H * r.height - 10) + 'px';
    });
    $('pbr').addEventListener('pointerleave', () => { $('pbx').hidden = true; tip.hidden = true; });
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-cr],[data-pk],[data-cc]'); if (!b) return;
    if (b.dataset.cr) cr = +b.dataset.cr; else if (b.dataset.cc) ccls = b.dataset.cc; else pk = b.dataset.pk;
    costsView();
  });

  /* ================= CUSTOMERS: the admin's home ================= */
  /* One card per customer: their fleet's health, what to act on first, their sites. A card opens that customer's
     globe (#c-sem); the lab rig has its own card and page (#rig). */
  let cuq = '';
  const RIG = 'hicore-node-1';   /* the water loop on the bench is Excavator 1 */
  function custStats(ms) {
    const c = { act: 0, plan: 0, ok: 0, nd: 0 }; ms.forEach(m => c[m.st]++);
    const withHi = ms.filter(m => Array.isArray(m.hi) && m.hi.length >= 30);
    const trend = withHi.length ? Array.from({ length: 30 }, (_, i) => withHi.reduce((t, m) => t + m.hi[m.hi.length - 30 + i], 0) / withHi.length) : null;
    return { c, worst: worstOf(c), trend };
  }
  function rigStatusLine(r) {
    if (!r) return S.api.state === 'paused'
      ? { st: 'nd', big: 'Cloud disconnected', sub: 'An operator connects the HICORE cloud from the cloud data flow page. Then the rig’s readings show here.' }
      : S.api.state === 'connecting' ? { st: 'nd', big: 'Connecting…', sub: 'Asking the HICORE cloud for the rig.' }
      : { st: 'nd', big: 'Not connected', sub: 'The dashboard has no answer from the HICORE cloud for the rig.' };
    if (r.linkOff) return S.api.state === 'paused' || /disconnected/.test(r.reason || '')
      ? { st: 'nd', big: 'Cloud disconnected', sub: 'An operator connects the HICORE cloud from the cloud data flow page. Then the rig’s readings show here.' }
      : { st: 'nd', big: 'Not connected', sub: r.reason || '' };
    if (r.learning) return { st: 'ok', big: 'Learning its normal', sub: `${Math.floor((r.learning.hours_done || 0) * 60)} of ${Math.round((r.learning.hours_needed || 0) * 60)} minutes of pumping learned` };
    if (r.last == null) return { st: 'nd', big: 'No readings yet', sub: 'The rig hasn’t sent a frame to the cloud yet.' };
    if (r.node) { const w = HC.node.words(r); return { st: r.st, big: r.st === 'nd' ? `No data since ${since(r.last)}` : SN[r.st], sub: r.st === 'nd' ? 'It is Excavator 1. Its saved readings and last forecast are on its page.' : [w.big, w.sub].filter(Boolean).join('. ').replace('..', '.') }; }
    const p = r.rigPred, e = p && (r.rigEv || [])[0];
    return { st: r.st, big: r.st === 'ok' && p ? 'Watching' : SN[r.st], sub: p ? ((r.rigFaults || []).length > 1 ? r.rigFaults.map((f, i) => (i ? f.label.toLowerCase() : f.label)).join(' + ') : p.label) + (e ? `: ${evTxt(e)}.` : '.') : r.sensor ? `${r.sensor} sensor: no reading. Check its wiring.` : r.note || 'Every reading is within its own normal.' };
  }
  function customersView() {
    const all = machines(), custs = HC.CUSTOMERS.filter(c => c.code !== 'HCL'), q = cuq.trim().toLowerCase();
    const tot = { act: 0, plan: 0, ok: 0, nd: 0 }; all.filter(m => code(m) !== 'HCL').forEach(m => tot[m.st]++);
    const n = tot.act + tot.plan + tot.ok + tot.nd, rg = rigStatusLine(S.live[RIG]);
    $('cu-s').textContent = `${n} machines · ${tot.act} act now · ${tot.plan} plan service`;
    const cards = custs.map((c, i) => {
      const ms = all.filter(m => code(m) === c.code).sort(byRank), sites = [...new Set(ms.map(m => m.s))].map(id => HC.SITE[id]).filter(Boolean);
      const hit = !q || (c.name + ' ' + c.code).toLowerCase().includes(q) || sites.some(x => (x.short + ' ' + x.name).toLowerCase().includes(q)) || ms.some(m => (m.id + ' ' + nm(m.id)).toLowerCase().includes(q));
      if (!hit) return '';
      const st = custStats(ms), top = ms.filter(m => m.st === 'act' || m.st === 'plan').slice(0, 3), alertsNew = alerts().filter(a => code(a.m) === c.code && a.s === 'new').length;
      return `<article class="cuc ${st.worst}" style="--i:${i}" data-cu="${c.code}">
        <div class="cuh"><span class="cuk">${esc(c.code)}</span><div><h2><a href="#c-${c.code.toLowerCase()}">${esc(c.name)}</a></h2><p class="mut sm">${sites.map(x => esc(x.short)).join(', ')}</p></div></div>
        <div class="cub"><div class="donut">${donut(st.c, 104)}</div><div class="cul">${['act', 'plan', 'ok', 'nd'].map(k => `<span class="${k}">${IC[k]}<b>${st.c[k]}</b>${SN[k]}</span>`).join('')}</div></div>
        <div class="cut"><h3>Act first</h3>${top.length ? `<ol>${top.map(m => `<li><a class="${m.st}" href="#m-${esc(m.key)}">${IC[m.st]}<b>${esc(nm(m.id))}</b><span>${esc(probTxt(m))}</span><time>${m.svc ? esc(m.svc.kind === 'now' ? 'now' : win(m).split(' – ').pop().replace(/^\w+ /, '')) : ''}</time></a></li>`).join('')}</ol>` : '<p class="mut sm">Nothing to act on.</p>'}</div>
        
        <div class="acts"><a class="btn pri" href="#c-${c.code.toLowerCase()}">Open fleet</a><button class="btn" type="button" data-cua="${c.code}">Alerts${alertsNew ? ` <span class="ct">${alertsNew}</span>` : ''}</button></div>
      </article>`;
    }).join('');
    const r = S.live[RIG], showRig = !q || 'hicore lab rig excavator 1 test'.includes(q);
    const rigCard = showRig ? `<article class="cuc rigc ${rg.st}" data-cu="HCL">
        <div class="cuh"><span class="cuk">HCL</span><div><h2><a href="#rig">HICORE lab rig</a></h2><p class="mut sm">Water loop on the lab bench: Excavator 1</p></div></div>
        <div class="rgs"><span class="chip ${rg.st}">${IC[rg.st]}${esc(rg.big)}</span><p class="sm">${esc(rg.sub)}</p></div>
        <dl class="rgf"><div><dt>Last reading</dt><dd>${r && !r.linkOff && r.last != null ? esc(ago(r.last)) : '—'}</dd></div><div><dt>Oil flow</dt><dd>${r && r.row && r.row.flow_lpm != null ? num(r.row.flow_lpm, 0) + ' L/min' : '—'}</dd></div><div><dt>Oil temperature</dt><dd>${r && r.row && r.row.oil_temp_c != null ? num(r.row.oil_temp_c, 0) + ' °C' : '—'}</dd></div></dl>
        <div class="acts"><a class="btn pri" href="#rig">Open the rig</a><a class="btn" href="/bridge.html" target="_blank" rel="noopener">Connect board</a></div>
      </article>` : '';
    const hits = q ? all.filter(m => (m.id + ' ' + nm(m.id)).toLowerCase().includes(q)).slice(0, 8) : [];
    $('cug').html = (cards + rigCard) || (hits.length ? '' : '<p class="empty">No customer, site or machine matches.</p>');
    $('cum').innerHTML = hits.length ? `<ul class="gml">${hits.map(m => `<li class="${m.st}"><a href="#m-${esc(m.key)}">${IC[m.st]}<b>${esc(nm(m.id))}</b><span>${esc(custOf(m).name)} · ${esc(site(m).short)}</span>${ring(m.h, m.st, 34)}</a></li>`).join('')}</ul>` : '';
  }
  $('cuq').addEventListener('input', e => { cuq = e.target.value; customersView(); });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-cut],[data-cua]'); if (!b) return;
    custF = b.dataset.cut || b.dataset.cua; siteF = ''; filt = '';
    location.hash = b.dataset.cut ? '#today' : '#alerts';
  });

  /* ================= LAB RIG: live readings, the rig's own model, and a Simulated mode ================= */
  /* The rig is a water loop, so its readings are water readings under their own names, and the cloud judges it with
     its own model (cloud/lambdas/rig): it learns the rig's normal in its first 5 minutes of pumping, flags a
     reading that leaves it within seconds, names the fault with a classifier trained on synthesised rig data, and says
     what it would lead to. Live = the cloud's answer for the real rig. Simulated = a simulated rig, started from the
     real rig's own normal when the cloud has one, judged in this browser by the same model code (js/rig-model.js,
     a line-by-line port of the cloud's, with the classifier from js/rig-trained.js): pick a fault and watch it graded. */
  const RM = () => HC.RigModel;
  /* [key, label, unit, decimals, tag, source]; keys are the model's: q flow, p outlet pressure (kPa), i inlet pressure
     (kPa), v vibration, l level, u turbidity, k flicker, t temperature, d pump setting */
  const RIGF = [
    ['t', 'Water temperature', '°C', 1, '', 'DS18B20 probe in the jar'],
    ['q', 'Flow', 'L/min', 2, '', 'YF-S201 flow sensor'],
    ['l', 'Tank level', '%', 0, 'calculated', 'from the ultrasonic echo'],
    ['v', 'Pump vibration', 'mm/s', 2, 'calculated', 'RMS from the ADXL345 on the pump'],
    ['u', 'Turbidity', '% light lost', 1, 'calculated', 'laser light against clean water'],
    ['k', 'Bubble flicker', '%', 1, 'calculated', 'the light sensor, second to second'],
    ['i', 'Inlet pressure', 'kPa', 2, 'synthesised', 'water standing above the pump'],
    ['p', 'Outlet pressure', 'kPa', 2, 'synthesised', 'the pump’s curve at this flow'],
    ['d', 'Pump', '% on', 0, '', 'the relay on the HICORE unit']
  ];
  const RIGK = Object.fromEntries(RIGF.map(f => [f[0], f]));
  const FIELD = { q: 'oil_flow_lpm', v: 'pump_vibration_rms_mm_s', l: 'oil_level_pct', u: 'rig_turbidity_pct', k: 'rig_flicker_pct', t: 'oil_temperature_c', d: 'rig_pump_duty_pct' };
  const RFAULTS = [   /* [class, button, what to do on the real rig, sev, ramp seconds] */
    ['heat', 'Hot water', 'pour a glass of hot water into the jar', 0.6, 20],
    ['restriction', 'Pinch the hose', 'pinch the hose between the pump and the flow sensor, never after the light cell', 0.6, 10],
    ['aeration', 'Air in the pump', 'let the return hose splash into the water', 0.6, 10],
    ['contam', 'Dirty water', 'stir in a pinch of soil or a few drops of milk', 0.5, 20],
    ['low_level', 'Low water', 'take out about a third of the water', 0.5, 30],
    ['pump', 'Pump shaking', 'loosen the pump’s strap', 0.6, 10]];
  const STAGE_CHIP = { learning: 'nd', ok: 'ok', watch: 'plan', plan: 'plan', act: 'act' };
  /* One rig reading against its normal: "flow 1.20 L/min against 3.02 normal". Clear water can read a hair below zero. */
  const evTxt = e => { const dp = e.unit === 'L/min' || e.unit === 'mm/s' ? 2 : 1, z = v => (e.unit === '%' ? Math.max(0, v) : v); return `${e.name.replace(' (synthesised)', '')} ${num0(z(e.value), dp)} ${e.unit} against ${num0(z(e.normal), dp)} normal`; };
  const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
  const num0 = (v, dp) => num(typeof v === 'number' && Math.abs(v) < 0.5 * Math.pow(10, -dp) ? 0 : v, dp);   /* never "-0.0" */
  const utcLocal = s => { const d = new Date(String(s).length <= 16 ? s + ':00Z' : s); return isFinite(d) ? d : null; };
  const whenLocal = s => { const d = utcLocal(s); return d ? (dayIdx(d) === 0 ? ft(d) : `${fd(d)}, ${ft(d)}`) : String(s); };
  const secs = s => (s < 90 ? `${Math.round(s)} s` : `${Math.round(s / 60)} min`);
  const RS = { mode: 'live', st: null, sim: null, on: {}, t0: 0, n: 0, timer: 0, speed: 5, base: null, from: '' };      /* on: the faults made, each with the second it was made */
  let rsig = 'q';

  /* The rig's normal to start a simulation from: the cloud's, if the real rig has learned one. */
  function simBase() {
    const m = S.live[RIG], P = RM().P, n = m && m.normal, r = m && m.readings;
    const ok = n && typeof n.oil_flow_lpm === 'number' && typeof n.oil_temperature_c === 'number';
    const d = ok && r && typeof r.rig_pump_duty_pct === 'number' && r.rig_pump_duty_pct > 0 ? r.rig_pump_duty_pct : 100;
    if (ok) return { from: 'the real rig’s own normal (from the cloud)', duty: d, q: n.oil_flow_lpm, t: n.oil_temperature_c,
      l: typeof n.oil_level_pct === 'number' ? n.oil_level_pct : 85, k: typeof n.rig_flicker_pct === 'number' ? n.rig_flicker_pct : 0.6,
      v: typeof n.pump_vibration_rms_mm_s === 'number' ? n.pump_vibration_rms_mm_s : P.vibAt(d), u: 0 };
    return { from: 'a typical rig’s normal (the real rig hasn’t learned its own yet)', duty: 100, q: 6.0, t: 26, l: 85, k: 0.6, v: P.vibAt(100), u: 0 };
  }
  function simStart() {
    const b = RS.base = simBase();
    RS.st = RM().learnedFrom(b); RS.st.trained = HC.RIG_TRAINED;
    RS.sim = new (RM().Synth)({ duty: b.duty, q: b.q, t: b.t, level: b.l, flick: b.k, vib: b.v, seed: (Date.now() % 100000) + 1 });
    RS.on = {}; RS.n = 0; RS.t0 = Date.now(); RS.from = b.from;
    for (let i = 0; i < 12; i++) simStep();      /* a minute of normal running to start from */
    clearInterval(RS.timer); RS.timer = setInterval(() => { simStep(); if (document.querySelector('.view.on[data-v=rig]')) rigView(); }, 5000 / RS.speed);
  }
  function simStep() {
    const kinds = {};
    for (const [k, , , sev, ramp] of RFAULTS) if (k in RS.on) kinds[k] = sev * Math.min(1, (RS.n * 5 - RS.on[k] + 5) / ramp);
    const fr = RS.sim.frame(kinds);
    fr.ts = new Date(RS.t0 + RS.n * 5000).toISOString().slice(0, 19) + 'Z'; fr.op_hours = RS.n * 5 / 3600;
    RM().step(RS.st, [fr], HC.RIG_TRAINED); RS.n++; RS.last = fr;
  }
  function simStop() { clearInterval(RS.timer); RS.timer = 0; }

  /* One view of the rig, from the cloud (live) or the simulation. */
  function rigLive() {
    const m = S.live[RIG] || null, has = m && !m.linkOff && m.readings && Object.keys(m.readings).length;
    if (!has || m.node) return { src: 'live', none: true, m };
    const rd = m.readings, nm = m.normal || {}, g = m.rig || {}, c = m.calc || {};
    const R = { d: rd.rig_pump_duty_pct, i: typeof rd.pump_inlet_pressure_bar_g === 'number' ? rd.pump_inlet_pressure_bar_g * 100 : c.pressure_in_kpa, p: typeof rd.pump_outlet_pressure_bar_g === 'number' ? rd.pump_outlet_pressure_bar_g * 100 : c.pressure_out_kpa };
    const N = { p: typeof nm.pump_outlet_pressure_bar_g === 'number' ? nm.pump_outlet_pressure_bar_g * 100 : null };
    for (const k in FIELD) { if (R[k] == null) R[k] = rd[FIELD[k]]; if (k !== 'd') N[k] = nm[FIELD[k]]; }
    const stage = m.rigStage || (m.learning ? 'learning' : m.st === 'ok' && g.open ? 'watch' : m.st === 'nd' ? 'ok' : m.st);
    return { src: 'live', m, stage, health: m.h, note: m.note, pred: m.rigPred || null, faults: m.rigFaults || [], ev: m.rigEv || [], R, N, recent: (g.recent || []).filter(x => x && x.ts),
      episodes: g.episodes || [], events: g.events || [], learning: m.learning, band: g.band_now, bands: g.bands_learned || [], scaled: g.scaled,
      model: 'The rig’s model', classifier: g.classifier, last: m.last, calc: c, open: g.open, state: rd.rig_pump_duty_pct > 0 ? 'running' : 'off' };
  }
  function rigSim() {
    const a = RM().assess(RS.st), x = a.last || {}, nm = a.normal || {}, P = RM().P;
    const R = { q: x.q, p: x.p, v: x.v, l: x.l, u: x.u, k: x.k, t: x.t, d: x.d, i: RS.last ? RS.last.pump_inlet_pressure_bar_g * 100 : null };
    const N = { q: nm.q, p: nm.p, v: nm.v, l: nm.l, u: nm.u, k: nm.k, t: nm.t };
    const pr = x.d ? P.pressure(x.d, x.q, x.l, x.t, x.k, nm.k) : null;
    const calc = x.t != null ? { density_kg_m3: P.rho(x.t), viscosity_mpa_s: P.visc(x.t), clarity: x.u >= P.TURBID_PCT ? 'turbid' : 'clear', head_m: pr ? pr[2] : null, power_w: pr && x.q ? (pr[1] - pr[0]) * 1e5 * x.q / 60000 : null } : {};
    return { src: 'sim', stage: a.stage, health: a.health, note: a.note, pred: a.prediction, faults: a.faults, ev: a.evidence, R, N, recent: RS.st.recent.slice(-72),
      episodes: RS.st.episodes, events: RS.st.events, learning: null, band: nm.band, bands: Object.keys(RS.st.base), model: 'The rig’s model, in this browser',
      classifier: HC.RIG_TRAINED, calc, open: RS.st.open, state: 'running', simMin: RS.n * 5 };
  }

  let rtab = 'chart';
  const RTABS = [['chart', 'Frame by frame'], ['eps', 'Episodes'], ['meas', 'What it measures'], ['how', 'How it decides']];
  const FLOW_URL = 'https://hicore-flow.vercel.app/';
  const rigHead = (sim, tag, st) => `<div class="mxh"><a class="back" href="#home" aria-label="Customers">&larr;</a><div><h1>HICORE lab rig ${tag}</h1><p class="mut sm">A water loop on the bench: Excavator 1</p></div>
      <div class="seg sm3 rms" role="group" aria-label="What to show"><button type="button" data-rmode="live" aria-pressed="${!sim}">Live rig</button><button type="button" data-rmode="sim" aria-pressed="${!!sim}">Simulated</button></div>${chip(st)}</div>`;
  /* The rig on one screen: the water loop with every live reading written where it is measured, the verdict beside it,
     and the frames, episodes and explanations in tabs under them. On phones the loop becomes tiles. */
  function rigView() {
    const sim = RS.mode === 'sim' && RM() && HC.RIG_TRAINED;
    const V = sim ? rigSim() : rigLive();
    tabBar($('rt-t'), RTABS, rtab, 'rt'); showPanel($('rp'), rtab);
    $('rsim').hidden = !sim;
    if (sim) $('rsim').innerHTML = `<div class="rfaults" role="group" aria-label="Make a fault, or several at once">${RFAULTS.map(([k, l, how]) => `<button type="button" class="btn${k in RS.on ? ' on' : ''}" data-rfault="${k}" aria-pressed="${k in RS.on}" title="On the real rig: ${esc(how)}">${esc(l)}</button>`).join('')}
        <button type="button" class="btn ghost-x" data-rfault=""${Object.keys(RS.on).length ? '' : ' disabled'}>Undo all</button></div>
        <div class="rsrow"><label class="sm">Speed <select id="rspd">${[1, 5, 10].map(x => `<option value="${x}"${x === RS.speed ? ' selected' : ''}>${x === 1 ? 'real time' : x + '×'}</option>`).join('')}</select></label>
        <button type="button" class="btn" id="rs-r">Start again</button></div>`;
    if (V.none) return rigEmpty(V.m);
    const stage = V.stage, st = STAGE_CHIP[stage] || 'nd', p = V.pred, many = stage !== 'ok' && V.faults.length > 1 ? V.faults : null;
    $('rh').innerHTML = rigHead(sim, sim ? '<span class="src sample">Simulated</span>' : `<span class="src live">Live</span>${p && p.practice && stage !== 'ok' ? ' <span class="src sample">Practice fault</span>' : ''}`, st);
    const big = stage === 'learning' ? 'Learning this rig’s normal' : stage === 'ok' ? 'Working normally' : many ? `${['', '', 'Two', 'Three', 'Four', 'Five', 'Six'][many.length]} faults at once: ${stage === 'act' ? 'act now' : stage === 'plan' ? 'plan a service' : 'watching'}`
      : stage === 'watch' ? `Something is off: ${p ? p.label.toLowerCase() : 'watching'}`
      : stage === 'plan' ? `${p ? p.label : 'A fault'}: plan a service` : `${p ? p.label : 'A fault'}: act now`;
    const flist = many ? `<ul class="rfl">${many.map(f => `<li><i class="d ${STAGE_CHIP[f.stage] || 'nd'}"></i><b>${esc(f.label)}</b><span>${f.stage === 'act' ? 'act now' : f.stage === 'plan' ? 'plan a service' : 'watching'}, ${secs(f.secs)}</span></li>`).join('')}</ul>` : '';
    const sub = p && stage !== 'ok' && stage !== 'learning' ? cap(V.ev.slice(0, 2).map(evTxt).join(', ')) + (p.secs ? `, for ${secs(p.secs)}.` : '.') : stage === 'ok' ? 'Every reading is within this rig’s own normal for its pump setting.' : V.note || '';
    const lr = V.learning, ld = lr ? (lr.seconds_done != null ? lr.seconds_done : (lr.hours_done || 0) * 3600) : 0, ln = lr ? (lr.seconds_needed != null ? lr.seconds_needed : (lr.hours_needed || 0) * 3600) : 300;
    const lp = lr ? Math.min(100, 100 * ld / (ln || 300)) : 0, on = p && stage !== 'ok';
    const figs = `<dl class="a3"><div class="ah"><dt>${lr ? 'Learned' : 'Health'}</dt><dd>${lr ? ring(Math.round(lp), 'nd', 70).replace(/>\d+<\/text>/, `>${Math.round(lp)}%</text>`) : ring(V.health, st, 70)}</dd></div>
      <div><dt>${lr ? 'Time pumping' : 'Time to failure'}</dt><dd class="sm2">${lr ? `${Math.floor(ld / 60)}:${String(Math.round(ld % 60)).padStart(2, '0')}<small> of 5:00</small>` : !on ? 'None' : p.eta_s === 0 ? 'Now' : p.eta_s != null ? `about ${secs(p.eta_s)}` : 'Not growing'}</dd><p>${lr ? 'it judges nothing until then' : !on ? 'nothing is growing' : p.eta_s ? 'of running, at this rate' : p.eta_s === 0 ? 'it is at the failure level' : 'it holds steady'}</p></div>
      <div><dt>${on && p.conf != null && p.cls !== 'dry_run' ? 'How sure' : 'Pump'}</dt><dd class="sm2">${on && p.conf != null && p.cls !== 'dry_run' ? Math.round(p.conf * 100) + ' %' : V.R.d ? (V.R.d >= 99.5 ? 'On' : Math.round(V.R.d) + ' %') : 'Off'}</dd><p>${on && p.conf != null && p.cls !== 'dry_run' ? many ? 'of the most urgent one' : 'that it is this fault' : V.scaled ? 'worked out from the pump’s physics' : V.R.d >= 99.5 || !V.R.d ? 'switched on the HICORE unit' : 'its setting'}</p></div></dl>`;
    const prac = on && p.practice, nx = on ? `<p class="rnx">${prac ? '<b>Practice:</b> a knob on the box makes this fault. It is never held against the rig. ' : ''}<b>${many ? 'What the most urgent one leads to:' : 'What it leads to:'}</b> ${esc(p.next)}</p>` : !sim && V.m.sensor ? `<p class="rnx"><b>${esc(V.m.sensor)} sensor: no reading.</b> ${esc(V.m.sensorWhy)}</p>` : '';
    const offNow = V.recent.length ? V.recent[V.recent.length - 1].off || [] : [], offS = new Set(offNow);
    $('rgm').innerHTML = `<section class="lpb rgl" aria-label="Live readings">${HC.loop.rig({ r: V.R, n: V.N, off: offNow, run: V.R.d > 0 })}<div class="rtiles">${rigTiles(V, offS, lr)}</div>
        <p class="cap">${sim ? `${RFAULTS.filter(f => f[0] in RS.on).map(f => `${esc(f[1])}, made ${secs(RS.n * 5 - RS.on[f[0]])} ago. `).join('')}Rig time ${Math.floor(V.simMin / 60)}:${String(V.simMin % 60).padStart(2, '0')}, ${RS.speed === 1 ? 'real time' : RS.speed + '× faster'}` : `Last reading ${ago(V.last)}`}</p></section>
      <section class="ans ${st}"><div><p class="big">${esc(big)}</p>${flist || `<p class="asub">${esc(sub)}</p>`}</div>${figs}${nx}${sim ? '' : `<div class="acts"><a class="btn" href="${FLOW_URL}bridge.html" target="_blank" rel="noopener">Connect board</a><a class="btn" href="${FLOW_URL}#train" target="_blank" rel="noopener">Train the model</a></div>`}</section>`;
    if (rtab === 'chart') $('rmodel').innerHTML = rigChart(V);
    else if (rtab === 'eps') $('reps').innerHTML = rigEpisodes(V);
  }
  /* The same readings as tiles, for phones, where the loop's text would be too small to read. */
  const rigTiles = (V, off, lr) => RIGF.map(([k, l, u, dp, tg, src]) => {
    const v = k === 'u' && V.R[k] < 0 ? 0 : V.R[k], n = V.N[k], clar = k === 'u' && typeof v === 'number' ? `<i class="cl ${v >= 10 ? 'turbid' : 'clear'}">${v >= 10 ? 'Turbid' : 'Clear'}</i>` : '';
    return `<div class="rt${off.has(k) ? ' off' : ''}${tg === 'synthesised' ? ' syn' : ''}"><span class="rtl">${esc(l)}${clar}</span><b>${typeof v === 'number' ? num0(v, dp) : '—'}<small>${esc(u)}</small></b><span class="rtn">${typeof n === 'number' ? `normal ${num0(n, dp)}` : k === 'd' ? 'the relay on the HICORE unit' : lr ? 'learning' : esc(src)}${tg === 'synthesised' ? ' · worked out' : ''}</span></div>`;
  }).join('');
  function rigEmpty(m) {
    const rg = rigStatusLine(m);
    $('rh').innerHTML = rigHead(false, m && !m.linkOff ? `<span class="src live${m.st === 'nd' ? ' off' : ''}">${esc(m.tag)}</span>` : '<span class="src live off">Not connected</span>', m ? m.st : 'nd');
    $('rgm').innerHTML = `<section class="lpb rgl idle" aria-label="The rig’s water loop">${HC.loop.rig({ r: {}, n: {}, off: [], run: false })}</section>
      <section class="ans ${rg.st}"><div><p class="big">${esc(rg.big)}</p><p class="asub">${esc(rg.sub)}</p></div><div class="acts"><a class="btn pri" href="#m-${RIG}">Open its live readings</a><a class="btn" href="#rig3d">See it in 3D</a><button class="btn" type="button" data-rmode="sim">Show a simulated fault</button><a class="btn" href="/bridge.html" target="_blank" rel="noopener">Connect board</a></div></section>`;
    $('rmodel').innerHTML = `<p class="empty">Press Simulated to see a fault develop frame by frame. The live rig’s own charts are on <a href="#m-${RIG}">its page</a>.</p>`; $('reps').innerHTML = '<p class="empty">No episodes yet.</p>';
  }
  function rigChart(V) {
    const rec = V.recent, W = Math.max(300, ($('rmodel').clientWidth || 760) - 38), f = RIGK[rsig];
    const chips = RIGF.filter(([k]) => k !== 'd' && k !== 'i').map(([k, l]) => `<button type="button" data-rsig="${k}" aria-pressed="${k === rsig}">${esc(l)}</button>`).join('');
    let svg = '<p class="mut sm">No frames judged yet.</p>';
    if (rec.length > 1) {
      const H = room($('rp'), 80, 80, 320, 190), L = 54, Rr = 12, T = 8, B = 22, vals = [], n = rec.length;
      rec.forEach(x => { if (typeof x[rsig] === 'number') vals.push(x[rsig]); if (x.n && typeof x.n[rsig] === 'number') vals.push(x.n[rsig]); });
      if (vals.length) {
        const lo0 = Math.min(...vals), hi0 = Math.max(...vals), pad = Math.max((hi0 - lo0) * 0.15, Math.abs(hi0) * 0.03, 0.1);
        const lo = lo0 - pad, hi = hi0 + pad, X = i => L + (i + 0.5) / n * (W - L - Rr), Y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B), bw = (W - L - Rr) / n;
        let s = rec.map((x, i) => (x.off || []).length ? `<rect x="${(X(i) - bw / 2).toFixed(1)}" y="${T}" width="${(bw + 0.5).toFixed(1)}" height="${H - T - B}" fill="var(--${(x.off || []).includes(rsig) ? 'act' : 'plan'})" opacity="${(x.off || []).includes(rsig) ? 0.2 : 0.1}"/>` : '').join('');
        [lo + (hi - lo) * 0.15, (lo + hi) / 2, hi - (hi - lo) * 0.15].forEach(v => { s += `<line x1="${L}" x2="${W - Rr}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="var(--line)"/><text class="ax" x="${L - 6}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${num(v, f[3])}</text>`; });
        const line = (get, attrs) => { let d = '', pen = false; rec.forEach((x, i) => { const v = get(x); if (typeof v !== 'number') { pen = false; return; } d += (pen ? 'L' : 'M') + X(i).toFixed(1) + ',' + Y(v).toFixed(1); pen = true; }); return d ? `<path d="${d}" fill="none" ${attrs}/>` : ''; };
        s += line(x => x.n && x.n[rsig], 'stroke="var(--ok)" stroke-dasharray="6 4" stroke-width="1.6"');
        s += line(x => x[rsig], 'stroke="var(--lk)" stroke-width="2" stroke-linejoin="round"');
        const t0 = Date.parse(rec[0].ts), lab = i => { const d = (Date.parse(rec[i].ts) - t0) / 1000; return V.src === 'sim' ? `${Math.floor(d / 60)}:${String(Math.round(d % 60)).padStart(2, '0')}` : ft(new Date(rec[i].ts)); };
        [[0, 'start'], [Math.floor(n / 2), 'middle'], [n - 1, 'end']].forEach(([i, an]) => { s += `<text class="ax" x="${(an === 'start' ? L : an === 'end' ? W - Rr : X(i)).toFixed(1)}" y="${H - 5}" text-anchor="${an}">${lab(i)}</text>`; });
        svg = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="${esc(f[1])} frame by frame against the rig’s normal; frames with a reading off are shaded">${s}</svg>`;
      }
    }
    return `<div class="rcb"><div class="seg sm3" role="group" aria-label="Reading to show">${chips}</div><p class="lgnd"><span><i class="ln s"></i>${esc(f[1].toLowerCase())}</span><span><i class="ln n"></i>its normal</span><span><i class="bx act"></i>off</span><span><i class="bx plan"></i>another reading off</span></p></div>
      <div class="rch">${svg}</div>`;
  }
  function rigEpisodes(V) {
    const eps = (V.episodes || []).slice(-8).reverse(), INFO = RM() ? RM().INFO : {};
    const EV = { dry_run: x => `The dry-run guard stopped the pump at ${whenLocal(x.start)}${x.end ? `, running again at ${whenLocal(x.end)}` : ', still stopped'}`, calibrated: x => `A sensor was calibrated again at ${whenLocal(x.start)}, so the rig’s normal was learned afresh`,
      refilled: x => `The jar was topped up at ${whenLocal(x.start)}${typeof x.level === 'number' ? ` to ${x.level} %` : ''}, and the normal level followed` };
    const ev = (V.events || []).filter(e => EV[e.kind] && e.start).slice(-6).reverse();
    const name = c => (INFO[c] || [c || 'unusual'])[0];
    return `${eps.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Started</th><th>Lasted</th><th>Fault</th><th>Worst</th></tr></thead><tbody>${eps.map(e => `<tr><td>${V.src === 'sim' ? esc(String(e.start).slice(11, 19)) : esc(whenLocal(e.start))}</td><td>${secs(e.secs || (e.minutes || 0) * 60)}</td><td>${esc(name(e.cls))}${e.practice ? ' (practice)' : ''}</td><td>${typeof e.peak === 'number' ? Math.round(Math.min(1, e.peak) * 100) + ' % of failure' : '—'}</td></tr>`).join('')}</tbody></table></div>` : `<p class="mut">${V.open ? 'None finished yet; one is going on now.' : 'No anomalies so far.'}</p>`}
      ${ev.length ? `<h3>Pump, water and sensors</h3><ul class="evl">${ev.map(x => `<li>${esc(EV[x.kind](x))}</li>`).join('')}</ul>` : ''}`;
  }
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-rmode],[data-rfault],[data-rsig],[data-rt],#rs-r'); if (!t) return;
    if (t.dataset.rt) { rtab = t.dataset.rt; rigView(); return; }
    if (t.dataset.rsig) { rsig = t.dataset.rsig; rigView(); return; }
    if (t.dataset.rmode) {
      RS.mode = t.dataset.rmode;
      if (RS.mode === 'sim') { if (!RS.st) simStart(); else if (!RS.timer) RS.timer = setInterval(() => { simStep(); if (document.querySelector('.view.on[data-v=rig]')) rigView(); }, 5000 / RS.speed); }
      else simStop();
      rigView(); return;
    }
    if (t.id === 'rs-r') { simStart(); rigView(); return; }
    if ('rfault' in t.dataset) {
      const k = t.dataset.rfault;                                  /* each button makes its fault or undoes it, so several can run together */
      if (!k) RS.on = {}; else if (k in RS.on) delete RS.on[k]; else RS.on[k] = RS.n * 5;
      rigView();
    }
  });
  document.addEventListener('change', e => {
    if (e.target.id !== 'rspd') return;
    RS.speed = +e.target.value; clearInterval(RS.timer); RS.timer = setInterval(() => { simStep(); if (document.querySelector('.view.on[data-v=rig]')) rigView(); }, 5000 / RS.speed);
  });
  let rigW = 0;
  if (window.ResizeObserver) new ResizeObserver(en => { const w = Math.round(en[0].contentRect.width); if (w !== rigW) { rigW = w; if (document.querySelector('.view.on[data-v=rig]')) rigView(); } }).observe($('rp'));

  /* ================= MY SITE: the site manager's page ================= */
  /* On Indian sites one person keeps the machines running: the site manager, often called the plant and machinery
     in-charge. They already write each machine's day in a log book. This page is that log book in a few taps, and it
     answers first what they need every morning: which machines can work today, and who comes to fix what.
     HICORE fills what it measures; the person adds what no sensor sees: dust, ground, how hard the work was, oil topped
     up, and what the operator noticed (which reaches the owner as an alert). The choices are in js/site-log.js. */
  const CAN = {
    act: ['Go easy on it today', 'Light work only. Stop it if it gets weak, hot or noisy.'], plan: ['It can work', 'A service is being planned.'],
    ok: ['Good to go', 'Nothing is wrong with it.'], nd: ['No signal from HICORE', 'It can work. Check that the light on its HICORE unit is on.']
  };
  const DOTODAY = {
    pump: 'Keep it on lighter work until it is serviced.', filter: 'Work as usual. Tell the mechanic if it gets slow.', contam: 'Keep the oil cap clean and closed.', heat: 'Have the dust cleaned off the oil cooler, and let it idle a few minutes before stopping.',
    cav: 'Check the oil level before starting, and look for a loose suction hose.', water: 'Keep the tank breather dry, and drain water from the tank if you can.', oil: 'Check the oil level before starting.'
  };
  let sm = '', tellK = '';                                     /* the machine open on the page; the "operator noticed" being written */
  const today0 = () => ymd(nowD()), logKey = (m, d) => `${m.id}#${ymd(addD(d))}`;
  /* One machine's day, d days from today (0, -1 ...): what the site manager wrote, or the sample history of a sample machine. */
  function dayLog(m, d) {
    const l = S.logs[logKey(m, d)], s = S.days[`${m.s}#${ymd(addD(d))}`], told = S.reports.filter(r => r.m === m.id && dayIdx(new Date(r.t)) === d);
    if (l || s || told.length) return Object.assign({}, s && { dust: s.dust, ground: s.ground }, l, told.length ? { said: told[told.length - 1].k, told } : {});
    return S.showSample ? LG.sample(m, -d, addD(d), hpd(m)) : null;
  }
  const LVL = { light: 1, normal: 2, hard: 3 };
  /* A day in words: "Digging, hard, 8.5 h. Heavy dust, dry ground. 5 L of oil added. The operator noticed: oil leak". */
  function dayWords(l) {
    if (!l) return 'Nothing written';
    const a = [l.work === 'park' ? 'Parked' : l.work ? [LG.name(LG.WORK, l.work), l.load && l.load, l.hrs && `${l.hrs} h`].filter(Boolean).join(', ') : '',
      [l.dust && { low: 'little dust', some: 'some dust', high: 'heavy dust' }[l.dust], l.ground && { dry: 'dry ground', wet: 'wet ground', water: 'standing water' }[l.ground]].filter(Boolean).join(', '),
      l.oil ? `${l.oil} L of oil added` : '', l.down ? `${l.down} h broken down` : '', l.said ? `the operator noticed: ${LG.name(LG.FEELS, l.said).toLowerCase()}` : ''].filter(Boolean);
    return a.map(x => x.charAt(0).toUpperCase() + x.slice(1)).join('. ') || 'Nothing written';
  }
  const mySite = () => machines().sort(byRank);
  function write(kind, id, l, x) {
    (kind === 'log' ? S.logs : S.days)[id] = Object.assign(l, { by: U().name, t: API.now() });
    if (REC.shared()) REC.later(kind, x, kind + '|' + id); else save();
    siteView();
  }
  const setLog = (m, p) => { const id = logKey(m, 0), l = LG.cleanLog(Object.assign({}, S.logs[id], p, m.hrs ? { eh: m.hrs } : {})); write('log', id, l, { m: m.id, day: today0(), log: l }); };
  const setDay = p => { const id = `${U().site}#${today0()}`, l = LG.cleanDay(Object.assign({}, S.days[id], p)); write('day', id, l, { day: today0(), log: l }); };
  function siteView() {
    const u = U(), st = HC.SITE[u.site], ms = mySite(), box = $('smp');
    if (!ms.length) { box.innerHTML = `<div class="ph"><div><h1>${esc(st.name)}</h1></div></div><p class="empty">No machines on this site yet.</p>`; return; }
    const m = ms.find(x => x.id === sm) || ms.find(x => !LG.filled(S.logs[logKey(x, 0)])) || ms[0]; sm = m.id;
    const n = k => ms.filter(x => x.st === k).length, okN = n('ok') + n('plan'), fil = ms.filter(x => LG.filled(S.logs[logKey(x, 0)])).length, sd = S.days[`${u.site}#${today0()}`] || {};
    const chips = (list, on, attr) => `<div class="chs" role="group">${list.map(([k, l]) => `<button type="button" class="chb" data-${attr}="${k}" aria-pressed="${on === k}">${esc(l)}</button>`).join('')}</div>`;
    const l = S.logs[logKey(m, 0)] || {}, y = dayLog(m, -1), D = CAN[m.st], fx = m.f && HC.F[m.f], need = m.st === 'act' || m.st === 'plan', j = jobOf(m), ck = l.checks || [];
    const told = S.reports.filter(r => r.m === m.id && dayIdx(new Date(r.t)) === 0).sort((a, b) => b.t - a.t), hrs = /([\d.]+) h/.exec(m.src === 'sample' ? m.today || '' : ''), wait = REC.shared() && REC.unsent().length;
    const row = (t, h, c) => `<div class="smr${c ? ' ' + c : ''}"><h3>${t}</h3><div>${h}</div></div>`;
    const step = (k, v, lab, unit, by) => `<span class="stp"><small>${lab}</small><button type="button" data-st="${k}:-${by}" aria-label="${lab}: less"${v > 0 ? '' : ' disabled'}>−</button><b>${v}<small> ${unit}</small></b><button type="button" data-st="${k}:${by}" aria-label="${lab}: more">+</button></span>`;
    box.innerHTML = `<div class="ph smh"><div><h1>${esc(st.name)}</h1><p class="mut sm">${fd(nowD())}, ${esc(wxNow(st))} · ${okN} of ${ms.length} can work${n('act') ? `, ${n('act')} to go easy on` : ''}${n('nd') ? `, ${n('nd')} without signal` : ''}</p></div>
        <div class="smd0"><div><h3>Dust today</h3>${chips(LG.DUST, sd.dust, 'dust')}</div><div><h3>Ground</h3>${chips(LG.GROUND, sd.ground, 'ground')}</div></div></div>
      <div class="fill smg">
        <div class="sml" role="tablist" aria-label="Machines on this site">${ms.map(x => { const f = LG.filled(S.logs[logKey(x, 0)]); return `<button type="button" role="tab" class="smb ${x.st}" data-sm="${x.id}" aria-selected="${x.id === m.id}">${IC[x.st]}<span><b>${nmT(x.id)}</b><small>${esc(CAN[x.st][0])}</small></span><em class="${f ? 'ok' : ''}">${f ? IC.ok + 'Log filled' : 'Log to fill'}</em></button>`; }).join('')}
          <p class="mut sm smf">${fil === ms.length ? `${IC.ok}Every log is filled. Thank you.` : `${fil} of ${ms.length} logs filled today`}${wait ? `<br>${wait} waiting for signal, kept on this device` : ''}</p></div>
        <section class="box smx" aria-label="${esc(nm(m.id))}">
          <div class="smv ${m.st}"><i>${IC[m.st]}</i><div><p class="big">${esc(D[0])}</p><p>${esc([need && fx ? probs(m).map(f => HC.F[f].sent).join(' ') : '', m.st === 'plan' && DOTODAY[m.f] || D[1]].filter(Boolean).join(' '))}</p></div>
            ${j && j.s === 'sched' ? `<div class="smj"><p><b>${esc(j.who)}</b> comes on <b>${fd(pd(j.due))}</b></p><p class="sm">Will it stand free that day? <span class="chs"><button type="button" class="chb" data-fr="1" aria-pressed="${j.free === true}">Yes</button><button type="button" class="chb" data-fr="0" aria-pressed="${j.free === false}">No</button></span></p></div>` : ''}</div>
          <div class="smt"><h2>${esc(nm(m.id))} today</h2><span class="mut sm">${hrs ? `HICORE counted ${hrs[1]} h of work` : m.hrs ? `${m.hrs.toLocaleString('en-IN')} engine hours, from HICORE` : ''}</span>${y && y.work && !l.work ? `<button type="button" class="btn" data-yes="1">Same as yesterday: ${esc(y.work === 'park' ? 'parked' : LG.name(LG.WORK, y.work).toLowerCase() + (y.load ? ', ' + y.load : ''))}</button>` : ''}</div>
          ${row('Work', chips(LG.WORK, l.work, 'work'))}
          ${l.work === 'park' ? '' : row('How hard', chips(LG.LOAD, l.load, 'load'))}
          ${row('Checked before starting', `<div class="chs">${LG.CHECKS.map(([k, t]) => `<button type="button" class="chb" data-chk="${k}" aria-pressed="${ck.includes(k)}">${esc(t)}</button>`).join('')}${ck.length < 4 ? '<button type="button" class="chb all" data-chk="all">All four</button>' : ''}</div>`)}
          ${row('Oil and stops', `<div class="stps">${step('oil', l.oil || 0, 'Oil added', 'L', 5)}${step('down', l.down || 0, 'Broken down', 'h', 1)}</div>`)}
          ${row('The operator noticed', tellK && LG.isFeel(tellK) ? `<form class="smn" data-tell="1"><label for="sm-n">${esc(LG.name(LG.FEELS, tellK))}: where, or when? <span class="mut">You can leave this empty.</span></label><div><input id="sm-n" type="text" maxlength="200" autocomplete="off" placeholder="For example: near the swing motor, after lunch"><button class="btn pri" type="submit">Tell the owner</button><button class="btn" type="button" data-tellx="1">Back</button></div></form>`
            : `<div class="chs"><button type="button" class="chb" data-none="1" aria-pressed="${l.none === true && !told.length}">Nothing odd</button>${LG.FEELS.map(([k, t]) => `<button type="button" class="chb" data-feel="${k}">${esc(t)}</button>`).join('')}</div>${told.length ? `<p class="dvs">${IC.ok}<span>${told.map(r => `“${esc(LG.name(LG.FEELS, r.k))}${r.note ? ': ' + esc(r.note) : ''}” ${REC.unsent().some(b => b.x.id === r.id) ? 'goes out when there is signal' : 'told the owner at ' + ft(new Date(r.t))}`).join('<br>')}</span></p>` : ''}`)}
        </section>
      </div>`;
  }
  document.addEventListener('click', e => {
    const u = U(); if (!u || u.role !== 'site') return;
    const t = e.target.closest('[data-sm],[data-dust],[data-ground],[data-work],[data-load],[data-chk],[data-st],[data-none],[data-feel],[data-tellx],[data-yes],[data-fr]'); if (!t) return;
    const m = byId(sm), d = t.dataset, l = m && S.logs[logKey(m, 0)] || {}, on = t.getAttribute('aria-pressed') === 'true', back = sel => { const b = document.querySelector(sel); if (b) b.focus({ preventScroll: true }); };
    if (d.sm) { sm = d.sm; tellK = ''; siteView(); back(`[data-sm="${sm}"]`); if (innerWidth < 760) document.querySelector('.smx').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (d.dust || d.ground) { const k = d.dust ? 'dust' : 'ground'; setDay({ [k]: on ? undefined : d[k] }); back(`[data-${k}="${d[k]}"]`); return; }
    if (!m) return;
    if (d.work) { setLog(m, { work: on ? undefined : d.work, load: d.work === 'park' ? undefined : l.load }); back(`[data-work="${d.work}"]`); }
    else if (d.load) { setLog(m, { load: on ? undefined : d.load }); back(`[data-load="${d.load}"]`); }
    else if (d.chk) { const c = l.checks || []; setLog(m, { checks: d.chk === 'all' ? LG.CHECKS.map(x => x[0]) : on ? c.filter(x => x !== d.chk) : c.concat(d.chk) }); back(`[data-chk="${d.chk === 'all' ? 'track' : d.chk}"]`); }
    else if (d.st) { const [k, by] = d.st.split(':'); setLog(m, { [k]: Math.max(0, Math.min(k === 'oil' ? 500 : 24, (l[k] || 0) + Number(by))) }); back(`[data-st="${d.st}"]:not(:disabled)`); }
    else if (d.none) { setLog(m, { none: on ? undefined : true }); back('[data-none]'); }
    else if (d.yes) { const y = dayLog(m, -1) || {}; setLog(m, { work: y.work, load: y.load }); back(`[data-work="${y.work}"]`); }
    else if (d.feel) { tellK = d.feel; siteView(); back('#sm-n'); }
    else if (d.tellx) { tellK = ''; siteView(); }
    else if (d.fr) { const j = jobOf(m); if (j) act(t, 'free', { m: m.id, id: j.id, v: d.fr === '1' }, () => { j.free = d.fr === '1'; }, () => (d.fr === '1' ? `Good. ${j.who.split(' ')[0]} and the owner see it will be free` : `${j.who.split(' ')[0]} and the owner see it can’t stand free that day`)); }
  });
  function tellOwner(note) {
    const m = byId(sm), k = tellK; if (!m || !LG.isFeel(k)) return;
    const r = { id: 'RP-' + (Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/[^a-z0-9]/g, '').slice(0, 12), m: m.id, k, note: note.trim().slice(0, 200), by: U().name, t: API.now() };
    S.reports.push(r); tellK = '';
    if (REC.shared()) REC.later('report', { id: r.id, m: r.m, f: k, note: r.note, t: r.t }, 'report|' + r.id); else save();
    siteView(); toast('Sent. The owner sees it in Alerts');
  }

  /* ================= ROUTING: the part after # in the address picks the page ================= */
  /* Pages each kind of user may open. Tabs carry data-r: c = customer, a = admin, m = mechanic. */
  const VIEWS = {
    site: ['site', 'data'],
    customer: ['brief', 'report', 'home', 'today', 'sites', 'alerts', 'service', 'costs', 'history', 'units', 'data'],
    admin: ['customers', 'report', 'home', 'rig', 'rig3d', 'today', 'sites', 'alerts', 'service', 'mechs', 'costs', 'history', 'units', 'data'],
    mechanic: ['jobs', 'cal', 'data']
  };
  const RL = { customer: 'c', admin: 'a', mechanic: 'm', site: 's' }, HOME = { customer: 'brief', admin: 'customers', mechanic: 'jobs', site: 'site' };
  /* PC and tablet: every page is on the rail. Phones: the bar at the bottom holds five; with more pages than that it
     shows four, and the rest open from More (which is marked when the page you are on is in it). */
  const phoneNav = matchMedia('(max-width: 759px)');
  let navSig = '';
  function fitNav() {
    const more = $('more'), links = [...$('nav').querySelectorAll('a')].filter(a => !a.hidden), over = phoneNav.matches && links.length > 5 ? links.slice(4) : [];
    links.forEach(a => a.classList.toggle('ov', over.includes(a)));
    more.classList.toggle('on', over.length > 0);
    $('nav').hidden = links.length < 2 && phoneNav.matches;
    if (over.some(a => a.hasAttribute('aria-current'))) $('more-b').setAttribute('aria-current', 'page'); else $('more-b').removeAttribute('aria-current');
    const html = over.map(a => {
      const ct = a.querySelector('.ct'), ic = a.querySelector('.ti');
      return `<a class="mi" href="${a.getAttribute('href')}">${ic ? ic.outerHTML.replace('class="ti"', 'class="mic"') : ''}${esc(a.querySelector('span').textContent)}${ct && !ct.hidden ? `<span class="ct">${esc(ct.textContent)}</span>` : ''}</a>`;
    }).join('');
    if (html !== navSig) { $('more-p').innerHTML = html; navSig = html; }
  }
  phoneNav.addEventListener('change', fitNav);
  /* The bench in 3D with the live readings on it (js/test-rig.js), loaded only when it is opened. */
  let testRig, loadingRig;
  function rig3d() {
    if (testRig) return testRig.update(S.live);
    if (loadingRig) return;
    loadingRig = import('./test-rig.js').then(({ mount }) => {
      if ((U() || {}).role !== 'admin' || !document.querySelector('.view.on[data-v=rig3d]')) return;
      testRig = mount($('tr-root')); testRig.update(S.live);
    }).catch(() => { $('tr-root').textContent = 'The 3D view did not open. Refresh the page to try again.'; }).finally(() => { loadingRig = null; });
  }
  let lastKey = '', enterT = 0;
  /* Coming back from a machine puts the list where it was left. */
  const places = {}, fills = () => [...document.querySelectorAll('.view.on .fill')];
  const keepPlace = k => { places[k] = [lastY, fills().map(x => x.scrollTop)]; };
  const goPlace = ([y, f]) => { window.scrollTo(0, y); fills().forEach((x, i) => { x.scrollTop = f[i] || 0; }); };
  let lastY = 0; addEventListener('scroll', () => { lastY = scrollY; }, { passive: true });
  function route() {
    const u = U();
    document.body.classList.toggle('out', !u); if (!u) HC.lang.on(false);
    if (!u) {
      document.querySelectorAll('.view').forEach(sct => sct.classList.toggle('on', sct.dataset.v === 'login'));
      loginView(); lastKey = 'login'; document.title = 'Sign in · HICORE'; return;
    }
    const adm = u.role === 'admin', home = HOME[u.role], ok = VIEWS[u.role];
    let h = location.hash.slice(1) || HOME[u.role];
    if (lastKey && lastKey !== 'login' && !lastKey.startsWith('m-')) keepPlace(lastKey);
    const h0 = h;
    if (h === 'savings') { history.replaceState(null, '', '#costs'); h = 'costs'; }      /* Savings now lives on the Costs page */
    /* The admin's home is the customers page; #c-sem opens one customer's globe; the lab rig has its own page. */
    if (adm) {
      if (h === 'home' || h === 'customers') { h = 'customers'; custF = ''; }
      else if (h === 'c-hcl') h = 'rig';
      else if (h.startsWith('c-')) { const code = h.slice(2).toUpperCase(); if (HC.CUST[code]) { custF = code; h = 'home'; } else h = 'customers'; }
      else if (h === 'home') h = 'customers';
    } else if (h === 'customers' || h.startsWith('c-')) h = home;
    if (h === 'm-hcl-0001' && ok.includes('rig')) h = 'rig';
    if (testRig && (!adm || h !== 'rig3d')) { testRig.dispose(); testRig = null; }
    let mm0 = h.startsWith('m-') ? byKey(h.slice(2)) : null;
    if (!mm0 && h.startsWith('m-')) mm0 = allMachines().find(m => m.key === h.slice(2)) || null;
    if (adm && mm0 && HC.auth.sees(u, mm0) && custF && code(mm0) !== custF) custF = code(mm0);   /* the machine's customer becomes the context */
    const mm = mm0 && sees(mm0) && u.role !== 'site' ? mm0 : null;
    const v = mm ? 'machine' : ok.includes(h) ? h : home;
    if (v === 'customers') custF = '';
    /* The menu item a page belongs to: a machine, By site and HICORE units all live under Machines. */
    const navV = mm ? (u.role === 'mechanic' ? 'jobs' : 'today') : v === 'customers' ? 'home' : v === 'sites' || v === 'units' ? 'today' : v === 'rig3d' ? 'rig' : v === 'history' ? 'report' : v;
    document.querySelectorAll('.view').forEach(sct => sct.classList.toggle('on', sct.dataset.v === v));
    document.querySelectorAll('.tabs a').forEach(a => {
      a.hidden = !(a.dataset.r || '').includes(RL[u.role]);
      if (a.getAttribute('href') === '#' + navV) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    if (mm) { cur = mm; if (mm.src === 'live' && !mm.linkOff) refreshOne(mm.id); }
    if (v === 'rig' && C.liveData && RS.mode !== 'sim') refreshOne(RIG).then(render);
    render();
    const key = mm ? h : v === 'home' ? 'c-' + custF : v, wasM = String(lastKey).startsWith('m-');
    if (!mm) backTo = v === 'home' && adm ? h0 : v;
    if (key !== lastKey) {
      const sec = document.querySelector('.view.on');
      if (sec) { sec.classList.remove('enter'); void sec.offsetWidth; sec.classList.add('enter'); clearTimeout(enterT); enterT = setTimeout(() => sec.classList.remove('enter'), 1400); }
    }
    if (lastKey && key !== lastKey) { if (wasM && !mm && places[key]) goPlace(places[key]); else { window.scrollTo(0, 0); if (!mm || !wasM) document.querySelectorAll('.view.on .fill').forEach(x => { x.scrollTop = 0; }); } } lastKey = key;
    document.title = (mm ? nm(mm.id) + ' · ' : v === 'rig' ? 'Lab rig · ' : v === 'home' && adm && custF ? (HC.CUST[custF] || {}).name + ' · ' : '') + 'HICORE fleet dashboard';
  }
  /* One line under a page's title says which machines are demo data, so their names need no tag. */
  const NOTED = ['brief', 'today', 'sites', 'alerts', 'service', 'history', 'units', 'jobs', 'customers'];
  function sampleNote(name) {
    const h = NOTED.includes(name) && document.querySelector(`.view[data-v=${name}] .ph>div`); if (!h) return;
    let p = h.querySelector('.smn'); if (!p) { p = document.createElement('p'); p.className = 'smn'; h.append(p); }
    const vis = visIds(), any = [...sampleIds].some(id => vis.has(id) && isSample(id)), live = machines().some(m => m.src === 'live');
    p.hidden = !any; const t = live ? 'Excavators 1 to 5 are live. The rest are sample data.' : 'These machines are sample data.'; if (p.textContent !== t) p.textContent = t;
  }
  function render() {
    const u = U(), cu = u && HC.CUST[u.customer];
    $('who-n').textContent = u ? u.name : '';
    $('who').textContent = u ? (u.role === 'site' ? `${u.title} · ${HC.SITE[u.site].short}, ${cu.name}` : u.role === 'customer' ? `${cu.name} · ${u.title || 'Fleet owner'}` : u.role === 'mechanic' ? 'HICORE-certified mechanic' : 'HICORE admin') : '';
    $('av').textContent = u ? u.name.split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase() : '';
    $('acn').textContent = u ? u.name.split(/\s+/)[0] : '';
    $('so-btn').hidden = !u;
    $('pt-lnk').hidden = !u || !['admin', 'customer'].includes(u.role);
    $('fl-lnk').hidden = !u || u.role !== 'admin';   /* the cloud data flow site is a HICORE staff tool, not for customers or mechanics */
    const fresh = alerts().filter(a => a.s === 'new'), n = fresh.length; $('nav-al').textContent = n; $('nav-al').hidden = !n; warnBar(fresh);
    const c = $('conn'), a = S.api;
    c.className = 'conn ' + (a.state === 'ok' || a.state === 'partial' ? 'on' : a.state === 'connecting' ? '' : 'off');
    if (a.state === 'disabled') { c.className = 'conn'; c.textContent = DM.on ? (DM.playing ? 'Demo playing' : 'Demo paused') : S.showSample ? 'Sample data' : 'Not connected'; }
    else c.textContent = a.state === 'ok' || a.state === 'partial' ? (n => n || !S.showSample ? `Live: ${n} of ${a.roster.length} reporting` : 'Cloud linked')(Object.values(S.live).filter(m => m.st !== 'nd').length) : a.state === 'connecting' ? 'Connecting…' : a.state === 'paused' ? 'Cloud disconnected' : S.showSample ? 'Sample data' : 'Not connected';
    $('av-d').className = c.className.replace('conn', '').trim();
    fitNav();
    const v = (document.querySelector('.view.on') || {}).dataset;
    const name = v && v.v;
    if (!U()) return;
    if (name === 'brief') briefView();
    else if (name === 'report') reportView();
    else if (name === 'home') homeView();
    else if (name === 'customers') customersView();
    else if (name === 'rig') rigView();
    else if (name === 'rig3d') rig3d();
    else if (name === 'costs') costsView();
    else if (name === 'today') today();
    else if (name === 'sites') sitesView();
    else if (name === 'machine') { const fresh = cur && byKey(cur.key); if (fresh) machineView(fresh); }
    else if (name === 'alerts') alertsView();
    else if (name === 'service') serviceView();
    else if (name === 'jobs') jobsView();
    else if (name === 'cal') calView();
    else if (name === 'mechs') mechsView();
    else if (name === 'history') historyView();
    else if (name === 'units') unitsView();
    else if (name === 'data') dataView();
    else if (name === 'site') { if (!typing()) siteView(); }
    sampleNote(name);
    HC.lang.on(U().role !== 'admin', ['site', 'mechanic'].includes(U().role)); $('lang-s').hidden = U().role === 'admin';
  }
  /* Charts are drawn to the size of their box, so a changed window redraws the page. */
  let szT = 0;
  addEventListener('resize', () => { clearTimeout(szT); szT = setTimeout(render, 120); });

  /* ================= TALKING TO THE CLOUD ================= */
  /* config.js liveMachines lists the cloud machines this dashboard may show, by machine ID. Later the
     HICORE cloud's machine register will supply this list instead. */
  let busy = false, lastFleet = 0;
  const metaOf = id => {
    const sm = sampleIds.has(id) && sample.find(m => m.id === id);   /* a sample-fleet ID keeps its site and model */
    return Object.assign({ id }, sm ? { site: sm.s, type: sm.type, unit: sm.unit } : {}, (C.liveMachines || {})[id]);
  };
  const cloudKnows = id => sampleIds.has(id) || Object.prototype.hasOwnProperty.call(C.liveMachines || {}, id);
  async function refreshOne(id) {
    const res = await API.get('status', id);
    S.live[id] = API.toMachine(metaOf(id), res);
    return res;
  }
  async function refreshFleet() {
    /* Cloud link switched off: show the configured machines as "Not connected" and never call the cloud. */
    if (!C.liveData) {
      S.api.state = 'disabled';
      S.api.roster = Object.keys(C.liveMachines || {});
      S.live = {};
      for (const id of S.api.roster) S.live[id] = API.placeholder(metaOf(id));
      lastFleet = Date.now(); render(); return;
    }
    if (busy) return; busy = true;
    try {
      /* One call for the whole fleet: the cloud allows about 5 calls a second, so 22 separate calls would be refused. */
      const fleet = await API.get('fleet');
      if (!fleet.ok || !Array.isArray(fleet.data)) { S.api.state = fleet.disconnected ? 'paused' : fleet.status === 503 ? 'off' : 'down'; S.live = {}; return; }
      const rows = fleet.data.filter(d => d && typeof d.machine_id === 'string' && cloudKnows(d.machine_id));
      S.api.roster = rows.map(d => d.machine_id);
      S.live = {};
      for (const d of rows) S.live[d.machine_id] = API.toMachine(metaOf(d.machine_id), { ok: true, status: 200, data: d });
      S.api.state = 'ok'; S.api.lastOk = nowD();
    } finally {
      busy = false; lastFleet = Date.now(); draftSafe(render);
      /* A link straight to a cloud machine opens once that machine has loaded. */
      if (location.hash.startsWith('#m-') && !document.querySelector('.view.on[data-v=machine]') && byKey(location.hash.slice(3))) route();
    }
  }
  /* The fleet refreshes on the chosen interval; an open cloud machine's page refreshes more often. */
  let lastOne = 0, lastPull = Date.now();
  setInterval(() => {
    if (document.hidden) return;
    if (Date.now() - lastPull >= 5000) { lastPull = Date.now(); pull(); }
    if (Date.now() - lastFleet >= S.poll * 1000) refreshFleet();
    if (C.liveData && cur && cur.src === 'live' && document.querySelector('.view.on[data-v=machine]') && Date.now() - lastOne >= (C.machineRefreshSec || 10) * 1000) {
      lastOne = Date.now(); refreshOne(cur.id).then(() => draftSafe(render));
    }
    /* The rig page shows the rig's frames as they come (one every 5 s): its status is read every 5 s while it is open. */
    if (C.liveData && RS.mode !== 'sim' && document.querySelector('.view.on[data-v=rig]') && Date.now() - lastOne >= 5000) {
      lastOne = Date.now(); refreshOne(RIG).then(render);
    }
  }, 2000);

  /* Light / dark theme. With no saved choice the page follows the device setting; the button saves a choice. */
  const root = document.documentElement, darkMq = matchMedia('(prefers-color-scheme: dark)');
  const effTheme = () => root.dataset.theme || (darkMq.matches ? 'dark' : 'light');
  /* The choice lives on the Settings page: Light, Dark, or Match device (no saved choice). */
  function showTheme() {
    root.dataset.eff = effTheme();
    if (G && G.theme) G.theme();
    const cur = root.dataset.theme || 'auto';
    document.querySelectorAll('#thm [data-th]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.th === cur)));
  }
  $('thm').addEventListener('click', e => {
    const b = e.target.closest('[data-th]'); if (!b) return;
    root.classList.add('theming');
    if (b.dataset.th === 'auto') delete root.dataset.theme; else root.dataset.theme = b.dataset.th;
    try { localStorage.setItem('hicore-theme', b.dataset.th); } catch (err) { /* storage blocked: the choice lasts for this visit */ }
    showTheme(); setTimeout(() => root.classList.remove('theming'), 400);
  });
  darkMq.addEventListener('change', showTheme); showTheme();
  function showCurr() {
    $('curm').innerHTML = Object.entries(CURS).map(([k, c]) => `<button type="button" data-cu="${k}" aria-pressed="${k === curr}">${c[2]}</button>`).join('');
    const f = HC.market.fx(); $('cur-r').textContent = curr === 'INR' ? '' : `Now at ₹${f[curr].toFixed(2)} for ${curr === 'USD' ? '1 US dollar' : curr === 'EUR' ? '1 euro' : curr === 'GBP' ? '1 pound' : '1 dirham'}, the rate of ${fd(pd(f.on))}.`;
  }
  $('curm').addEventListener('click', e => {
    const b = e.target.closest('[data-cu]'); if (!b) return; curr = b.dataset.cu;
    try { localStorage.setItem('hicore-currency', curr); } catch (err) { /* storage blocked: the choice lasts for this visit */ }
    showCurr(); render();
  });
  showCurr();

  const hd = document.querySelector('.hd');
  addEventListener('scroll', () => hd.classList.toggle('sh', scrollY > 4), { passive: true });

  /* A part of the loop opens its card; the arrow keys move between the tabs. */
  const openPart = el => { mpart = el.dataset.part; mGo('parts'); const c = $('pt-' + mpart); if (c && innerWidth < 860) c.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
  document.addEventListener('click', e => { const p = e.target.closest('[data-part]'); if (p) openPart(p); });
  document.addEventListener('keydown', e => {
    const p = e.target.closest && e.target.closest('[data-part]');
    if (p && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openPart(p); return; }
    const t = e.target.closest && e.target.closest('[role=tab]');
    if (t && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      const bar = t.parentNode, all = [...bar.querySelectorAll('[role=tab]')]; e.preventDefault();
      all[(all.indexOf(t) + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length].click();
      const on = bar.querySelector('[aria-selected=true]'); if (on) on.focus({ preventScroll: true });
    }
  });

  /* ================= BUTTONS ================= */
  document.addEventListener('click', e => {
    const jl = e.target.closest('a[data-jdgo]'); if (jl) { jdOpen = jl.dataset.jdgo; mtab = 'svc'; }
    const sl = e.target.closest('a[data-svc],a[data-tab]'); if (sl) { mtab = sl.dataset.tab || 'svc'; render(); }
    const lu = e.target.closest('[data-lu]'); if (lu) { $('le').value = lu.dataset.lu; $('lp').value = ownPw ? '' : HC.auth.DEMO_PASSWORD; $('lerr').hidden = true; (ownPw ? $('lp') : $('lf').querySelector('button[type=submit]')).focus(); return; }
    const t = e.target.closest('button,[data-go]'); if (!t) return;
    if (t.dataset.mt) { mGo(t.dataset.mt); const b = document.querySelector(`[data-mt=${mtab}]`); if (b) b.focus({ preventScroll: true }); return; }
    if (t.dataset.nrd != null) { HC.node.pick(t.dataset.nrd); if (cur) nodeLive(byKey(cur.key) || cur); return; }
    if (t.dataset.nb) { nodeTurn(t.dataset.nb); return; }
    if (t.dataset.ef) { if (cur) HC.node.past(byKey(cur.key) || cur, t.dataset.ef); return; }
    if (t.dataset.rd != null) { mread = t.dataset.rd; if (cur) techView(byKey(cur.key) || cur); return; }
    if (t.id === 'rdcsv') { saveReadings(); return; }
    if (t.dataset.go && !e.target.closest('a')) { location.hash = t.dataset.go; return; }
    if (t.dataset.f) { filt = filt === t.dataset.f ? '' : t.dataset.f; today(); return; }
    if (t.dataset.off) { offOpen = !offOpen; today(); const b = document.querySelector('[data-off]'); if (b) b.focus({ preventScroll: true }); return; }
    if (t.dataset.ct) { ctab = t.dataset.ct; costsView(); return; }
    if (t.dataset.ownx) { const k = t.dataset.ownx; act(t, 'rate', { k, v: null }, () => { delete S.sets[myCode() + '|rate-' + k]; }, () => `${MK.ITEM[k].name}: back to the market price`); return; }
    if (t.dataset.info) { openInfo(t.dataset.info); return; }
    if (t.dataset.af) { af = t.dataset.af; alertsView(); return; }
    if (t.dataset.ack) { const a = alerts().find(x => x.id === t.dataset.ack); if (!a) return; act(t, 'mark', { m: a.m, marks: { [a.id]: { s: 'seen', job: a.job || null } } }, () => { S.alertState[a.id] = Object.assign({}, S.alertState[a.id], { s: 'seen' }); }, () => `${nm(a.m)} alert marked as seen`); return; }
    /* Service: open the booking panel on the machine's page, pick a mechanic's day, cancel, confirm, job done. */
    const toSvc = () => { mtab = 'svc'; setTimeout(() => { if (document.querySelector('.view.on[data-v=machine]')) machineView(byKey(cur.key) || cur); const e = $('mt'); if (e && innerHeight < 900) e.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 60); };
    if (t.dataset.bk) { bk = { key: t.dataset.bk, mech: '', date: '' }; jdOpen = ''; if (location.hash !== '#m-' + t.dataset.bk) location.hash = 'm-' + t.dataset.bk; else render(); toSvc(); return; }
    if (t.dataset.pick) { const [mech, date] = t.dataset.pick.split('|'); bk.mech = mech; bk.date = date; render(); setTimeout(() => { const n = $('bk-note'); if (n) n.focus({ preventScroll: true }); n && n.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 60); return; }
    if (t.dataset.bkx) { bk = { key: '', mech: '', date: '' }; render(); return; }
    if (t.dataset.jd) { jdOpen = t.dataset.jd; bk = { key: '', mech: '', date: '' }; render(); toSvc(); return; }
    if (t.dataset.vd) { const [id, v] = t.dataset.vd.split(':'), j = S.jobs.find(x => x.id === id); if (!j) return; act(t, 'verdict', { m: j.m, id, v }, () => { j.ok = v; }, () => `Thank you. Saved: ${VW[v].toLowerCase()}`); return; }
    if (t.dataset.help) { openHelp(); return; }
    if (t.dataset.lang) { HC.lang.set(t.dataset.lang); render(); return; }
    if (t.id === 'rp-pdf') { printReport(); return; }
    if (t.dataset.jdx) { jdOpen = ''; render(); return; }
    if (t.dataset.cf) { const j = S.jobs.find(x => x.id === t.dataset.cf); if (!j) return; act(t, 'confirm', { m: j.m, id: j.id }, () => { j.conf = true; }, () => `${j.id} confirmed for ${fd(pd(j.due))}`); return; }
    if (t.dataset.cx) {
      const j = S.jobs.find(x => x.id === t.dataset.cx); if (!j) return;
      const mine = alerts().filter(a => a.job === j.id && a.s !== 'closed');
      act(t, 'cancel', { m: j.m, id: j.id, marks: Object.fromEntries(mine.map(a => [a.id, { s: 'seen' }])) }, () => { j.s = 'cx'; mine.forEach(a => { S.alertState[a.id] = Object.assign({}, S.alertState[a.id], { s: 'seen', job: null }); }); },
        () => `${j.id} cancelled. ${j.who.split(' ')[0]}’s day is free again`); return;
    }
    if (t.id === 'rs') {
      if (!t.dataset.sure) { t.dataset.sure = '1'; t.textContent = REC.shared() ? 'Press again: this clears them for everyone' : 'Press again to clear them'; setTimeout(() => { delete t.dataset.sure; t.textContent = 'Reset demo records'; }, 5000); return; }
      delete t.dataset.sure; t.textContent = 'Reset demo records';
      act(t, 'reset', {}, () => { S.alertState = {}; S.jobs = freshJobs(); S.reports = []; S.logs = {}; S.days = {}; S.down = HC.DOWN0; S.sets = {}; }, () => 'Alerts, bookings, jobs, site logs and costs are back to the start').then(ok => { if (ok && REC.shared()) { rec.clear(); lay(); rebuild(); render(); } downForm(); });
    }
    if (t.id === 'so-btn' || t.id === 'so2') signOut();
  });
  document.addEventListener('submit', e => {
    const f = e.target; e.preventDefault();
    if (f.id === 'lf') {
      const go = f.querySelector('[type=submit]'); go.disabled = true; $('lerr').hidden = true;
      HC.auth.signIn($('le').value, $('lp').value).then(r => {
        go.disabled = false;
        if (r.error) { $('lerr').textContent = r.error; $('lerr').hidden = false; return; }
        const u = r.user; $('lp').value = ''; custF = ''; siteF = ''; filt = ''; sm = ''; tellK = ''; bk = { key: '', mech: '', date: '' }; jdOpen = '';
        if (REC.shared()) { rec.clear(); lay(); rebuild(); } downForm(); pull();
        lastKey = ''; location.hash = HOME[u.role] === 'customers' ? 'home' : HOME[u.role]; route();
      }); return;
    }
    if (f.dataset.own) {
      const k = f.dataset.own, v = Number($('own-v').value), sz = HC.clsOf(ccls).f[k] || 1, base = v / sz;
      if (!(v >= 1 && base <= 1e7)) { toast('Type an amount in rupees'); return; }
      act(f.querySelector('[type=submit]'), 'rate', { k, v: base }, () => { S.sets[myCode() + '|rate-' + k] = { v: base, day: ymd(nowD()) }; }, () => `${MK.ITEM[k].name}: your price is ${inr(v)}`); return;
    }
    if (f.dataset.tell) { tellOwner($('sm-n').value); return; }
    if (f.dataset.bkf) {
      const m = byKey(f.dataset.bkf), mech = HC.MECH[bk.mech]; if (!m || !mech) return;
      const day = bk.date, note = $('bk-note').value.trim().slice(0, 500), marks = Object.fromEntries(alerts().filter(a => a.m === m.id && a.s !== 'closed' && a.f).map(a => [a.id, { s: 'job' }]));
      if (dayState(mech, dayIdx(pd(day))).st !== 'free') { toast(`${mech.name} was just booked on ${fd(pd(day))}. Pick another day`); bk.date = ''; render(); return; }
      act(f.querySelector('[type=submit]'), 'book', { m: m.id, f: m.f || null, mech: mech.id, day, note, marks }, () => {
        const open = S.jobs.find(j => j.m === m.id && j.s === 'todo'), job = open || { id: nextId(), m: m.id, f: m.f || null, task: m.f ? HC.F[m.f].job : 'Inspect the hydraulic system', created: API.now(), demo: DM.on && m.id === DM.id || undefined };
        claim(mech, day, job); job.note = note; if (!open) S.jobs.push(job); closeAlerts(m, 'job', job.id); bk = { key: '', mech: '', date: '' };
      }, () => `${mech.name} is booked for ${fd(pd(day))}. They’ll confirm`).then(ok => { bk = ok ? { key: '', mech: '', date: '' } : Object.assign(bk, { date: '' }); render(); }); return;
    }
    if (f.dataset.jdf) {
      const v = id => ($(id) ? $(id).value.trim().slice(0, 500) : ''), err = s => { $('jd-err').textContent = s; $('jd-err').hidden = false; };
      const rep = { found: v('jd-found'), did: v('jd-did'), parts: v('jd-parts'), fault: v('jd-fault') }, date = v('jd-date');
      const costTxt = v('jd-cost'), cost = costTxt === '' ? 0 : Number(costTxt);
      if (!date || date > ymd(nowD())) return err('Pick the day the service was done (today or earlier).');
      if (!rep.found && !rep.did) return err('Say what was found or what was done.');
      if (!(isFinite(cost) && cost >= 0 && cost <= 5e6)) return err('Type the cost in rupees, for example 4800, or leave it empty.');
      let job, m;
      if (f.dataset.jdf.startsWith('out:')) {
        m = byKey(f.dataset.jdf.slice(4)); if (!m) return;
        if (!$('jd-out').checked) return err('A HICORE-certified mechanic records the job from their own login. Book one above, or tick the box for an outside mechanic.');
        if (!v('jd-name')) return err('Type the mechanic’s name.');
      } else { job = S.jobs.find(x => x.id === f.dataset.jdf); if (!job) return; m = byId(job.m); }
      const mid = m ? m.id : job.m, who = v('jd-name'), marks = Object.fromEntries(m ? alerts().filter(a => a.m === m.id && a.s !== 'closed').slice(0, 12).map(a => [a.id, { s: 'closed' }]) : []);
      act(f.querySelector('[type=submit]'), 'done', { pf: m && !job && m.f || null, m: mid, id: job ? job.id : undefined, who, rep, day: date, cost: Math.round(cost) || 0, marks }, () => {
        const j = job || { id: nextId(), m: mid, f: m.f || null, task: 'Service by an outside mechanic', mech: null, who, cert: false, created: API.now() };
        j.pf = job ? j.f || null : m && m.f || null;
        if (!job) S.jobs.push(j); if (HC.F[rep.fault]) j.f = rep.fault;
        Object.assign(j, { s: 'done', done: date, doneAt: API.now(), rep, fresh: true, conf: true }); if (cost > 0) j.cost = Math.round(cost); else delete j.cost;
        if (m) closeAlerts(m, 'closed', j.id);
      }, () => `Saved${cost > 0 ? ` with its cost, ${inr(cost)}: the Costs page follows it` : ''}. HICORE will relearn ${nm(mid)}’s normal levels`).then(ok => { if (ok) { jdOpen = ''; render(); } }); return;
    }
  });
  let ownPw = false;                    /* true when the site has a password of its own instead of the demo one */
  REC.about().then(a => { ownPw = !!a.own; if (!U()) loginView(); });
  function signOut() {
    if (DM.on) demoEnd(true);
    HC.auth.signOut(); rec.clear(); custF = ''; bk = { key: '', mech: '', date: '' }; jdOpen = '';
    location.hash = 'login'; route();
  }
  function loginView() {
    $('lpw').textContent = HC.auth.DEMO_PASSWORD; $('lown').hidden = !ownPw; $('ldemo').hidden = ownPw;
    const us = HC.auth.users(), place = u => (u.role === 'customer' ? HC.CUST[u.customer].name : u.role === 'site' ? HC.SITE[u.site].short + ' · ' + HC.CUST[u.customer].name : u.role === 'mechanic' ? HC.MECH[u.mechanic].covers.map(s => HC.SITE[s].short).join(' and ') : 'Every customer and mechanic');
    const grp = (t, list) => `<h3>${t}</h3><div class="lul">${list.map(u => `<button type="button" class="lu" data-lu="${esc(u.email)}" title="${esc(u.email)}"><b>${esc(u.name)}</b><span>${esc(place(u))}</span></button>`).join('')}</div>`, of = r => us.filter(u => u.role === r);
    $('lus').innerHTML = grp('Fleet owners, and HICORE', of('customer').concat(of('admin'))) + grp('Site managers', of('site')) + grp('HICORE-certified mechanics', of('mechanic'));
  }
  $('cf').addEventListener('change', e => { custF = e.target.value; siteF = ''; render(); });
  $('si').addEventListener('change', e => { siteF = e.target.value; today(); });
  $('rf').addEventListener('click', async () => { const b = $('rf'); b.disabled = true; try { await refreshFleet(); } finally { b.disabled = false; } render(); toast(`Updated at ${ft(nowD())}`); });
  $('hm').addEventListener('change', e => { hm = e.target.value; historyView(); });
  $('hf').addEventListener('change', e => { hf = e.target.value; historyView(); });
  $('ht').addEventListener('change', e => { ht = e.target.value; historyView(); });
  /* Export PDF: the browser's print dialog, with only the history list on the page ("Save as PDF"). */
  $('rp-m').addEventListener('change', e => { rpM = e.target.value; reportView(); });
  $('rp-c').addEventListener('change', e => { custF = e.target.value; reportView(); });
  $('hx').addEventListener('click', () => { historyView(); document.body.classList.add('print-h'); window.print(); });
  addEventListener('afterprint', () => { document.body.classList.remove('print-h', 'print-r'); route(); });

  /* Bell: the latest new alerts in a small panel. */
  /* Header menus: More and the account menu. One opens at a time; a click outside, a choice or Esc closes it. */
  const POPS = [['more-b', 'more-p'], ['acb', 'acp']].map(([b, p]) => [$(b), $(p)]);
  const popOpen = (btn, o) => POPS.forEach(([b, p]) => { const on = b === btn && o; p.hidden = !on; b.setAttribute('aria-expanded', String(on)); });
  POPS.forEach(([b, p]) => {
    b.addEventListener('click', e => { e.stopPropagation(); popOpen(b, p.hidden); });
    p.addEventListener('click', e => { if (e.target.closest('a,button')) popOpen(null, false); });
  });
  document.addEventListener('click', e => { if (!e.target.closest('.pop')) popOpen(null, false); });
  addEventListener('keydown', e => { if (e.key === 'Escape') { const o = POPS.find(([, p]) => !p.hidden); popOpen(null, false); if (o) o[0].focus(); } });
  /* Re-fit the tabs whenever the header's width changes (window resize, fonts loading, zoom). */
  if (window.ResizeObserver) new ResizeObserver(() => fitNav()).observe(document.querySelector('.hdw'));
  else addEventListener('resize', fitNav);
  if (document.fonts) document.fonts.ready.then(fitNav);

  /* Demo replay controls. */
  function demoApply() {
    rebuild();
    const m = sample.find(x => x.id === DM.id), st = DM.state;
    if (DM.on && m && st) {
      const a = st.a;
      for (const k of ['plan', 'act']) if ((m.st === k || (k === 'plan' && m.st === 'act')) && !DM.crossed[k]) {
        DM.crossed[k] = { t: API.now(), day: st.day, msg: k === 'plan'
          ? `Early signs of pump wear keep coming back: ${a.last3} times in the last 3 days, up from ${a.prev3}. ${HC.patternMsg('pump', m.type)}`
          : `The pump’s warning signs now show for much of the working day and are growing: it could fail within ${EP.fmtDays(a.proj || [0.5, 1])}` };
        toast(k === 'act' ? `Day ${st.day}: ${DM.id} pump wearing out. Act now` : `Day ${st.day}: ${DM.id} early signs of pump wear. Plan a service`);
      }
      if (st.failed && !DM.failSaid) {
        const ms = EP.milestones(hpd(m), DEMO_SEED); DM.failSaid = true;
        toast(`Day ${ms.fail || st.day}: the pump failed. HICORE planned the service on day ${ms.plan}, ${(ms.fail || 10) - ms.plan} days ahead, and called for action on day ${ms.act}`);
      }
    }
    $('dm-p').style.width = (DM.p * 100).toFixed(1) + '%';
    $('dm-bar').setAttribute('aria-valuenow', String(st ? st.day : 1));
    $('dm-t').textContent = st ? `Demo · day ${st.day} of ${EP.DEMO_DAYS}` : 'Demo';
    $('dm-s').textContent = m && st ? ` · ${DM.id} ${st.failed ? 'pump failed' : SN[m.st].toLowerCase()} · health ${m.h}` : '';
    $('dm-pp').textContent = DM.playing ? 'Pause' : DM.p >= 1 ? 'Done' : 'Play';
    $('dm-pp').disabled = DM.p >= 1;
    $('demo').hidden = !DM.on;
  }
  /* Jump to a point in the demo: a click on its progress bar, or the arrow keys a day at a time. */
  function demoSeek(p) {
    DM.p = Math.max(0, Math.min(1, p)); DM.crossed = {}; DM.failSaid = false;
    for (const k of ['plan', 'act']) delete S.alertState['DM-' + k];
    if (DM.playing) DM.t0 = Date.now() - DM.p * DM.dur;
    demoApply(); render();
  }
  $('dm-bar').addEventListener('click', e => { if (!DM.on) return; const r = e.currentTarget.getBoundingClientRect(); demoSeek((e.clientX - r.left) / r.width); });
  $('dm-bar').addEventListener('keydown', e => { if (!DM.on || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return; e.preventDefault(); const d = DM.state ? DM.state.day : 1; demoSeek((d - 1 + (e.key === 'ArrowRight' ? 1 : -1)) / EP.DEMO_DAYS + 0.001); });
  function demoTick() {
    if (!DM.playing) return;
    DM.p = Math.min(1, (Date.now() - DM.t0) / DM.dur);
    if (DM.p >= 1) { DM.playing = false; clearInterval(DM.timer); }
    demoApply(); render();
  }
  function demoPlay() { DM.playing = true; DM.t0 = Date.now() - DM.p * DM.dur; clearInterval(DM.timer); DM.timer = setInterval(demoTick, 400); demoApply(); render(); }
  function demoStart() {
    if (!S.showSample) { S.showSample = true; save(); }
    Object.assign(DM, { id: demoId(), on: true, p: 0, crossed: {}, start: API.now(), state: null, failSaid: false });
    for (const st of ['plan', 'act']) delete S.alertState['DM-' + st];
    demoPlay();
  }
  function demoEnd(quiet) {
    clearInterval(DM.timer); Object.assign(DM, { on: false, playing: false, p: 0, crossed: {}, state: null, failSaid: false });
    S.jobs = S.jobs.filter(j => !j.demo); for (const st of ['plan', 'act']) delete S.alertState['DM-' + st]; save();
    demoApply(); render(); if (!quiet) toast(`Demo ended. ${DM.id} is back to normal`);
  }
  $('dm-start').addEventListener('click', () => { demoStart(); location.hash = '#m-' + DM.id.toLowerCase(); });
  $('dm-pp').addEventListener('click', () => { if (DM.playing) { DM.playing = false; clearInterval(DM.timer); demoApply(); render(); } else demoPlay(); });
  $('dm-r').addEventListener('click', () => { S.jobs = S.jobs.filter(j => !j.demo); demoStart(); });
  $('dm-x').addEventListener('click', () => demoEnd());
  $('q').addEventListener('input', e => { query = e.target.value.trim().toLowerCase(); today(); });
  $('o-sample').addEventListener('change', e => { S.showSample = e.target.checked; save(); render(); });
  $('o-poll').addEventListener('change', e => { S.poll = Number(e.target.value); save(); });

  /* Phone tables: copy each column's heading into its cells so stacked rows stay labelled. */
  const labelCells = () => { for (const c of document.querySelectorAll('.stack td:not([data-l])')) { let i = 0, p = c; while ((p = p.previousElementSibling)) i += p.colSpan; const th = c.closest('table').rows[0].cells[i]; c.dataset.l = th ? th.textContent : ''; } };
  new MutationObserver(labelCells).observe(document.body, { childList: true, subtree: true });

  /* New readings are pushed by the cloud: a machine's open page follows within a second or two. */
  let pushed = 0;
  HC.node.listen(() => { if (document.hidden || Date.now() - pushed < 3000) return; pushed = Date.now(); if (cur && cur.node && document.querySelector('.view.on[data-v=machine]')) refreshOne(cur.id).then(() => draftSafe(render)); else if (Date.now() - lastFleet > 5000) refreshFleet(); });
  window.addEventListener('hashchange', route);
  if (REC.shared()) lay();              /* never show what an earlier visitor kept in this browser as if it were shared */
  downForm(); route(); pull();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pull(); });
  refreshFleet();
  /* Correct the clock from the server, then redraw so every date uses it. Repeat every 10 minutes. */
  const resync = () => API.syncClock().then(ok => { if (ok) render(); });
  /* Prices: built once the clock is right, so "today" is the right day; then every 6 hours. */
  const market = () => MK.load(MK.dayOf(nowD()), () => render());
  resync().finally(market); setInterval(resync, 600000); setInterval(market, 6 * 3600000);
  /* Site weather: now and every 10 minutes while the page is visible. */
  loadWx(); setInterval(loadWx, 60000);
})();
