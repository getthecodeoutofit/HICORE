/* HICORE dashboard app.
   Reads:  window.HICORE_CONFIG (config.js), HC sample data (js/sample-data.js), HC.auth (js/auth.js), HC.api (js/api.js).
   Does:   keeps the list of machines (sample + cloud), asks the HICORE cloud for new data on a timer,
           and draws whichever page the address (#today, #m-sem-0007 …) points at. */
(function () {
  'use strict';
  const C = window.HICORE_CONFIG || {}, HC = window.HC, API = HC.api, EX = HC.excavators;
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
  const since = (m, at) => {
    const d = new Date(at ?? API.now() - m * 6e4);
    if (Number.isFinite(at)) return d.toLocaleString('en-IN', {timeZone:'Asia/Kolkata', dateStyle:m < 1440 ? undefined : 'medium', timeStyle:'short'}) + ' IST';
    return m < 1440 ? ft(d) : `${fd(d)}, ${ft(d)}`;
  };
  const inr = HC.money;   /* rupees, shown in the currency chosen in Settings (js/plus.js) */
  const roundEstimate = n => Math.round(n / 1000) * 1000;
  const num = (v, dp) => typeof v === 'number' && isFinite(v) ? v.toLocaleString('en-IN', { minimumFractionDigits: dp, maximumFractionDigits: dp }) : '—';

  /* ---------- condition words: one colour and one icon each, everywhere ---------- */
  const IC = {
    act: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.8 15 14.2H1z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M8 6.2v3.6M8 11.9v.1" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    plan: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.3" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 4.6V8l2.4 1.7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    ok: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.3" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m5.1 8.2 2 2 3.9-4.1" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    nd: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="3 2.2"/><path d="M5.2 8h5.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    sc: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10.4 2.2a3.4 3.4 0 0 0-4 4.4L2.2 10.8a1.4 1.4 0 0 0 2 2l4.2-4.2a3.4 3.4 0 0 0 4.4-4l-2 2-1.9-.5-.5-1.9z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
    dr: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 3h12v8H8l-3.5 3v-3H2z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>'
  };
  const SN = { act: 'Act now', plan: 'Plan service', ok: 'Healthy', nd: 'No data', sc: 'Sensor check', dr: 'Operator note' };
  const chip = s => `<span class="chip ${s}">${IC[s]}${SN[s]}</span>`;
  /* A small line drawing of an excavator, shown beside machine IDs in lists. */
  const EXC = '<span class="exc" aria-hidden="true"><svg viewBox="0 0 32 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="16.5" width="16" height="4.5" rx="2.25"/><path d="M4 16.5V11.5h12.5v5"/><path d="M5.5 11.5V7.5h4.5l1.8 4"/><path d="M15 11.5 21 4.5l6 3.5"/><path d="m27 8 1.8 5.2h-4.6Z"/></svg></span>';
  /* Health as a ring: the filled arc is the health out of 100, coloured by condition. */
  const ring = (v, st, sz, caption = false) => {
    const r = (sz - 8) / 2, c = 2 * Math.PI * r, off = v == null ? c : c * (1 - Math.max(0, Math.min(100, v)) / 100);
    const value = v == null ? '—' : v;
    const fontSize = caption ? 24 : Math.round(sz * (sz > 50 ? .27 : .32));
    return `<svg class="ring" width="${sz}" height="${sz}" viewBox="0 0 ${sz} ${sz}" role="img" aria-label="Health score ${v == null ? 'unknown' : v + ' out of 100'}"><circle cx="${sz / 2}" cy="${sz / 2}" r="${r}" class="rt"/>` +
      (v == null || (caption && v === 0) ? '' : `<circle cx="${sz / 2}" cy="${sz / 2}" r="${r}" class="rv" stroke="var(--${st})" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" style="--c:${c.toFixed(1)};--o:${off.toFixed(1)}" transform="rotate(-90 ${sz / 2} ${sz / 2})"/>`) +
      `<text x="50%" y="${caption ? '43%' : '50%'}" dy=".35em" text-anchor="middle" style="font-size:${fontSize}px">${value}</text>` +
      (caption ? '<text class="ring-caption" x="50%" y="68%" text-anchor="middle" textLength="51" lengthAdjust="spacingAndGlyphs">Score / 100</text>' : '') + '</svg>';
  };
  const pct = v => v == null ? '—' : v < 0.01 ? '<1%' : v > 0.99 ? '>99%' : Math.round(v * 100) + '%';
  const { machineName } = HC;
  const displayName = u => u.role === 'driver' && u.machine === 'hicore-node-1' ? machineName(u.machine) + ' driver' : u.name;
  const typeName = m => m.s === 'lab' ? 'Hydraulic excavator' : m.demo ? m.demo.name + ' · ' + m.demo.model : m.type;
  const demoName = m => m?.demo ? ' · ' + esc(m.demo.name) : '';
  const srcTag = m => m.bundle && !m.bundle.online ? '<span class="src live off">Offline</span>' : '';
  const smallHealth = (m, size) => ring(m.h, m.st, size);
  const RANK = { act: 0, plan: 1, nd: 2, ok: 3 };
  const site = m => HC.SITE[m.s] || HC.SITE.lab;

  /* ---------- display preferences and initial maintenance import ---------- */
  const KEY = 'hicore-dashboard-v2';   /* v2: machine IDs renumbered per customer, jobs carry bookings */
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { saved = {}; }
  /* A job is one service visit on one machine:
       s     'todo' (needs a mechanic) | 'sched' (booked) | 'done' | 'cx' (booking cancelled)
       mech  the certified mechanic's ID, or null for an outside mechanic; who = the mechanic's name; cert = HICORE-certified?
       due   the booked day; done = the day the job was done; conf = the mechanic has confirmed the booking
       note  what the customer said the problem is; rep = the job done record { found, did, parts, fault }
       fresh = recorded during service (not part of the sample history) */
  const freshJobs = () => HC.J0.map(j => { const { dueIn, doneIn, bookedAgo, ...rest } = j; return Object.assign(rest, { due: ymd(addD(dueIn)), booked: bookedAgo == null ? undefined : API.now() - bookedAgo * 6e4, done: doneIn != null ? ymd(addD(doneIn)) : null }); });
  function ymd(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
  const pd = s => { const [y, mo, da] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, mo - 1, da); };
  /* A booked job keeps the mechanic's ID; take the name from the current list so a renamed mechanic shows the same everywhere. */
  if (Array.isArray(saved.jobs)) for (const j of saved.jobs) if (j && j.mech && HC.MECH[j.mech]) j.who = HC.MECH[j.mech].name;
  const S = {
    showExcavators: saved.showExcavators !== false,
    showSample: typeof saved.showSample === 'boolean' ? saved.showSample : C.showSampleFleet !== false,
    poll: [5, 15, 30, 60].includes(saved.poll) ? saved.poll : (C.fleetRefreshSec || 30),
    rates: Object.assign({}, HC.R0, saved.rates || {}),
    alertState: saved.alertState || {},
    jobs: Array.isArray(saved.jobs) ? saved.jobs : saved.maintenanceMigrated ? [] : freshJobs(),
    live: {},
    api: { state: 'connecting', roster: [], lastOk: null }
  };
  let migrated = !!saved.maintenanceMigrated;
  function preferences() {
    try {
      const data = {showExcavators:S.showExcavators, showSample:S.showSample, poll:S.poll, alertState:S.alertState, maintenanceMigrated:migrated};
      if (!migrated) Object.assign(data, {jobs:saved.jobs, rates:saved.rates});
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch {}
  }
  const save = () => { maintenance.changed(); preferences(); };
  let sample = [];
  /* Demo replay: one sample machine develops a pump fault over a minute, for pitches. Never saved.
     Each customer replays it on one of their own healthy machines; the admin replays it on a Sample Mining
     machine, to show a pattern learned on other customers' machines being caught on a new one. */
  const DEMO_FOR = { SEM: 'SEM-0001', SMN: 'SMN-0004', SIP: 'SIP-0004' };
  const demoId = () => { const u = HC.auth.user(); return u && u.role === 'customer' ? DEMO_FOR[u.customer] : 'SMN-0004'; };
  const DM = { id: 'SEM-0001', dur: 60000, p: 0, on: false, playing: false, t0: 0, start: 0, crossed: {}, timer: 0 };
  /* ---------- who is signed in, and what they may see ---------- */
  const U = () => HC.auth.user();
  let custF = '';                       /* admin only: show one customer's machines */
  const openJob = j => j.s === 'todo' || j.s === 'sched';
  function sees(m) {
    const u = U(); if (!u || !m) return false;
    if (u.role === 'driver' || u.role === 'site') return HC.auth.sees(u, m);
    if (m.id.startsWith('hicore-node-') && u.role !== 'mechanic') return u.role === 'customer' ? u.customer === 'SEM' : !custF || custF === 'SEM';
    if (u.role === 'mechanic') return S.jobs.some(j => j.m === m.id && j.mech === u.mechanic && j.s !== 'cx');
    return HC.auth.sees(u, m) && (u.role !== 'admin' || !custF || m.id.slice(0, 3) === custF);
  }
  /* A sample machine the cloud also knows stays on sample data until the cloud has assessed it
     (condition other than nodata); after that the cloud's version replaces it. */
  const sampleIds = new Set(HC.sampleMachines({}).map(m => m.id));
  function allMachines() {
    const out = [];
    if (S.showSample || U()?.role === 'site') for (const m of sample) {
      const l = S.live[m.id];
      out.push(!l ? m : l.st !== 'nd' ? l : Object.assign({}, m, { cloud: 'waiting' }));
    }
    for (const l of Object.values(S.live)) if (!(S.showSample && sampleIds.has(l.id))) out.push(l);
    if (S.showExcavators) out.push(...EX.rows);
    return out;
  }
  const machines = () => allMachines().filter(sees);
  const visIds = () => new Set(machines().map(m => m.id));
  const custOf = m => HC.CUST[(m.id || m).startsWith('hicore-node-') ? 'SEM' : (m.id || m).slice(0, 3)] || { code: '', name: '' };
  const byKey = k => machines().find(m => m.key === k) || sample.find(m => m.key === k) || Object.values(S.live).find(m => m.key === k);
  const byId = id => machines().find(m => m.id === id) || sample.find(m => m.id === id) || Object.values(S.live).find(m => m.id === id);
  const jobOf = m => S.jobs.find(j => j.m === m.id && openJob(j));
  /* Sample machines a mechanic has serviced: back to healthy, relearning their normal. */
  function overrides() {
    const over = {};
    for (const j of S.jobs) if (j.fresh && j.s === 'done') over[j.m] = { f: null, fin: null, on: null, why: null, svcd: true,
      note: `Serviced on ${fd(pd(j.done))} by ${j.who}${j.cert ? '' : ' (outside mechanic)'}. HICORE is relearning this machine’s normal levels after the service.` };
    if (DM.on && !over[DM.id]) over[DM.id] = plus.demoFix();
    return over;
  }
  const rebuild = () => { sample = HC.sampleMachines(overrides()); };
  /* Rough spells, 30-day readings, market prices, currency, weather and the site log live in js/plus.js. */
  const plus = HC.plus({ S, U, $, esc, IC, SN, API, DM, fd, ft, nowD, addD, dayIdx, ymd, pd, site, num, machineName, machines, byId, jobOf, inr,
    hpd: m => hpd(m), readingsOf: m => readingsOf(m), offNorm: (a, b) => offNorm(a, b), toast: t => toast(t), byRank: (a, b) => byRank(a, b), render: () => render() });
  rebuild();

  /* ---------- alerts: sample ones from the data file, live ones from each live machine's state ---------- */
  const isFault = m => m.st === 'act' || m.st === 'plan';
  const liveSince = new Map();
  // Keep the first observation of an ongoing incident across subsequent cloud assessments.
  const diagnosis = m => Hydraulics.brief(m,API.now());
  function alertMessage(m) {
    const detail = diagnosis(m);
    if (detail) {
      const time = Rig.parts(m).find(x => x.key === detail.key)?.time;
      return [detail.summary, Hydraulics.actionFor(detail.key, m.st === 'act'),
        time?.planned && m.st !== 'act' ? (time.mid ? 'Within ' + time.short : 'Due now') : ''].filter(Boolean).join(' · ');
    }
    return [Rig.outlook(m) || Rig.summary(m), m.st === 'act' ? 'Arrange an urgent inspection.' : 'Plan an inspection.'].join(' · ');
  }
  const snapshot = j => plus.jobNotes(j) + (j.diagnosis ? '<div class="work-evidence"><b>At booking · Suggested checks</b><div>'+esc(j.diagnosis)+'</div><button class="btn" type="button" data-brief="'+esc(j.id)+'">Save mechanic brief</button></div>' : '');
  function trackAlert(m) {
    const old = liveSince.get(m.id);
    const signature = diagnosis(m)?.token || '';
    if (!isFault(m)) liveSince.delete(m.id);
    else if (!old || old.st !== m.st || old.f !== m.f || (signature && old.signature !== signature))
      liveSince.set(m.id, { st: m.st, f: m.f, signature, at: Date.parse(m.assessedAt) || API.now() });
    return m;
  }
  function alerts(vis = visIds()) {
    const list = [];
    if (S.showSample) for (const a of HC.A0) {
      const m = sample.find(x => x.id === a.m);
      list.push(Object.assign({ t: new Date(API.now() - a.ago * 6e4) }, a, a.pat ? { msg: HC.patternMsg(a.f, m && m.type) } : {}, S.alertState[a.id] || {}));
    }
    if (DM.on) for (const st of ['plan', 'act']) if (DM.crossed[st]) {
      const id = 'DM-' + st;
      list.push(Object.assign({ id, m: DM.id, st, f: 'pump', s: 'new', pat: st === 'plan' ? 1 : 0, t: new Date(DM.crossed[st]),
        msg: st === 'act' ? 'Became urgent: health below 40, pump wearing out' : HC.patternMsg('pump', (sample.find(x => x.id === DM.id) || {}).type) }, S.alertState[id] || {}));
    }
    for (const m of [...Object.values(S.live), ...EX.rows]) {
      if (m.bundle && !m.bundle.online && !m.linkOff) {
        const last = m.bundle.live || m.bundle.history.at(-1);
        const stamp = last?.ts_epoch_ms, mismatch = m.bundle.mismatch;
        const id = (mismatch ? 'PROFILE-' : 'OFF-') + m.id + '-' + (mismatch ? last?.profile_hash : stamp ?? 'waiting');
        const msg = mismatch ? 'Readings paused. Contact HICORE support.' :
          last ? 'The unit has stopped sending data. Check power and network connectivity.' : 'No readings yet. Check that the unit is connected.';
        list.push({ id, m: m.id, st: mismatch ? 'sc' : 'nd', s: 'new', live: true,
          t: Number.isFinite(stamp) ? new Date(stamp) : null, msg, ...S.alertState[id] });
      }
      if (m.sensor && m.bundle) {
        const id = 'SC-' + m.id + '-' + m.sensor;
        list.push(Object.assign({ id, m: m.id, st: 'sc', s: 'new', live: true, t: new Date(m.bundle.live.ts_epoch_ms),
          msg: m.sensor + ' · ' + m.sensorWhy }, S.alertState[id] || {}));
      }
      if (m.st !== 'act' && m.st !== 'plan') continue;
      const id = `${m.demo ? 'DEMO' : 'LV'}-${m.id}-${m.st}-${m.f || 'x'}` + (m.bundle ? '-' + liveSince.get(m.id)?.at : '');
      const fx = m.f && HC.F[m.f];
      list.push(Object.assign({ id, m: m.id, st: m.st, f: m.f, s: 'new', live: !m.demo,
        t: new Date(liveSince.get(m.id)?.at || API.now()),
        msg: m.demo ? m.demo.name + ' · ' + demoIssue(m) : m.bundle ? alertMessage(m) : (m.st === 'act' ? 'Inspect: ' : 'Plan a service: ') + (fx ? fx.short.toLowerCase() : 'see machine page') }, S.alertState[id] || {}));
    }
    for (const a of plus.alerts()) list.push({ ...a, ...S.alertState[a.id] });
    /* An operator's note reaches the owner even when the sample fleet is switched off. */
    return list.filter(a => vis.has(a.m) || a.note && sees(byId(a.m))).sort((a, b) => b.t - a.t);
  }
  const openAlerts = () => alerts().filter(a => a.s !== 'closed');

  /* ---------- service window: one text for sample days, live operating hours, or "now" ---------- */
  const hpd = m => site(m).hpd || 10;
  function win(m) {
    const v = m.svc; if (!v) return '';
    if (v.kind === 'now') return 'Inspect now';
    if (v.kind === 'days') return `${fd(addD(v.lo))} – ${fd(addD(v.hi))}`;
    return `${fd(addD(Math.max(1, Math.floor(v.lo / hpd(m)))))} – ${fd(addD(Math.ceil(v.hi / hpd(m))))}`;
  }
  function winSub(m) {
    const v = m.svc; if (!v) return '';
    if (v.kind === 'now') return 'it has reached its service limit';
    if (v.kind === 'days') return `about ${Math.round(v.lo * hpd(m))}–${Math.round(v.hi * hpd(m))} operating hours at ${hpd(m)} h a day`;
    return `${v.lo}–${v.hi} operating hours, at about ${hpd(m)} h a day`;
  }
  /* Short phrase for sentences: 'service by Fri 18 Dec', 'service within 50-100 operating hours', 'inspection now'. */
  function byWhen(m) {
    const v = m.svc; if (!v) return '';
    if (v.kind === 'now') return 'inspection now';
    return 'service by ' + win(m).split(' – ').pop();
  }
  const daysLo = m => !m.svc ? Infinity : m.svc.kind === 'now' ? 0 : m.svc.kind === 'days' ? m.svc.lo : m.svc.lo / hpd(m);
  const byRank = (a, b) => RANK[a.st] - RANK[b.st] || (!!b.sensor - !!a.sensor) || daysLo(a) - daysLo(b) || (a.h == null ? 101 : a.h) - (b.h == null ? 101 : b.h);

  let tt;
  const toast = t => { const e = $('toast'); e.textContent = t; e.hidden = false; clearTimeout(tt); tt = setTimeout(() => { e.hidden = true; }, 2600); };

  /* Calendar offsets use the same local dates and operating hours as win(). */
  const endDay = m => !m.svc ? null : m.svc.kind === 'now' ? 0 :
    m.svc.kind === 'days' ? m.svc.hi : Math.ceil(m.svc.hi / hpd(m));
  const maintenance = HC.maintenance(S, saved, () => U()?.customer || custF, () => {
    if (!migrated) { migrated = true; preferences(); }
    if (!$('rt').contains(document.activeElement)) ratesForm();
    rebuild();
    render();
  }, toast);
  const {rateFor} = maintenance;
  const confirmed = j => !!j.rep && Object.hasOwn(HC.F, j.rep.fault);
  const repairCost = j => confirmed(j) && HC.COST[j.rep.fault];
  const duration = mins => mins == null ? '' : mins < 1 ? '<1 min' : mins < 60 ? Math.floor(mins) + ' min' :
    mins < 1440 ? Math.floor(mins / 60) + ' h' : Math.floor(mins / 1440) + ' d';
  const percent = (n, total) => total ? Math.round(100 * n / total) + '%' : '—';

  function totals(fleet, days = 30) {
    const ids = new Set(fleet.map(m => m.id));
    const closed = S.jobs.filter(j => ids.has(j.m) && j.s === 'done');
    const today = ymd(nowD()), from = days ? ymd(addD(1 - days)) : '';
    const visits = closed.filter(j => j.done && j.done >= from && j.done <= today && ymd(pd(j.done)) === j.done);
    const done = visits.filter(repairCost);
    const open = fleet.filter(m => isFault(m) && HC.COST[m.f]);
    const value = (c, id) => c.b(rateFor(id)) - c.e(rateFor(id));
    const saved = done.reduce((sum, j) => sum + value(repairCost(j), j.m), 0);
    const stake = open.reduce((sum, m) => sum + value(HC.COST[m.f], m.id), 0);
    return { done, visits, open, saved, stake, closed: closed.length,
      hits: closed.filter(confirmed).length, reporting: fleet.filter(m => m.st !== 'nd' && !m.linkOff).length };
  }

  /* One entry per reason. Renderers count distinct machines. No state changes or DOM work. */
  function blockers(fleet = machines(), notices = alerts(), jobs = S.jobs, now = nowD()) {
    const out = [], free = new Map();
    const age = t => t == null ? null : Math.max(0, (now - t) / 6e4);
    const available = (x, end) => {
      if (!free.has(x.id)) free.set(x.id, freeDays(x));
      return free.get(x.id).some(d => d <= end);
    };
    for (const m of fleet) {
      const alertAge = st => age(notices.find(a => a.m === m.id && a.st === st && a.s !== 'closed')?.t);
      const visits = jobs.filter(j => j.m === m.id && openJob(j));
      const booked = visits.filter(j => j.s === 'sched');
      const end = endDay(m), lead = site(m).lead;
      const add = (severity, reason, minutes, instruction, j) => {
        const mechanic = j && HC.MECH[j.mech];
        out.push({ machineId: m.id, severity, reason, minutes, jobId: j?.id,
          nextCall: { person: mechanic || lead, role: mechanic ? 'Assigned mechanic' : 'Site supervisor', instruction } });
      };
      if (m.st === 'act' && !visits.length) add(4, 'Unbooked', alertAge('act'), 'Arrange an urgent inspection.');
      if (m.st === 'act' && visits.some(j => j.s === 'todo') && !booked.length)
        add(4, 'Needs mechanic', alertAge('act'), 'Assign a mechanic to the open job.');
      for (const j of booked) {
        const due = dayIdx(pd(j.due));
        if (pd(j.due) < day0(now)) add(5, 'Overdue', -due * 1440, 'Check whether the visit happened and agree on the next step.', j);
        if (isFault(m) && end != null && due > end)
          add(5, 'Booked after window', (due - end) * 1440, 'Move the visit forward to ' + fd(addD(end)) + ' or earlier.', j);
        if (!j.conf) add(3, 'To confirm', age(j.booked), 'Confirm the visit for ' + fd(pd(j.due)) + '.', j);
      }
      // An existing in-window booking already holds the slot, even if confirmation is pending.
      const held = booked.some(j => dayIdx(pd(j.due)) >= 0 && (end == null || dayIdx(pd(j.due)) <= end));
      if (isFault(m) && !held) {
        const team = mechsFor(m);
        if (!team.length || (end != null && end <= HC.CAL_DAYS && !team.some(x => available(x, end))))
          add(4, end == null ? 'No mechanic assigned to site' : 'No mechanic in time', alertAge(m.st),
            end == null ? 'Arrange local cover.' : 'Find alternative cover by ' + fd(addD(end)) + '.');
      }
      if (m.st === 'nd' && !m.linkOff) add(2, m.last == null ? 'No readings' : 'Offline', m.last, 'Check unit power, signal and the last upload.');
      if (m.sensor) add(2, 'Sensor check', alertAge('sc'), 'Check the ' + m.sensor + ' sensor. ' + (m.sensorWhy || m.sensorVal || ''));
    }
    return out.sort((a, b) => b.severity - a.severity);
  }

  function decisions(fleet) {
    const issues = blockers(fleet), fcs = {};
    for (const it of HC.PRICE_ITEMS) fcs[it.k] = HC.priceSeries(it.k, S.rates[it.k] || 1, 180, 84).fc;
    const rows = fleet.map(m => {
      const list = issues.filter(x => x.machineId === m.id), first = list[0];
      const job = jobOf(m), end = endDay(m);
      const points = isFault(m) && HC.COST[m.f] ? waitCurve(m, S.rates, fcs) : null;
      const extra = points ? points[4].cost - points[0].cost : null;
      const urgency = (m.st === 'act' ? 4 : m.st === 'plan' ? 2 : 1) / (1 + Math.max(0, end ?? 30));
      const label = first?.reason || (job?.s === 'sched' ? 'Confirmed' : isFault(m) ? 'To book' : 'Not connected');
      const nextCall = first?.nextCall || { person: HC.MECH[job?.mech] || site(m).lead,
        role: HC.MECH[job?.mech] ? 'Assigned mechanic' : 'Site supervisor',
        instruction: job?.s === 'sched' ? 'Check parts and site access for the visit.' : 'Discuss ' + (HC.F[m.f]?.job || 'the cloud connection') + '.' };
      return { m, list, label, nextCall, end, extra, urgency, severity: first?.severity || 0 };
    });
    return { rows, blocked: rows.filter(r => r.severity).length, ...totals(fleet) };
  }
  const byDecision = (a, b) => b.severity - a.severity || RANK[a.m.st] - RANK[b.m.st] ||
    (a.end ?? Infinity) - (b.end ?? Infinity) || b.extra - a.extra || a.m.id.localeCompare(b.m.id);
  const score = row => row.urgency * Math.max(0, row.extra || 0);
  function blockerText(issue) {
    const d = duration(issue.minutes);
    if (!d) return issue.reason;
    if (issue.reason === 'Booked after window') return issue.reason + ' by ' + d;
    if (issue.reason === 'Overdue') return d + ' overdue';
    if (issue.reason.startsWith('No mechanic')) return issue.reason;
    return issue.reason + (issue.reason === 'To confirm' ? ' · waiting ' : ' for ') + d;
  }
  function partsLine({ m, end }) {
    const days = HC.F[m.f]?.partLeadDays;
    if (!days || !isFault(m)) return '';
    const j = jobOf(m), due = j?.s === 'sched' ? dayIdx(pd(j.due)) : null;
    const target = Math.min(end ?? Infinity, due ?? Infinity);
    const when = !Number.isFinite(target) ? 'Check stock' : target <= days ? 'Order now' : 'Order by ' + fd(addD(target - days));
    return `<p class="parts">Parts · ${when} · ${days} d lead</p>`;
  }

  function productHealth(id) {
    const panel = $(id);
    panel.hidden = U()?.role !== 'admin';
    if (panel.hidden) { panel.replaceChildren(); return; }
    // Product health covers the entire admin portfolio, independent of local Today filters.
    const fleet = allMachines().filter(m => HC.auth.sees(U(), m)), t = totals(fleet);
    const portfolio = new Set(fleet.map(m => m.id));
    // Count one service case per machine, so a plan escalating to Act now is not counted twice.
    const cases = new Map();
    for (const a of alerts(portfolio)) {
      if (a.s !== 'closed' && (a.st === 'act' || a.st === 'plan')) cases.set(a.m, a);
    }
    const response = [], now = API.now();
    let booked = 0;
    for (const a of cases.values()) {
      const visit = S.jobs.find(j => j.m === a.m && j.s === 'sched');
      if (visit) booked++;
      if (!visit || visit.booked) response.push(Math.max(0, (visit?.booked || now) - a.t) / 6e4);
    }
    const avg = response.length ? duration(response.reduce((s, x) => s + x, 0) / response.length) : '—';
    const metrics = [['Reporting', percent(t.reporting, fleet.length)], ['Alerts booked', percent(booked, cases.size)],
      ['Avg. response age', avg], ['Fault precision', percent(t.hits, t.closed)], ['Protected (30 d)', inr(t.saved)]];
    panel.innerHTML = `<h2>Product health <small>All customers</small></h2><dl class="ctx" title="Response age runs from the first open service alert to booking, or to now while unbooked. Unknown booking times are excluded. Precision counts confirmed faults out of all completed jobs.">` +
      metrics.map(([label, value]) => `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('') + '</dl>';
  }

  /* A contact stays in memory only until sign-out or reload. Demo numbers are never dialled. */
  const contacts = new Map();
  const demoNumber = phone => /^(?:\+?1)?20255501\d\d$/.test(phone.replace(/\s/g, ''));
  function contactFor(row) {
    const who = custOf(row.m);
    return contacts.get(who) || (who.phone && !demoNumber(who.phone) ? who.phone : '');
  }
  function callButton(row) {
    const who = custOf(row.m), phone = contactFor(row);
    const label = esc('Call owner · ' + who.name + ' · ' + machineName(row.m.id));
    return phone ? `<a class="btn" href="tel:${esc(phone.replace(/\s/g, ''))}" aria-label="${label}">Call owner</a>` :
      `<button class="btn" type="button" data-call="${esc(row.m.id)}" aria-haspopup="dialog" aria-label="${label}">Call owner</button>`;
  }
  function showContact(id) {
    const m = machines().find(x => x.id === id);
    if (!m) return;
    const row = decisions([m]).rows[0], person = custOf(m);
    $('call-title').textContent = 'Call owner · ' + machineName(m.id);
    const owner = HC.auth.users().find(u => u.role === 'customer' && u.customer === person.code);
    $('call-name').textContent = [owner?.name, person.name, site(m).short].filter(Boolean).join(' · ');
    $('call-task').textContent = [...row.list.map(blockerText), row.nextCall.instruction].join(' · ');
    const input = $('call-phone'), dial = $('dial');
    input.value = contactFor(row);
    $('call-info').textContent = "Enter the owner’s phone number. It stays in this tab until reload or sign-out.";
    input.oninput = () => {
      const number = input.value.replace(/[\s()-]/g, '');
      dial.hidden = !/^\+?[1-9]\d{6,14}$/.test(number) || demoNumber(number);
      if (dial.hidden) dial.removeAttribute('href');
      else dial.href = 'tel:' + number;
    };
    input.oninput();
    dial.onclick = () => { contacts.set(person, dial.getAttribute('href').slice(4)); $('contact').close(); today(); };
    $('contact').showModal();
  }
  $('call-close').onclick = () => $('contact').close();


  // Preserve keyboard focus when live updates reorder the attention queue.
  const previousLists = new Map();
  function updateList(id, html) {
    if (previousLists.get(id) === html) return;
    const box = $(id), focus = document.activeElement;
    const item = box.contains(focus) && focus.closest('article,li');
    const index = item && [...item.querySelectorAll('a,button,summary')].indexOf(focus);
    const key = item && item.querySelector('a')?.hash;
    const open = new Set([...box.querySelectorAll('details[data-readings][open]')].map(el => el.dataset.readings));
    previousLists.set(id, html);
    box.innerHTML = html;
    if (open.size) for (const el of box.querySelectorAll('details[data-readings]')) el.open = open.has(el.dataset.readings);
    if (key) {
      const next = [...box.querySelectorAll('article,li')].find(x => x.querySelector('a')?.hash === key);
      (next?.querySelectorAll('a,button,summary')[index] || $(id === 'tc' ? 'attention' : 'gq')).focus({ preventScroll: true });
    }
  }

  /* ================= TODAY ================= */
  let blockedOnly = false, filt = '', sortBy = 'p', siteF = '', query = '';
  function fillSiteSelect() {
    const used = new Set(machines().map(m => m.s));
    if (!used.has(siteF)) siteF = '';
    $('si').innerHTML = '<option value="">All sites</option>' + HC.SITES.filter(x => used.has(x.id)).map(x => `<option value="${x.id}"${x.id === siteF ? ' selected' : ''}>${x.id === 'lab' ? 'Monitored excavators · Chennai' : esc(x.short)}</option>`).join('');
  }
  function actBtns(m, onPage) {
    const j = jobOf(m), al = onPage && alerts().find(a => a.m === m.id && a.s === 'new');
    let b = '';
    const mech = (U() || {}).role === 'mechanic';
    if (m.st === 'nd' && !m.linkOff && !mech) b += onPage
      ? '<button class="btn" type="button" data-check-unit aria-controls="mcx">Check the unit</button>'
      : `<a class="btn" href="#m-${esc(m.key)}">Check the unit</a>`;
    else if (j && j.s === 'sched') b += `<a class="btn" href="#m-${esc(m.key)}" data-svc="1">${esc(j.who.split(' ')[0])}, ${fd(pd(j.due))}${j.conf ? '' : ' (to confirm)'}</a>`;
    else if ((m.st === 'act' || m.st === 'plan') && (m.f || (m.bundle && Rig.focus(m))) && !mech) b += `<button class="btn pri" type="button" data-bk="${esc(m.key)}">Book a mechanic</button>`;
    if (onPage && al) b += `<button class="btn" type="button" data-ack="${esc(al.id)}">Mark as seen</button>`;
    /* Today cards always have something in the action row, so every card's bottom edge lines up. */
    if (!onPage && !b) b = `<a class="btn ghost" href="#m-${esc(m.key)}">View details</a>`;
    return b;
  }
  function cloudMachines(all) {
    const nodes = all.filter(m => m.id.startsWith('hicore-node-')).sort((a,b) => a.id.localeCompare(b.id));
    const box = $('owner-cloud');
    box.hidden = !nodes.length;
    if (!nodes.length) { $('cloud-machines').replaceChildren(); return; }
    $('owner-title').textContent = 'Machine health & failure risk';
    $('cloud-only').textContent = siteF === 'lab' ? 'All sites' : 'Monitored excavators';
    $('cloud-only').title = siteF === 'lab' ? 'Include all sites' : 'Show the five monitored machines, including any that have stopped reporting.';
    const count = nodes.filter(m => m.st !== 'nd').length;
    const notices = openAlerts().filter(a => nodes.some(m => m.id === a.m));
    const high = notices.filter(a => a.st === 'act').length;
    const state = nodes.some(m => m.linkOff) ? 'Cloud connection unavailable' : count + ' of ' + nodes.length + ' reporting';
    if ($('cloud-state').textContent !== state) $('cloud-state').textContent = state;
    const open = notices.length;
    $('cloud-high').textContent = high ? high + (high === 1 ? ' high alert' : ' high alerts') : open + (open === 1 ? ' open alert' : ' open alerts');
    $('cloud-high').dataset.high = high ? 'high' : 'open';
    const markup = nodes.map(m => {
      const label = Rig.source(m);
      const last = m.bundle?.live || m.bundle?.history.at(-1);
      const temp = last && !m.bundle.mismatch ? Rig.readingsFor(last).oil_temp_c : null;
      const oil = Number.isFinite(temp) ? ' · Oil ' + num(temp, 1) + ' °C' : '';
      const line = m.st === 'nd' ? m.linkOff ? 'Check connection' : m.bundle?.mismatch ? 'Readings paused. Contact HICORE support.' : m.last == null ? 'Waiting for data' : 'Last ' + ago(m.last) + oil :
        m.sensor ? m.sensor + ' check' : Rig.outlook(m) || [isFault(m) && Rig.summary(m), 'Forecast not ready yet'].filter(Boolean).join(' · ');
      const status = m.bundle?.mismatch || (m.sensor && m.st === 'ok') ? 'sc' : m.st;
      return `<a href="#m-${esc(m.key)}"><strong>${esc(machineName(m.id))}</strong><small>${label}</small>${chip(status)}<small>${esc(line + (m.st === 'nd' ? '' : oil))}</small></a>`;
    }).join('');
    // Polling must not remove a focused machine link.
    const active = $('cloud-machines').contains(document.activeElement) && document.activeElement.hash;
    if ($('cloud-machines').innerHTML !== markup) {
      $('cloud-machines').innerHTML = markup;
      if (active) [...box.querySelectorAll('a')].find(a => a.hash === active)?.focus({preventScroll:true});
    }
  }
  const cardStatus = m => m.sensor && m.st === 'ok' ? 'sc' : m.st;
  const machineChip = m => m.bundle?.online && m.st === 'ok' && !m.sensor && !m.bundle.currentForecast
    ? `<span class="chip nd">${IC.nd}${m.bundle.live?.pump_on ? 'Awaiting forecast' : 'Pump stopped'}</span>`
    : chip(cardStatus(m));
  function cardCounts(ms) {
    const counts = { act: 0, plan: 0, ok: 0, nd: 0 };
    for (const m of ms) {
      const st = cardStatus(m);
      counts[st] = (counts[st] || 0) + 1;
    }
    return counts;
  }

  function demoIssue(m) {
    const events = (m.bundle?.outlook || m.outlook)?.events;
    if (events && (m.bundle || EX.state === 'ready')) {
      for (const key of ['pump_failure','filter_failure','pump_wear','filter_clogging','oil_degradation']) {
        const e = events[key];
        if (e?.state === 'elevated') return EX.events[key] + ' risk · next ' + e.hours + ' h';
        if (e?.state === 'indicated') return EX.events[key] + ' indicated';
      }
    }
    return ({pump:'Pump inspection',filter:'Filter inspection',oil:'Oil quality check'})[m.f] || 'Service check';
  }

  function machineIssue(m, signal) {
    if (m.bundle?.mismatch) return 'Readings paused';
    if (m.st === 'nd') return m.linkOff ? 'Not connected' : 'No current readings';
    if (m.sensor === 'Pressure and flow' && m.sensorWhy) {
      const pressure = m.readings?.pump_dp_bar, limit = Rig.rules?.profile?.relief;
      return pressure > limit ? 'Pump pressure ' + num(pressure, 2) + ' bar exceeds the ' + limit + ' bar limit. Check the setting and units.' : m.sensorWhy;
    }
    if (m.sensor) return m.sensor + ' sensor check';
    if (m.bundle && !isFault(m) && !m.bundle.currentForecast) return Rig.summary(m);
    if (isFault(m) && (m.demo || (m.bundle?.outlook && !signal?.issue))) return demoIssue(m);
    if (isFault(m)) return m.bundle ? signal?.issue || Rig.parts(m).filter(p => p.rank > 0).map(p => p.name).join(' / ') || 'Inspection needed' : HC.F[m.f]?.short || 'Inspection needed';
    return m.learning ? 'Learning normal levels' : 'Working normally';
  }

  function lastReport(m) {
    if (m.bundle?.mismatch) return 'Readings paused. Contact HICORE support.';
    if (m.linkOff) return 'Cloud connection unavailable';
    if (m.last == null) return 'Waiting for the first reading';
    const last = m.bundle?.live || m.bundle?.history.at(-1);
    return 'Last data ' + since(m.last, last?.ts_epoch_ms);
  }

  function machineEvidence(m, signal) {
    if (m.demo && m.activity.phase === 'Parked') return 'Parked · last operating assessment';
    if (m.st === 'nd' && !signal?.issue) return '';
    if (m.sensor) return m.sensorWhy || m.sensorVal || 'Check the sensor connection';
    if (signal) return signal.name + ' ' + signal.value.replace(' ', '\u00a0');
    if (m.st === 'nd' || m.bundle) return '';
    const r = fleetReading(m);
    if (!r || !isFault(m)) return '';
    return r.name + ' ' + r.amount + '\u00a0' + r.unit + (r.normal != null ? ' · usual ' + r.normal : '');
  }

  function fleetReading(m) {
    const key = { pump: 'vib', filter: 'dp', contam: 'part', heat: 'temp', cav: 'vib', water: 'part', oil: 'part' }[m.f] || 'flow';
    const [v, normal] = readingsOf(m)[key] || [];
    if (!Number.isFinite(v)) return null;
    const [, name, unit, dp] = readingInfo(m, key);
    return {name, unit, amount:num(v, dp), normal:Number.isFinite(normal) ? num(normal, dp) : null};
  }

  function serviceLine(m) {
    if (m.st === 'nd') return lastReport(m);
    if (m.sensor) return 'Have the sensor and its connection checked.';
    if (m.svc?.kind === 'now' || (m.bundle && m.st === 'act')) return 'Arrange an inspection now.';
    if (m.bundle) return Rig.outlook(m) || (isFault(m) ? 'Arrange an inspection. Service forecast not ready yet.' : 'Service forecast not ready yet.');
    if (m.svc) return (m.st === 'act' ? 'Service by ' : 'Plan service by ') + win(m);
    return isFault(m) ? 'Arrange an inspection.' : 'Follow the routine service schedule.';
  }

  // The owner view reads the same assessment and event bands as the machine page.
  const cardEvents = [
    ['pump_failure','pump','Pump failure','Failure'],
    ['filter_failure','filter','Filter failure','Failure'],
    ['pump_wear','pump','Pump wear','Wear'],
    ['filter_clogging','filter','Filter clogging','Clogging'],
    ['oil_degradation','oil','Oil degradation','Degradation']
  ];
  const underLoadNeeded = m => m.activity?.phase === 'Parked' || m.bundle?.live?.pump_on === false;
  function ownerForecast(m) {
    if (m.st === 'nd' || m.sensor || m.bundle?.mismatch || underLoadNeeded(m) || (m.demo && EX.state !== 'ready')) return [];
    const events = (m.demo ? m.outlook : m.bundle?.outlook)?.events;
    return cardEvents.flatMap(([key, part, name, short]) => {
      const e = events?.[key];
      if (!e || !Object.hasOwn(Hydraulics.stateNames, e.state) || !Number.isFinite(e.hours) ||
          e.hours < 0 || (e.hours === 0 && e.state !== 'indicated')) return [];
      return [{part, name, short, state:e.state, hours:e.hours}];
    });
  }

  function cardHealth(m) {
    if (m.st === 'nd' || m.sensor || m.bundle?.mismatch || (m.demo && EX.state === 'paused') || !Number.isFinite(m.h)) return '';
    return `<span class="card-health">${ring(m.h, m.st, 86, true)}</span>`;
  }

  function nodeTiming(m) {
    if (m.st === 'nd') return '—';
    if (m.st === 'act') return 'Inspect now · 0 h';
    if (m.sensor) return 'Check sensor';
    const time = Rig.focus(m)?.time;
    if (m.st === 'plan' && time?.noDeadline) return 'Plan inspection · Est. life ' + time.short;
    return time?.short || (m.st === 'plan' ? 'Plan inspection' : 'Pending');
  }

  function ownerDetail(m, part) {
    const b = m.bundle;
    if (!b?.online || !part || m.sensor || !isFault(m) || !b.currentForecast?.trained || !b.currentForecast.events || !b.outlook) return null;
    return Hydraulics.diagnostic(b.currentForecast, b.live, part.key);
  }

  // Keep the forecast horizon separate from the service deadline.
  function ownerFocus(m, signal, part, booked) {
    if (m.sensor || m.bundle?.mismatch) return `<div class="machine-state">${esc(machineIssue(m, signal))}</div>`;
    const events = ownerForecast(m);
    const event = events.find(e => e.state === 'indicated' || e.state === 'elevated') ||
      (!isFault(m) && events.find(e => e.state === 'watch'));
    const target = {pump:'pump', filter:'oil filter', oil:'hydraulic oil'}[m.f];
    const now = m.st === 'act' || m.svc?.kind === 'now';
    let title = isFault(m) && target && !signal?.issue ? 'Check the ' + target : machineIssue(m, signal);
    let outlook = '';
    const detail = ownerDetail(m, part);
    if (detail) {
      title = detail.title;
      outlook = detail.forecast || detail.reason;
    } else if (event) {
      title = event.state === 'indicated' ? 'Signs of ' + event.name.toLowerCase() : event.name + ' risk';
      outlook = event.state === 'indicated' ? 'Indicated by current readings' :
        (event.state === 'watch' ? 'Watch over the next ' : 'Next ') + event.hours + ' operating hours';
    } else if (m.demo && EX.state === 'paused') {
      outlook = 'Waiting for fresh readings';
    } else if (underLoadNeeded(m)) {
      outlook = m.svc?.kind === 'hours' ? 'Inspection in ' + m.svc.lo + '–' + m.svc.hi + ' operating hours' : 'Forecast resumes under load';
    } else if (m.bundle && !events.length && !part?.time) {
      outlook = Hydraulics.collecting(m.bundle.assessment);
    } else if (events.length === cardEvents.length && !isFault(m)) {
      outlook = 'Low risk across pump, filter and oil';
    }
    let service = '';
    if (detail) service = Hydraulics.actionFor(part.key, now) + (now ? ' · 0 h' : part.time ? (part.time.planned ? (part.time.mid ? ' · Within ' + part.time.short : ' · Due now') : ' · Est. life ' + part.time.short) : '');
    else if (now) service = 'Inspect now';
    else if (part?.time && !underLoadNeeded(m)) service = part.name + (part.time.mid > 0 ? (part.time.planned?' · Check within '+part.time.short:' · Est. ' + part.time.short + ' remaining') : ' · Service due now');
    else if (m.svc && !booked) service = 'Service by ' + win(m).split(' – ').pop();
    if (m.bundle && !m.sensor && !now) {
      const {saved, score, life, component} = nodeFigures(m);
      if (saved && Number.isFinite(score)) outlook = 'Last health ' + score + '/100' + (life ? ' · ' + component + ' check in ' + life : '');
    }
    return `<div class="hydraulic-focus">${cardHealth(m)}<div class="hydraulic-copy">
      <div class="machine-state">${esc(title)}</div>
      ${outlook && outlook !== title ? `<span>${esc(outlook)}</span>` : ''}
      ${service ? `<strong>${esc(service)}</strong>` : ''}
    </div></div>`;
  }

  function hydraulicReadings(m, signal) {
    const saved = m.st === 'nd';
    if (m.linkOff || m.bundle?.mismatch || (!m.bundle && (m.sensor || saved)) || (m.demo && EX.state === 'paused')) return '';
    const last = m.bundle?.live || m.bundle?.history.at(-1);
    const readings = saved && last ? Rig.readingsFor(last) : m.readings;
    const channels = m.bundle ? HC.rigChannels : channelsFor(m);
    const sample = m.src === 'sample' ? readingsOf(m) : null;
    const values = channels.map(([key, name, unit, dp, field]) => {
      const v = sample ? sample[key]?.[0] : readings?.[field];
      const label = {rise:'Pump pressure difference', dp:'Filter pressure drop',
        part:field === 'oil_cleanliness_iso4um' ? 'Oil contamination' : name}[key] || name;
      const displayUnit = field === 'oil_cleanliness_iso4um' ? 'ISO (est.)' : unit;
      return [label, Number.isFinite(v) ? num(v, dp) + ' ' + displayUnit : '—'];
    });
    const count = values.filter(([,v]) => v !== '—').length;
    if (!count) return '';
    const keyReading = !saved && !m.sensor && !underLoadNeeded(m) && signal && values[channels.findIndex(([, name]) => name === signal.name)];
    const summary = keyReading && keyReading[1] !== '—'
      ? `<span>${esc(keyReading[0])}</span><strong>${esc(keyReading[1])}</strong>`
      : `<span>${saved ? 'Last recorded readings' : 'Hydraulic readings'} · ${count}</span>`;
    return `<details class="hydraulic-readings" data-readings="${esc(m.key)}">
      <summary>${summary}</summary>
      ${!saved && !m.sensor && underLoadNeeded(m) ? '<p>Forecasts resume when the hydraulics are under load.</p>' : ''}
      <dl>${values.map(([label, v]) => `<div><dt>${esc(label)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    </details>`;
  }

  function metric(label, value, unit = '') {
    return `<span class="fleet-metric"><span>${esc(label)}</span><strong>${esc(value ?? '—')}${unit && value != null ? ` <small>${esc(unit)}</small>` : ''}</strong></span>`;
  }

  function nodeFigures(m) {
    const saved = !m.sensor && Rig.savedForecast(m.bundle);
    const score = saved ? saved.score : m.h;
    const parts = !m.sensor && (saved || m.bundle?.currentForecast) ? Rig.overviewParts(m, saved) : [];
    const lives = parts.filter(x => x.rank >= 0 && x.time?.planned).sort((a, b) => a.time.mid - b.time.mid);
    const life = lives[0]?.time.short;
    const component = lives.length === 3 && lives.every(x => x.time.short === life) ? 'All parts' : lives[1]?.time.short === life ? 'Multiple parts' : lives[0]?.name;
    return {saved, score, life, component};
  }

  function cardMetrics(m, signal) {
    if (m.sensor || m.bundle?.mismatch) return '';
    const past = m.st === 'nd';
    const {saved, score, life} = nodeFigures(m);
    const reading = m.bundle ? signal : past || m.activity?.phase === 'Parked' ? null : fleetReading(m);
    const label = {'Filter pressure differential':'Filter ΔP', 'Pump pressure differential':'Pump ΔP',
      'Hydraulic oil level':'Oil level'}[reading?.name] || reading?.name;
    const cells = [];
    if (!past || Number.isFinite(score)) cells.push(metric(saved ? 'Last health' : 'Health', score, '/ 100'));
    if (life) cells.push(metric(saved ? 'Check at last reading' : 'Next check', life));
    if (reading) {
      // Use the last measurement only in the clearly dated, offline state.
      const short = {'Pump vibration':'vibration', 'Oil contamination':'oil ISO', 'Oil temperature':'oil temp', 'Oil flow':'oil flow'};
      cells.push(metric(past ? 'Last ' + (short[label] || label) : label, reading.amount, reading.unit));
    }
    if (m.activity?.phase === 'Parked' && !past) cells.push(metric('Activity','Parked'));
    return cells.length ? `<div class="fleet-metrics">${cells.join('')}</div>` : '';
  }

  function bookingWarning(j, end) {
    if (j?.s !== 'sched') return '';
    const due = dayIdx(pd(j.due));
    const warning = due < 0 ? 'Overdue' : end != null && due > end ? 'Booked after service window' : '';
    return warning ? `<b class="job-late">${IC.act}${warning}</b>` : '';
  }

  function machineCard(m, driver = false) {
    const offline = m.st === 'nd', st = cardStatus(m);
    const signal = Rig.cardSignal(m);
    const j = jobOf(m), visit = j?.s === 'sched';
    const archived = offline && Rig.savedForecast(m.bundle);
    const part = !offline && Rig.focus(m);
    const place = [m.demo?.name, site(m).short].filter(Boolean).join(' · ');
    const age = offline ? lastReport(m) : m.src === 'sample' ? 'Fleet record' : ago(m.last);
    const owner = !driver && !offline;
    const issue = offline ? (signal?.issue ? 'Last · ' + signal.issue : '') : driver ? machineIssue(m, signal) : '';
    const timing = owner || offline || m.sensor ? '' : part?.time ? part.name + ' · ' + (part.time.mid > 0 ? (part.time.planned ? 'Check within ' + part.time.short : part.time.short + ' remaining') : 'due now') :
      m.svc && m.svc.kind !== 'now' ? 'Service · ' + win(m) : '';
    const booking = visit ? [j.who, fd(pd(j.due)), j.conf ? 'Confirmed' : 'To confirm'].join(' · ') : '';
    const id = driver ? esc(machineName(m.id)) : `<a href="#m-${esc(m.key)}">${esc(machineName(m.id))}</a>`;
    const primary = visit && !offline ? `<a class="btn pri" data-svc="1" href="#m-${esc(m.key)}">View booking</a>` : actBtns(m);
    const details = (visit && !offline) || (offline && !m.linkOff) || (isFault(m) && (m.f || Rig.focus(m)));
    const action = driver ? '' : `<div class="acts">${primary}${details ? `<a class="btn" href="#m-${esc(m.key)}">${archived ? 'View last forecast' : 'View machine'}</a>` : ''}</div>`;
    return `<article class="owner-card machine-card" style="--stripe:var(--${st === 'sc' ? 'plan' : st})"${driver ? '' : ` data-go="m-${esc(m.key)}"`}>
      <div class="machine-title"><h3>${id}</h3>${machineChip(m)}</div>
      <div class="machine-meta">${esc(place)} · ${esc(age)}</div>
      ${owner ? ownerFocus(m, signal, part, visit) + hydraulicReadings(m, m.bundle ? signal : fleetReading(m)) :
        (issue ? `<div class="machine-state">${esc(issue)}</div>` : '') + cardMetrics(m, signal)}
      ${booking ? `<div class="machine-next">${esc(booking)}${bookingWarning(j, endDay(m))}</div>` :
        timing ? `<div class="machine-next">${esc(timing)}</div>` : ''}
      ${action}</article>`;
  }

  const healthyLimit = 4;
  let healthyExpanded = false;
  function ownerToday(all, rows) {
    const offline = all.filter(m => m.st === 'nd');
    const issues = rows.filter(r => r.m.st !== 'nd' && (isFault(r.m) || r.m.sensor || r.severity));
    const reporting = all.filter(m => m.bundle?.online && m.st !== 'nd');
    const priority = issues.length ? [...new Set([...issues.map(r => r.m), ...reporting])] : all.filter(m => m.st !== 'nd');
    const current = (filt ? all.filter(m => cardStatus(m) === filt) : priority).sort(byRank);
    const healthyOnly = filt === 'ok' || (!filt && !issues.length);
    if (!filt && healthyOnly) current.sort((a,b) => !!b.bundle?.online - !!a.bundle?.online);
    const limit = !filt ? Math.max(healthyLimit, reporting.length) : healthyLimit;
    const extra = healthyOnly ? current.length - limit : 0;
    const toggle = $('healthy-more');
    toggle.hidden = extra <= 0;
    if (toggle.hidden) healthyExpanded = false;
    toggle.setAttribute('aria-expanded', String(healthyExpanded));
    if (!toggle.hidden) toggle.textContent = healthyExpanded ? 'Show fewer healthy machines' : `Show ${extra} more healthy ${extra === 1 ? 'machine' : 'machines'}`;
    const visible = extra > 0 && !healthyExpanded ? current.slice(0, limit) : current;
    const missing = filt ? [] : offline;
    const waiting = missing.length > 0 && !current.length;
    $('th').textContent = 'Today · ' + HC.CUST[U().customer].name;
    $('attention').textContent = filt ? SN[filt] : issues.length ? (priority.length > issues.length ? 'Machine health & alerts' : 'Needs your attention') : waiting ? 'Waiting for readings' : 'Machine health';
    $('reset-cards').hidden = !filt;
    const foot = $('overview-foot');
    const markup = `<div class="acts"><a class="btn" href="#alerts">Alerts</a><a class="btn" href="#service">Service</a>${offline.length ? '<a class="btn" href="#units">Check units</a>' : ''}</div>`;
    if (foot.innerHTML !== markup && !foot.contains(document.activeElement)) foot.innerHTML = markup;
    updateList('tc', visible.map(m => machineCard(m)).join('') || `<p class="empty">${filt ? 'No machines match this condition.' : waiting ? 'Expand “Without current readings” below to check each machine.' : 'No machines in this selection. Check the site or <a href="#data">display settings</a>.'}</p>`);
    $('offline-list').hidden = !missing.length;
    $('offline-summary').textContent = 'Without current readings · ' + missing.length;
    updateList('offline-cards', missing.map(m => {
      const signal = Rig.cardSignal(m);
      return `<article class="quiet-unit" data-go="m-${esc(m.key)}"><div class="machine-title"><h3><a href="#m-${esc(m.key)}">${esc(machineName(m.id))}</a></h3>${chip('nd')}</div>
        <div class="machine-meta">${esc(site(m).short)} · ${esc(lastReport(m))}</div>
        ${cardMetrics(m, signal)}
        ${hydraulicReadings(m)}
        <div class="acts">${actBtns(m)}${!m.linkOff ? `<a class="btn" href="#m-${esc(m.key)}">${Rig.savedForecast(m.bundle) ? 'View last forecast' : 'View machine'}</a>` : ''}</div></article>`;
    }).join(''));
  }

  function shiftView() {
    const u = U(), m = byId(u.machine);
    $('shift-name').textContent = `${HC.CUST[u.customer].name} · ${machineName(u.machine)}`;
    if (!m || !sees(m)) {
      updateList('shift-board', '<p class="empty">Waiting for the assigned machine.</p>');
      return;
    }
    const lead = site(m).lead;
    const instruction = m.st === 'nd' ? 'Report the missing readings to your site supervisor. Current health is unknown.' :
      m.st === 'act' ? 'Tell your site supervisor now and request an urgent inspection.' :
      m.sensor ? 'Report the sensor issue to your site supervisor.' :
      m.st === 'plan' ? 'Tell your supervisor about the warning and confirm the service date.' :
      'Complete your usual pre-shift checks. Report any change to your supervisor.';
    const phone = lead?.phone && !demoNumber(lead.phone) ? `<a class="btn" href="tel:${esc(lead.phone.replace(/\s/g,''))}">Call supervisor</a>` : '';
    updateList('shift-board', machineCard(m, true) + `<section class="owner-card driver-next" style="--stripe:var(--lk)"><h2>Next step</h2><p>${esc(instruction)}</p>
      <div><b>${esc(lead?.name || 'Site supervisor')}</b><p class="mut sm">Site supervisor · ${esc(site(m).name)}</p></div>${phone}
      ${m.today ? `<p class="mut sm">Work today · ${esc(m.today)}</p>` : ''}</section>`);
  }

  function detailedCards(cards) {
    const html = cards.map((row, i) => {
      const { m, list, label, extra } = row;
      const fx = HC.F[m.f], st = m.st === 'ok' && m.sensor ? 'sc' : m.st;
      const affected = m.bundle && isFault(m) && Rig.parts(m).filter(x => x.rank > 0).map(x => x.name).join(', ');
      const what = m.st === 'nd' ? (m.linkOff ? 'Not connected yet' : 'No data') :
        m.st === 'ok' ? (m.sensor ? m.sensor + ' sensor' : 'Service booking') :
        m.bundle ? (affected || 'Needs a look') : m.demo ? demoIssue(m) : fx?.short || 'Needs a look';
      const outlook = Rig.outlook(m);
      const last = m.bundle?.live?.ts_epoch_ms || m.bundle?.history.at(-1)?.ts_epoch_ms;
      const line = m.bundle?.mismatch ? 'Readings paused. Contact HICORE support.' :
        m.st === 'nd' ? (m.linkOff ? 'Not connected to the HICORE cloud yet.' : m.last != null ? `No data since ${since(m.last, last)}.` : 'No data yet.') :
        m.st === 'ok' ? (m.sensor ? `Check the ${esc(m.sensor.toLowerCase())} sensor at the next stop.` : esc(jobOf(m)?.task || 'Check visit')) :
        m.svc?.kind === 'now' ? '<b>Inspect now</b>' :
        outlook ? esc(outlook) :
        m.svc ? `${m.st === 'act' ? 'Service' : 'Plan a service'} by <b>${esc(win(m))}</b>` : (m.st === 'act' ? 'Inspect soon.' : 'Plan an inspection.');
      let details = `<p class="cl">${line}</p>`;
      const delay = list.length ? list.filter(x => list.length === 1 || x.reason !== 'To confirm').map(blockerText).join(' · ') : label;
      const cost = extra == null ? '' : ` · <span>${extra >= 0 ? '+' : '−'}${inr(Math.abs(extra))} if delayed 4 wk</span>`;
      details = `<div class="details">${details}<p class="delay"><b>${esc(delay)}</b>${cost}</p>${partsLine(row)}</div>`;
      return `<article class="card ${m.st === 'ok' ? '' : m.st}" data-go="m-${esc(m.key)}" style="--i:${i}">
        <div class="top">${chip(st)}<span class="mut sm">${esc(site(m).short)}</span></div>
        <h3><a href="#m-${esc(m.key)}">${esc(machineName(m.id))}</a>${demoName(m)} · ${esc(what)}</h3>
        ${details}${m.bundle ? hydraulicReadings(m) : ''}<div class="acts">${actBtns(m)}${callButton(row)}</div></article>`;
    }).join('') || `<p class="empty">${blockedOnly ? 'No blocked or delayed machines.' : 'Nothing needs your attention right now.'}</p>`;
    updateList('tc', html);
  }

  function today() {
    fillSiteSelect();
    const adm = (U() || {}).role === 'admin';
    const customer = U()?.role === 'customer', metrics = $('stake').closest('.decision');
    const more = $('fall').querySelector('div'), cloud = $('owner-cloud');
    const detailed = !customer || blockedOnly;
    if (!detailed) {
      if (!more.contains(metrics)) more.prepend(metrics, cloud);
    } else if (more.contains(metrics)) {
      $('today-health').before(metrics);
      $('tk').closest('.today-board').before(cloud);
    }
    const board = $('tk').closest('.today-board');
    board.classList.toggle('owner-board', !detailed);
    $('overview-foot').hidden = detailed;
    if (detailed) {
      $('offline-list').hidden = $('reset-cards').hidden = $('healthy-more').hidden = true;
      healthyExpanded = false;
      updateList('offline-cards', '');
    }
    $('cf-l').hidden = !adm;
    if (adm) $('cf').innerHTML = '<option value="">All customers</option>' + HC.CUSTOMERS.map(c => `<option value="${c.code}"${c.code === custF ? ' selected' : ''}>${esc(c.name)}</option>`).join('');
    const all = machines().filter(m => !siteF || m.s === siteF), c = cardCounts(all);
    const nsc = all.filter(m => m.sensor).length;
    const h = [];
    if (c.act) h.push(`${c.act} urgent`);
    if (c.plan) h.push(`${c.plan} to plan`);
    $('th').textContent = !all.length ? 'No machines to show yet' : h.length ? 'Today · ' + h.join(' · ') : c.nd || nsc ? 'Check fleet monitoring' : 'All machines are healthy';
    $('ts').textContent = all.length ? [all.some(m => m.src === 'sample') && 'Additional fleet records included',
      c.nd && c.nd + ' without data', nsc && nsc + ' sensor checks'].filter(Boolean).join(' · ') :
      'No machines in this selection. Check the filters or fleet settings.';
    if (filt === 'sc' && !c.sc) filt = '';
    if ($('tk').childElementCount !== Object.keys(c).length) {
      $('tk').innerHTML = Object.keys(c).map((s, i) => `<button type="button" class="${s}" data-f="${s}" style="--i:${i}"><b></b>${chip(s)}</button>`).join('');
    }
    for (const button of $('tk').children) {
      const key = button.dataset.f;
      button.querySelector('b').textContent = c[key];
      button.setAttribute('aria-pressed', String(filt === key));
    }
    $('fc').hidden = !filt;
    cloudMachines(all);
    const d = decisions(all);
    const nodesOnly = all.length && all.every(m => m.id.startsWith('hicore-node-'));
    if (!detailed && all.length) {
      $('ts').textContent = [`${d.reporting} of ${all.length} machines sending data`,
        nsc && nsc + (nsc === 1 ? ' sensor needs checking' : ' sensors need checking'),
        all.some(m => m.src === 'sample') && 'Additional fleet records included'].filter(Boolean).join(' · ');
    } else if (nodesOnly) {
      const first = all.filter(isFault).sort(byRank)[0];
      const message = first ? [machineName(first.id), Rig.outlook(first) || Rig.summary(first), first.st === 'act' ? 'Inspect now' : 'Plan an inspection'].filter(Boolean).join(' · ') :
        all.some(m => m.linkOff) ? 'Monitoring unavailable. Check the cloud connection.' :
        all.some(m => m.bundle?.mismatch) ? 'Readings paused. Contact HICORE support.' :
        nsc ? 'Check sensor connections before relying on the readings.' :
        c.nd ? 'Check power and network connections for machines without readings.' :
        all.some(m => Rig.outlook(m)) ? 'Open a machine to see when each part may need service.' :
        'Live status only. Service forecast not ready yet.';
      $('th').textContent = 'Fleet health' + (h.length ? ' · ' + h.join(' · ') : nsc ? ' · Sensor check' : c.nd ? ' · ' + c.nd + ' without data' : ' · All healthy');
      $('ts').textContent = message;
    }
    if (S.showExcavators && EX.state === 'paused') $('ts').textContent += ' · Excavator updates paused';
    $('stake').textContent = nodesOnly && !d.open.length && (c.nd || c.act || c.plan) ? '—' : inr(d.stake);
    $('saved').textContent = inr(d.saved);
    $('block-count').textContent = d.blocked + (blockedOnly ? ' · Show all' : ' · View');
    $('blocked').setAttribute('aria-pressed', String(blockedOnly));
    $('reporting').textContent = d.reporting + ' of ' + all.length;
    $('trust').textContent = d.closed ? d.hits + ' of ' + d.closed : '—';
    $('attention').textContent = blockedOnly ? 'Blocked / delayed · ' + d.blocked : 'Needs your attention';
    const blockedIds = new Set(d.rows.filter(r => r.severity).map(r => r.m.id));
    $('tc').closest('.pg').classList.toggle('detailed', detailed);
    if (!detailed) ownerToday(all, d.rows);
    else detailedCards(d.rows.filter(r => r.severity || (!blockedOnly && (r.m.st !== 'ok' || r.m.sensor))).sort(byDecision));

    let rows = all.filter(m => (!blockedOnly || blockedIds.has(m.id)) && (!filt || cardStatus(m) === filt) && (!query || EX.search(m).includes(query)));
    rows.sort(sortBy === 'id' ? (a, b) => a.id.localeCompare(b.id) : sortBy === 'h' ? (a, b) => (a.h == null ? 101 : a.h) - (b.h == null ? 101 : b.h) : byRank);
    $('fall-s').textContent = filt ? `${SN[filt]}: ${rows.length} ${rows.length === 1 ? 'machine' : 'machines'}` : blockedOnly ? 'Blocked machines' : 'All machines';
    $('tb').innerHTML = rows.map(m => `<tr data-go="m-${esc(m.key)}"><td><span class="mid">${EXC}<span><a href="#m-${esc(m.key)}">${esc(machineName(m.id))}</a><br><span class="sm mut">${esc(typeName(m))} · ${esc(site(m).short)}${(U() || {}).role === 'admin' ? ' · ' + esc(custOf(m).name) : ''}</span></span></span></td>
      <td>${machineChip(m)}${m.sensor && isFault(m) ? '<br><span class="pill" style="margin-top:6px">Sensor check</span>' : ''}</td>
      <td>${m.st === 'nd' ? (m.linkOff ? 'Not connected' : m.src === 'live' ? 'No current assessment' : 'Unit offline') : m.f ? esc(m.demo ? demoIssue(m) : HC.F[m.f].short) : m.sensor ? esc(m.sensor) + ' sensor' : '—'}</td>
      <td>${esc(m.bundle ? nodeTiming(m) : m.svc ? win(m) : m.st === 'ok' ? 'Routine only' : '—')}</td>
      <td>${ring(m.h, m.st, 42)}</td>
      <td class="${!unitReporting(m) ? 'mut' : ''}">${ago(m.last)}</td></tr>`).join('') || '<tr><td colspan="6" class="mut">No machines match.</td></tr>';
  }

  /* ================= SITES ================= */
  function sitesView() {
    const all = machines(), used = HC.SITES.filter(x => all.some(m => m.s === x.id));
    $('sth').textContent = `${all.length} machines on ${used.length} ${used.length === 1 ? 'site' : 'sites'}`;
    updateList('sl', used.map((x, i) => {
      const ms = all.filter(m => m.s === x.id).sort(byRank), n = s => ms.filter(m => m.st === s).length;
      const sum = [[n('act'), 'act now'], [n('plan'), 'plan service'], [n('nd'), 'no data']].filter(([k]) => k).map(([k, t]) => `${k} ${t}`);
      return `<article class="site" style="--i:${i}"><h2>${esc(x.name)}</h2><p class="mut sm" style="margin:0">${ms.length} ${ms.length === 1 ? 'machine' : 'machines'}${sum.length ? ' · ' + sum.join(' · ') : ' · all healthy'}</p>${plus.siteLine(x, ms)}
        ${x.demo ? `<p class="ex-location">${esc(x.address)}<br>${EX.coords(x)} · <a href="#home" data-locate="${esc(ms[0].id)}">Show on globe</a></p>` : ''}
        <ul class="ml">${ms.map(m => `<li class="${m.demo ? 'ex-site-machine' : ''}" data-go="m-${esc(m.key)}">${EXC}<a href="#m-${esc(m.key)}">${esc(machineName(m.id))}</a><span class="ty">${esc(typeName(m))}</span><span class="cs">${m.sensor ? chip('sc') : ''}${chip(m.st)}</span></li>`).join('')}</ul>
        <details class="fold"><summary>Site conditions</summary><div><dl class="ctx"><dt>Weather</dt><dd>${plus.wxCell(x)}</dd><dt>Altitude</dt><dd>${plus.alt(x)}</dd><dt>Work</dt><dd>${esc(x.env)}</dd><dt>Signal</dt><dd>${esc(x.sig)}</dd><dt>Typical use</dt><dd>${x.hpd} hours a day</dd></dl></div></details></article>`;
    }).join(''));
  }

  /* ================= MACHINE ================= */
  let cur = null, nextMachineTab;
  let readingsTarget = new URLSearchParams(location.search).get('tab') === 'readings' &&
    /^#m-hicore-node-[1-5]$/.test(location.hash) ? location.hash : '';
  const tabBar = $('machine-tabs'), machineTabs = [...tabBar.children];
  const activeTab = () => tabBar.querySelector('[aria-selected=true]');
  function revealTab() {
    const rect = activeTab().getBoundingClientRect(), bar = tabBar.getBoundingClientRect();
    if (rect.left < bar.left || rect.right > bar.right)
      tabBar.scrollBy({left: rect.left - bar.left - (bar.width - rect.width) / 2});
  }
  if (window.ResizeObserver) new ResizeObserver(revealTab).observe(tabBar);
  function selectMachineTab(tab, focus = true) {
    const previous = activeTab();
    $('machine-panels').style.setProperty('--slide', machineTabs.indexOf(tab) > machineTabs.indexOf(previous) ? '12px' : '-12px');
    for (const item of machineTabs) {
      item.tabIndex = item === tab ? 0 : -1;
      item.setAttribute('aria-selected', String(item === tab));
      $(item.getAttribute('aria-controls')).hidden = item !== tab;
    }
    if (tab === $('tab-wait') && cur) machineCost(cur);
    if (focus) tab.focus({ preventScroll: true });
    revealTab();
  }
  function jumpToTab(tab, hash = location.hash) {
    if (hash !== location.hash) { nextMachineTab = {hash, tab}; return; }
    selectMachineTab(tab);
    const inset = getComputedStyle(hd).position === 'sticky' ? hd.offsetHeight : 0;
    window.scrollBy({top: tabBar.getBoundingClientRect().top - inset - 12});
  }
  tabBar.addEventListener('click', e => {
    const tab = e.target.closest('[role=tab]');
    if (tab) selectMachineTab(tab);
  });
  tabBar.addEventListener('keydown', e => {
    const n = machineTabs.length, i = machineTabs.indexOf(activeTab());
    const target = {ArrowLeft: (i+n-1)%n, ArrowRight: (i+1)%n, Home: 0, End: n-1}[e.key];
    if (target == null || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    selectMachineTab(machineTabs[target]);
  });
  let swipe;
  $('machine-panels').addEventListener('touchcancel', () => { swipe = null; });
  $('machine-panels').addEventListener('touchstart', e => {
    swipe = e.touches.length === 1 && !e.target.closest('a,button,input,textarea,select,summary,svg,.scroll,.cb,.ex-graph') ? e.touches[0] : null;
  }, {passive:true});
  $('machine-panels').addEventListener('touchend', e => {
    const start = swipe;
    swipe = null;
    if (!start || e.touches.length) return;
    const end = e.changedTouches[0], dx = end.clientX - start.clientX;
    if (Math.abs(dx) < 56 || Math.abs(dx) < 2 * Math.abs(end.clientY - start.clientY)) return;
    const tab = machineTabs[machineTabs.indexOf(activeTab()) - Math.sign(dx)];
    if (tab) jumpToTab(tab);
  }, {passive:true});
  const rel = r => Math.abs(r - 1) < 0.06 ? 'normal' : r >= 1.95 ? `${r.toFixed(1)}× normal` : r > 1 ? `${Math.round((r - 1) * 100)}% above normal` : `${Math.round((1 - r) * 100)}% below normal`;
  function machineView(m) {
    cur = m;
    const back = document.querySelector('.back'), mechanic = U().role === 'mechanic';
    back.href = mechanic ? '#jobs' : '#today';
    back.textContent = mechanic ? '← My jobs' : '← All machines';
    const st = site(m), fx = m.f && HC.F[m.f], cs = m.f && HC.COST[m.f], j = jobOf(m), live = m.src === 'live';
    let big, sub, why;
    if (m.st === 'nd') { big = m.linkOff ? 'Not connected yet.' : m.last != null ? `No data since ${since(m.last, m.bundle?.live?.ts_epoch_ms ?? m.bundle?.history.at(-1)?.ts_epoch_ms)}.` : 'No data yet.'; sub = live ? (m.reason || '') : 'The unit may be switched off with the machine, or out of signal.'; why = live ? '' : `Last known health was ${m.h}, which is healthy. The unit stores readings and uploads them when it reconnects.`; }
    else if (m.st === 'ok') { big = m.learning ? 'Learning its normal levels.' : 'Working normally.'; sub = m.learning ? m.note : 'No service needed beyond the routine schedule.'; why = m.learning ? '' : [m.note, (m.sensor ? 'Every reading HICORE can use is' : 'All readings are') + ' within this machine’s normal range.'].filter(Boolean).join(' '); }
    else {
      big = m.demo ? demoIssue(m) : fx ? fx.sent : 'This machine needs a look.';
      sub = m.svc ? (m.svc.kind === 'now' ? 'Inspect it now.' : `${m.st === 'act' ? 'Service it' : 'Plan a service'} by ${win(m)}.`) : 'No service window yet.';
      why = [fx && fx.what, m.why, live && m.note].filter(Boolean).join(' ');
    }
    const node = m.id.startsWith('hicore-node-'), part = Rig.focus(m);
    if (m.bundle && m.st !== 'nd') {
      big = m.sensor ? (m.st === 'act' ? 'Inspect now. Check the sensor readings.' : 'Check the sensor readings.') : isFault(m) ? Rig.outlook(m) || Rig.summary(m) : 'All normal.';
      sub = m.sensor ? (m.sensor === 'Pressure and flow' ? machineIssue(m) : m.sensorWhy || 'Service forecast paused until the readings are reliable.') :
        part?.time ? isFault(m) ? 'Estimates use operating hours.' : Rig.outlook(m) : 'Live status only. Service forecast not ready yet.';
      const detail = ownerDetail(m, part);
      if (detail) {
        big = detail.title + '. ' + Hydraulics.actionFor(part.key, m.st === 'act') + '.';
        sub = [detail.reason, detail.forecast].filter(Boolean).map(s => s + '.').join(' ') || sub;
      } else if (m.st === 'act') sub = 'Arrange an inspection now. ' + sub;
      if (!m.sensor && m.st === 'ok' && !part?.time) {
        big = underLoadNeeded(m) ? 'Waiting for the pump to run.' : 'No current warning.';
        sub = m.bundle.staleForecast ? 'Showing the last saved assessment below. Waiting for fresh readings.' : underLoadNeeded(m) ? 'Service forecast paused until the machine sends enough readings under load.' : Hydraulics.collecting(m.bundle.assessment);
      }
    }
    if (m.bundle?.mismatch) { big = 'Readings paused.'; sub = 'Contact HICORE support.'; }
    if (m.demo && m.st === 'nd') { big = 'Updates paused.'; sub = m.reason; why = ''; }
    const was = m.hi && m.hi.length >= 15 ? m.hi[m.hi.length - 15] : null;
    const prices = part?.rank > 0 && !part.c?.evidence?.service?.scheduled_due && HC.COST[part.key];
    const {saved, score, life, component} = node ? nodeFigures(m) : {};
    const urgent = m.st === 'act';
    const timeLabel = urgent ? 'Time to inspection' : saved ? 'Check at last reading' : part?.time && !part.time.planned ? 'Est. part life' : 'Next check';
    const timeValue = urgent ? '0 h' : life || part?.time?.short || (m.st === 'plan' ? 'Check first' : '—');
    const basis = life ? `<p>${component} · Operating hours</p>` : '';
    const figs = node ? `<dl class="figs"><div><dt>${saved ? 'Last health' : 'Health'} / 100</dt><dd class="rg">${ring(score, saved || score == null ? 'nd' : m.st, 78)}</dd></div><div><dt>${timeLabel}</dt><dd>${timeValue}</dd>${basis}</div>
      ${prices ? `<div><dt>Fix now (est.)</dt><dd>${inr(prices.e(rateFor(m.id)))}</dd><p>If it breaks: ${inr(prices.b(rateFor(m.id)))}</p></div>` :
        `<div><dt>Last reading</dt><dd>${m.last == null ? '—' : esc(ago(m.last))}</dd></div>`}</dl>` :
      `<dl class="figs"><div><dt>Health out of 100</dt><dd class="rg">${ring(m.h, m.st === 'nd' ? 'nd' : m.st, 78)}</dd><p>${m.h == null ? 'no assessment yet' : was == null ? 'latest assessment' : was - m.h > 5 ? `down from ${was} two weeks ago` : 'steady over two weeks'}</p></div>
      <div><dt>${m.svc ? 'Service' : 'Next service'}</dt><dd>${m.svc ? (m.svc.kind === 'now' ? 'Now' : m.svc.kind === 'days' ? `${m.svc.lo}–${m.svc.hi}<small> days</small>` : `${m.svc.lo}–${m.svc.hi}<small> h</small>`) : m.st === 'ok' ? 'Routine' : '—'}</dd><p>${m.svc ? esc(m.svc.kind === 'days' ? win(m) : winSub(m)) : m.st === 'ok' ? 'no extra work' : 'no service window yet'}</p></div>
      <div><dt>${cs ? 'Fix now' : 'Cost'}</dt><dd>${cs ? inr(cs.e(rateFor(m.id))) : '₹0'}</dd><p>${cs ? `If it breaks: ${inr(cs.b(rateFor(m.id)))}` : 'nothing due'}</p></div></dl>`;
    const dq = m.sensor ? `<p class="dq">${IC.sc}<span><b>Check ${esc(m.sensor.toLowerCase())}.</b> ${esc(m.sensorWhy)}</span></p>` : '';
    $('machine-heading').innerHTML = `<div class="mhd"><div><p class="mut sm" style="margin:0">${esc(custOf(m).name)}${node ? '' : ' · ' + esc(m.type)} · ${esc(st.name)}</p><h1>${m.demo ? esc(m.demo.name) + ' · ' : ''}${esc(machineName(m.id))} ${srcTag(m)}</h1></div>${machineChip(m)}</div>`;
    $('machine-summary').innerHTML = `<div class="verdict ${m.sensor && m.st==='ok' ? 'nd' : m.st}"><div><p class="big">${esc(big)}</p><p>${esc(sub)}</p><div class="acts">${actBtns(m, true)}</div></div>${figs}</div>${dq}`;
    EX.panel(m, mechanic, esc);
    const components = m.bundle ? [] : compData(m);
    EX.eventPanel(m, components);
    $('standard-components').hidden = !!m.bundle;
    Hydraulics.updateCards($('mcomp'), components.map(x => compCard(m, x, compWhy(m))).join(''));

    /* Health trend: 30 days for sample machines; whatever daily history the cloud has sent for cloud machines. */
    if (!m.bundle && m.hi) {
      $('cht').textContent = 'Health over the last 30 days';
      const n = m.hi.length;
      if (n < 30) $('cht').textContent = `Health over the last ${n} days`;
      $('chs').textContent = m.pr ? 'Dashed line: where health is heading.' + (m.lo != null ? ' Thick mark: the service window.' : '') : m.st === 'nd' && m.last != null ? `Data stops on ${since(m.last)}.` : '';
      $('cb').hidden = false; $('mrisk').innerHTML = '';
      draw();
    } else if (!m.bundle) {
      $('cht').textContent = 'Health over the last 30 days';
      $('cb').hidden = true; $('chs').textContent = '';
      $('mrisk').innerHTML = `<p class="dq">${IC.nd}<span>${m.linkOff ? 'This machine is not connected to the HICORE cloud yet, so there is no health history.' : 'The health history starts once the cloud has two days of readings for this machine.'}</span></p>`;
    }

    Rig.render(m, chip, rateFor(m.id), cloudComponent);
    /* What to do */
    let todo;
    if (m.st === 'nd') todo = m.linkOff ? ['Nothing to do yet: this machine is not connected to the HICORE cloud.', 'Once it is, this page fills in by itself within a few minutes.'] : ['Check the machine is running and at its site.', 'If it is running, look at the light on the HICORE unit: slow amber blinking means no signal.', 'Readings are kept on the unit for up to 30 days and upload when it reconnects.'];
    else if (m.st === 'ok') todo = m.sensor ? [`Check the ${m.sensor.toLowerCase()} sensor and its cable at the next stop.`, 'Nothing else extra. Keep to the routine service schedule.'] : ['Nothing extra. Keep to the routine service schedule.'];
    else if (m.demo) todo = [({pump:'Request a pump inspection to check flow, differential pressure and vibration.',
      filter:'Request an inspection of the return filter and its differential pressure.',
      oil:'Request oil analysis to confirm any change in contamination.'})[m.f] || 'Arrange an inspection.'];
    else todo = fx ? fx.todo : ['Ask a mechanic to inspect the pump and filter.'];
    if (m.bundle && m.st === 'nd') todo = m.bundle.mismatch ? ['Contact HICORE support to restore readings.'] :
      ['Check that the machine is switched on and connected.', 'Open History for earlier readings.'];
    if (m.bundle && m.st === 'ok' && (m.sensor || !m.bundle.currentForecast))
      todo = [m.sensor ? m.sensorWhy || 'Check the sensor connection.' : Rig.summary(m)];
    if (m.bundle && isFault(m)) {
      const advice = {
        pump: 'Ask a mechanic to check pump pressure, flow and vibration for signs of wear.',
        filter: 'Ask a mechanic to check the pressure drop across the filter and confirm whether it needs replacing.',
        oil: 'Ask a mechanic to check the oil level, temperature and cleanliness and arrange an oil test if needed.'
      };
      todo = Rig.parts(m).filter(x => x.rank > 0).map(x => advice[x.key]);
      if (!todo.length) todo = [m.sensor ? 'Have the sensor and its connection checked.' : 'Ask a mechanic to identify the cause of the alert.'];
      if (m.st === 'act') todo.unshift('Contact the site supervisor now to arrange an inspection.');
    }
    $('mdo').innerHTML = `<h2>What to do</h2><ol class="do">${todo.map(t => `<li>${esc(t)}</li>`).join('')}</ol>`;
    if (!$('pane-wait').hidden) machineCost(m);
    svcView(m);

    /* Where and how it works */
    /* Machine and site details: two short lists side by side. */
    const unitLine = `${esc(machineName(m.unit))}${m.linkOff ? ', not connected to the cloud yet' : ', signal ' + esc(String(m.sig).toLowerCase())}`;
    $('mcx').innerHTML = `<div class="g2"><div><h3>Machine</h3><dl class="ctx"><dt>Machine</dt><dd>${esc(machineName(m.id))}</dd><dt>Type</dt><dd>${esc(m.demo ? m.type : typeName(m))}</dd>${EX.details(m,esc)}` +
      (live ? '' : `<dt>Work today</dt><dd>${esc(m.today)}</dd>`) +
      `<dt>Owner</dt><dd>${esc(custOf(m).name)}</dd><dt>HICORE unit</dt><dd>${unitLine}</dd><dt>Last data</dt><dd>${m.last == null ? '—' : ago(m.last)}${m.q && m.last <= 15 ? `, uploading ${m.q.toLocaleString('en-IN')} stored readings` : ''}</dd>` +
      (live ? `<dt>Last assessment</dt><dd>${m.assessedAt ? fd(new Date(m.assessedAt)) + ', ' + ft(new Date(m.assessedAt)) : '—'}</dd>` : '') + `</dl></div>` +
      `<div><h3>Site</h3><dl class="ctx"><dt>Site</dt><dd>${esc(st.name)}</dd><dt>Weather</dt><dd>${plus.wxCell(st)}</dd><dt>Altitude</dt><dd>${plus.alt(st)}</dd>` +
      `<dt>Work</dt><dd>${esc(st.env)}</dd><dt>Signal</dt><dd>${esc(st.sig)}</dd><dt>Typical use</dt><dd>${st.hpd} hours a day</dd></dl></div></div>${plus.logBox(m)}`;
    techView(m);
    plus.spells(m);
    plus.readings(m);
  }

  /* ---------- readings: { key: [now, normal] } for sample machines (worked out) and cloud machines (sent) ---------- */
  const channelsFor = m => m.demo ? HC.demoChannels : HC.CH;
  function readingsOf(m) {
    if (m.src === 'sample') return HC.sampleReadings(m);
    const r = {};
    for (const [k, , , , f] of channelsFor(m)) { const a = (m.readings || {})[f], b = (m.normal || {})[f]; if (typeof a === 'number' || typeof b === 'number') r[k] = [a, b]; }
    return r;
  }
  const readingInfo = (m, key) => channelsFor(m).find(c => c[0] === key);
  const offNorm = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(b) > 1e-9 && Math.abs(a / b - 1) > 0.15;
  const readingCell = (m, k, v) => { const [, l, u, dp] = readingInfo(m, k); return m.sensor && l.startsWith(m.sensor) ? `<span class="mut">${esc(m.sensorVal)}</span>` : typeof v === 'number' ? `<b>${num(v, dp)}</b> ${u}` : '—'; };

  /* ---------- components: pump, filter, oil ---------- */
  const cv = {};
  const compWhy = m => m.demo ? demoIssue(m) : (m.st === 'act' || m.st === 'plan') ? [m.f && HC.F[m.f] && HC.F[m.f].what, m.why, m.src === 'live' && m.note].filter(Boolean).join(' ') : '';
  function compData(m) {
    return HC.COMP.map(c => {
      const scs = c.parts.map(p => m.sc ? m.sc[p] : null).filter(v => typeof v === 'number');
      const score = scs.length ? Math.max(...scs) : null, h = score == null ? null : Math.round(100 * (1 - score));
      const isF = !!(m.f && c.parts.includes(HC.PART_OF[m.f])) && (m.st === 'act' || m.st === 'plan');
      const st = m.st === 'nd' ? 'nd' : isF ? m.st : h == null ? 'nd' : h < 40 ? 'act' : h < 70 ? 'plan' : 'ok';
      let risk = null;
      if (m.src === 'live') risk = (m.risk || {})[c.key] || null;
      else if (!m.demo && score != null && m.st !== 'nd') {
        const w = isF && m.svc ? (m.svc.kind === 'now' ? { now: 1 } : m.svc.kind === 'days' ? { lo: m.svc.lo * hpd(m), hi: m.svc.hi * hpd(m) } : { lo: m.svc.lo, hi: m.svc.hi }) : null;
        risk = HC.sampleRisk(score, w);
      }
      return { c, score, h, st, isF, risk };
    });
  }
  function compCard(m, x, why) {
    const { c, score, h, st, isF, risk } = x, view = cv[m.id+':'+c.key] || 'pred', fx = m.f && HC.F[m.f];
    let body;
    if (view === 'pred') {
      let head;
      if (st === 'nd') head = `<p class="cbig">No data</p><p class="mut sm">${m.linkOff ? 'Not connected to the HICORE cloud yet.' : 'No recent readings for this part.'}</p>`;
      else if (isF && m.svc) head = m.svc.kind === 'now' ? `<p class="cbig">Inspect now</p><p class="mut sm">${esc(winSub(m))}</p>`
        : `<p class="cbig">${m.svc.lo}–${m.svc.hi} <small>${m.svc.kind === 'days' ? 'days' : 'operating hours'}</small></p><p class="mut sm">${esc(win(m))}${m.svc.kind === 'days' ? ' · ' + esc(winSub(m)) : ''}</p>`;
      else if (isF) head = `<p class="cbig">${m.st === 'act' ? 'Inspect soon' : 'Plan a service'}</p><p class="mut sm">No service window yet.</p>`;
      else head = `<p class="cbig">Routine checks</p><p class="mut sm">No service needed beyond the routine schedule.</p>`;
      const act = isF && fx && !m.demo ? `<p class="cact">${esc(fx.job)}.</p>` : '';
      const rk = risk ? `<h4>Chance it needs service within</h4><div class="rk">${HC.HORIZONS.map((t, i) => { const v = risk[i]; const col = v >= 0.5 ? 'act' : v >= 0.2 ? 'plan' : 'ok'; return `<span>${t} h</span><span class="rb"><i style="width:${Math.max(v > 0.005 ? 2 : 0, v * 100).toFixed(1)}%;background:var(--${col})"></i></span><span class="rp">${pct(v)}</span>`; }).join('')}</div><p class="mut xs">Operating hours from now.</p>`
        : st === 'nd' || m.demo ? '' : `<p class="mut sm">The HICORE cloud hasn’t sent a risk estimate for this part yet.</p>`;
      body = head + act + rk;
    } else {
      const R0 = readingsOf(m);
      const ev = isF && m.activity?.phase !== 'Parked' ? c.ch.filter(k => R0[k]?.[1] > 0 && Number.isFinite(R0[k][0]))
        .map(k => [readingInfo(m, k)[1], R0[k][0] / R0[k][1]]) : [];
      const lead = isF ? (why ? `<p>${esc(why)}</p>` : '') : st === 'nd' ? '<p class="mut">No recent readings for this part.</p>' : `<p>This part’s readings are within this machine’s normal range${m.note && c.key === 'oil' ? '. ' + esc(m.note) : '.'}</p>`;
      const evr = ev.length ? `<h4>What HICORE is seeing</h4><div class="rows">${ev.map(([l, r]) => { const off = Math.abs(r - 1) >= 0.06; return `<div class="rw"><span>${esc(l)}</span><span class="v">${rel(r)}</span><span class="bar" aria-hidden="true"><i style="width:${Math.min(r / 3, 1) * 100}%;background:${off ? `var(--${st})` : 'var(--mut)'}"></i><u style="left:33.3%"></u></span></div>`; }).join('')}</div>` : '';
      const kr = c.ch.filter(k => R0[k]).map(k => { const [a, b] = R0[k], [, l, u, dp] = readingInfo(m, k); return `<tr${offNorm(a, b) ? ' class="off"' : ''}><td>${esc(l)}</td><td>${readingCell(m, k, a)}</td><td class="mut">${typeof b === 'number' ? num(b, dp) + ' ' + u : '—'}</td></tr>`; }).join('');
      const sc = score == null ? '' : `<p class="mut sm">Problem score ${Math.round(score * 100)}. Above 30 means plan a service; above 60, act now.</p>`;
      body = lead + evr + (kr ? `<h4>Key readings</h4><table class="kr"><thead><tr><th>Reading</th><th>Now</th><th>Normal</th></tr></thead><tbody>${kr}</tbody></table>` : '') + sc;
    }
    return componentFrame(c, st, h, view, body);
  }
  function cloudComponent(key, st, h, prediction, why, past = false) {
    const c = HC.COMP.find(item => item.key === key);
    const view = cv[cur.id+':'+key] || 'pred';
    return componentFrame(c, st, h, view, view === 'pred' ? prediction : why, past);
  }
  function componentFrame(c, st, h, view, body, past = false) {
    const status = past ? `<span class="chip ${st}">${IC[st]}${({act:'Urgent',plan:'Service advised',ok:'Healthy'})[st]}</span>` : chip(st);
    const gauge = `<div class="ccr">${ring(h, h == null ? 'nd' : st, 50)}<div><h3>${esc(c.name)}</h3><span class="pf-health">${cur?.bundle ? 'Condition score / 100' : 'Health out of 100'}</span></div></div>`;
    return `<article class="cc ${st}"><div class="cch">${gauge}${status}</div>
      <div class="seg2" role="group" aria-label="${esc(c.name)} view"><button type="button" data-cv="${c.key}:pred" aria-pressed="${view === 'pred'}">${'<svg class="bi" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 17 9 11.5l4 4 7.5-8"/><path d="M15 7.5h5.5V13"/></svg>'}Prediction</button><button type="button" data-cv="${c.key}:why" aria-pressed="${view === 'why'}">${'<svg class="bi" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12h4l2.5-6 4 12 2.5-6H21"/></svg>'}Why?</button></div>
      <div class="ccb">${body}</div></article>`;
  }

  function techView(m) {
    // The rig panel already includes these readings alongside the chart.
    $('mtech').hidden = !!m.bundle;
    if (m.bundle) return;
    if (m.linkOff) { $('mtd').innerHTML = '<p class="mut">No readings yet. Check the connection.</p>'; return; }
    const readings = readingsOf(m);
    const rows = channelsFor(m).map(([k, label, unit, dp]) => {
      const [a, b] = readings[k] || [];
      return `<tr${offNorm(a, b) ? ' class="off"' : ''}><td>${esc(label)}</td><td>${readingCell(m, k, a)}</td><td>${Number.isFinite(b) ? num(b, dp) + ' ' + unit : '—'}</td></tr>`;
    }).join('');
    $('mtd').innerHTML = `<p class="sm mut">Values more than 15% from normal are highlighted. ${m.demo ? 'Oil contamination is an estimated ISO code.' : 'Oil contamination counts particles ≥4 µm per mL.'}</p><div class="scroll"><table class="stack tt"><thead><tr><th>Reading</th><th>Now</th><th>Normal here</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  /* Health chart: daily history, where it is heading, the service window, and a hover read-out. */
  function draw() {
    const m = cur, box = $('cb'), svg = $('hc');
    if (!m || !m.hi || !box.clientWidth) return;
    const W = box.clientWidth, H = W < 520 ? 230 : 290, L = 30, Rp = 12, T = 10, B = 30, pw = W - L - Rp, ph = H - T - B;
    const n = m.hi.length, p = m.pr, x0 = -(n - 1), x1 = p ? Math.min(30, Math.max(6, Math.ceil(p.dS) + 2)) : 3;
    const X = d => L + (d - x0) / (x1 - x0) * pw, Y = v => T + (1 - v / 100) * ph;
    let s = `<rect x="${L}" y="${Y(100)}" width="${pw}" height="${Y(70) - Y(100)}" fill="var(--okb)"/><rect x="${L}" y="${Y(70)}" width="${pw}" height="${Y(40) - Y(70)}" fill="var(--planb)"/><rect x="${L}" y="${Y(40)}" width="${pw}" height="${Y(0) - Y(40)}" fill="var(--actb)"/>`;
    s += `<text class="bl" x="${L + 8}" y="${Y(70) - 7}" fill="var(--okt)">Healthy</text><text class="bl" x="${L + 8}" y="${Y(40) - 7}" fill="var(--plant)">Plan service</text><text class="bl" x="${L + 8}" y="${Y(0) - 7}" fill="var(--actt)">Act now</text>`;
    [0, 40, 70, 100].forEach(v => { s += `<text class="ax" x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`; });
    const step = W < 520 ? 14 : 7;
    for (let d = -(Math.floor((n - 2) / step) * step); d <= x1; d += step) { const lab = d === 0 ? 'Today' : fd(addD(d)).slice(4); s += `<line x1="${X(d)}" x2="${X(d)}" y1="${T + ph}" y2="${T + ph + 5}" stroke="var(--mut)"/><text class="ax" x="${X(d)}" y="${T + ph + 20}" text-anchor="middle"${d === 0 ? ' font-weight="700"' : ''}>${lab}</text>`; }
    s += `<line x1="${X(0)}" x2="${X(0)}" y1="${T}" y2="${T + ph}" stroke="var(--ink)" stroke-dasharray="3 4" opacity=".45"/>`;
    S.jobs.filter(j => j.m === m.id && j.s === 'done' && j.done).forEach(j => { const d = dayIdx(pd(j.done)); if (d >= x0 && d <= 0) s += `<line x1="${X(d)}" x2="${X(d)}" y1="${T + 18}" y2="${T + ph}" stroke="var(--ok)" stroke-width="2"/><text class="bl" x="${X(d) + 5}" y="${T + 28}" fill="var(--ok)">${esc(j.id)} done</text>`; });
    if (p) {
      if (p.tg === 20) s += `<line x1="${L}" x2="${L + pw}" y1="${Y(20)}" y2="${Y(20)}" stroke="var(--act)" stroke-dasharray="5 4"/><text class="bl" x="${L + 8}" y="${Y(20) - 6}" fill="var(--actt)">Breakdown risk high below 20</text>`;
      s += `<g class="pj"><path d="M${X(0)} ${Y(p.v)}L${X(p.dF)} ${Y(p.tg)}L${X(p.dS)} ${Y(p.tg)}Z" fill="var(--ink)" opacity=".13"/><path d="M${X(0)} ${Y(p.v)}L${X(p.dM)} ${Y(p.tg)}" stroke="var(--ink)" stroke-width="2" stroke-dasharray="6 5" fill="none"/></g>`;
      if (m.lo != null) s += `<g class="pj"><line x1="${X(m.lo)}" x2="${X(m.hiD)}" y1="${Y(p.tg)}" y2="${Y(p.tg)}" stroke="var(--${m.st})" stroke-width="6" stroke-linecap="round"/><text class="bl" x="${Math.min(X((m.lo + m.hiD) / 2), L + pw - 52)}" y="${Y(p.tg) + 20}" text-anchor="middle" fill="var(--ink)">Service window</text></g>`;
    }
    s += `<polyline class="hl" pathLength="1" points="${m.hi.map((v, i) => `${X(i - (n - 1)).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round"/><circle class="pj" cx="${X(0)}" cy="${Y(m.h)}" r="4.5" fill="var(--ink)"/>`;
    s += `<g id="hx" visibility="hidden"><line id="hxl" y1="${T}" y2="${T + ph}" stroke="var(--mut)"/><circle id="hxc" r="5" fill="var(--bg)" stroke="var(--ink)" stroke-width="2"/></g><rect id="hr" x="${L}" y="${T}" width="${pw}" height="${ph}" fill="transparent"/>`;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.style.height = H + 'px'; svg.innerHTML = s;
    svg.setAttribute('aria-label', `Health of ${machineName(m.id)} over ${n} days: from ${m.hi[0]} to ${m.h}.` + (p && m.lo != null ? ` Projected to reach ${p.tg} in ${m.lo} to ${m.hiD} days.` : ''));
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
    const all = alerts(), high = all.filter(a => a.live && a.st === 'act' && a.s !== 'closed' && (!siteF || byId(a.m)?.s === siteF)), o = all.filter(a => a.s !== 'closed').length;
    $('af').innerHTML = [['open', `Open (${o})`], ['high', `Cloud high (${high.length})`], ['closed', `Closed (${all.length - o})`], ['all', 'All']].map(([k, t]) => `<button type="button" data-af="${k}" aria-pressed="${af === k}">${t}</button>`).join('');
    const list = af === 'high' ? high : all.filter(a => af === 'all' || (af === 'open' ? a.s !== 'closed' : a.s === 'closed')).sort((a,b) => Number(b.st==='act')-Number(a.st==='act'));
    $('al').innerHTML = list.map(a => {
      const m = byId(a.m), j = a.job && S.jobs.find(x => x.id === a.job), key = m ? m.key : a.m.toLowerCase();
      let b = '';
      if (a.s === 'new') b += `<button class="btn" type="button" data-ack="${esc(a.id)}">Mark as seen</button>`;
      if (a.s !== 'closed' && !a.job && a.f && m && !jobOf(m)) b += `<button class="btn pri" type="button" data-bk="${esc(key)}">Book a mechanic</button>`;
      if (a.st === 'nd' && a.s !== 'closed') b += `<a class="btn" href="#m-${esc(key)}">Check the unit</a>`;
      if (a.st === 'sc' && a.s !== 'closed') b += `<a class="btn" href="#m-${esc(key)}">See the sensor</a>`;
      return `<div class="al">${a.t ? `<time datetime="${a.t.toISOString()}">${a.live && a.st === 'nd' ? 'Last reading · ' : ''}${fd(a.t)}, ${ft(a.t)}</time>` : '<span>Awaiting data</span>'}<div><p style="margin:0 0 4px">${chip(a.st)} <a href="#m-${esc(key)}"><b>${esc(machineName(a.m))}</b></a> <span class="sm mut">${m ? esc(site(m).short) + ((U() || {}).role === 'admin' ? ' · ' + esc(custOf(m).name) : '') : ''}</span>${a.pat ? ' <span class="pill pt">Fleet pattern</span>' : ''}</p><p class="msg">${esc(a.msg)}</p><p class="sm mut" style="margin:0"><span class="pill">${SL[a.s] || a.s}</span>${j ? ` ${esc(j.id)}: ${j.s === 'done' ? 'done ' + fd(pd(j.done)) + ' by ' + esc(j.who) : j.s === 'sched' ? esc(j.who) + ', ' + fd(pd(j.due)) : 'waiting to be booked'}` : ''}</p></div><div class="acts">${b}</div></div>`;
    }).join('') || '<p class="mut">No alerts here.</p>';
  }

  /* ================= SERVICE: booking a mechanic and recording a job done ================= */
  /* A mechanic's day, d days from today: 'booked' (a HICORE job, j), 'busy' (other work), 'off' or 'free'. */
  const dayNo = d => Math.round(day0(d).getTime() / 864e5);
  function dayState(mech, d) {
    const date = addD(d), y = ymd(date);
    const j = S.jobs.find(x => x.mech === mech.id && x.s === 'sched' && x.due === y);
    return j ? { st: 'booked', j, date } : { st: HC.mechBase(mech, dayNo(date), date.getDay()), date };
  }
  /* Bookable days: tomorrow to 30 days ahead. */
  const DAYS = () => Array.from({ length: HC.CAL_DAYS }, (_, i) => i + 1);
  const freeDays = mech => DAYS().filter(d => dayState(mech, d).st === 'free');
  const mechsFor = m => HC.MECHS.filter(x => x.covers.includes(m.s));
  const nextId = () => 'JB-' + crypto.randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase();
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
  const whoLine = j => `${esc(j.who)} ${j.cert ? '<span class="pill ok">HICORE-certified</span>' : '<span class="pill">Outside mechanic</span>'}`;

  function bookPanel(m) {
    const ms = mechsFor(m);
    const rows = ms.map(x => {
      const fr = freeDays(x);
      return `<div class="mk"><p class="mkh"><b>${esc(x.name)}</b> <span class="sm mut">based in ${esc(HC.SITE[x.base].short)} · ${fr.length} free ${fr.length === 1 ? 'day' : 'days'} in the next ${HC.CAL_DAYS}</span></p>
        <div class="dcs" role="group" aria-label="Free days for ${esc(x.name)}">${fr.map(d => { const dt = addD(d), y = ymd(dt), on = bk.mech === x.id && bk.date === y;
          return `<button type="button" class="dc" data-pick="${x.id}|${y}" aria-pressed="${on}"><span>${WD[dt.getDay()]}</span><b>${dt.getDate()}</b><span>${MO[dt.getMonth()]}</span></button>`; }).join('') || '<p class="mut sm">No free days in the next 30.</p>'}</div></div>`;
    }).join('');
    const request = $('svc-request'), pick = bk.mech && bk.date && HC.MECH[bk.mech];
    const close = pick ? '' : '<div class="acts"><button class="btn" type="button" data-bkx="1">Close</button></div>';
    updateList('svc-days', `<p class="mut sm">${ms.length ? `Mechanics who cover ${esc(site(m).short)}, with the days they are free. Days off and days already booked aren’t shown.` : `No certified mechanic covers ${esc(site(m).short)} yet. You can record a job done by an outside mechanic instead.`}</p>${rows}${close}`);
    if (!pick) { request.replaceChildren(); return; }
    if (request.firstElementChild?.dataset.bkf !== m.key) {
      request.innerHTML = `<form class="fm" data-bkf="${esc(m.key)}"><p class="sm mut">Bookings sync across demo devices. Save the brief to share it with your mechanic.</p><label for="bk-note">What’s the problem?<textarea id="bk-note" rows="3">${esc(problemNote(m))}</textarea></label>
        <div class="acts"><button class="btn pri" id="bk-submit" type="submit"></button><button class="btn" type="button" data-bkx="1">Cancel</button></div></form>`;
    }
    const label = `Book ${pick.name} for ${fd(pd(bk.date))}`;
    if ($('bk-submit').textContent !== label) $('bk-submit').textContent = label;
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
      <p class="err" id="jd-err" role="alert" hidden></p>
      <div class="acts"><button class="btn pri" type="submit">Save the job done</button><button class="btn" type="button" data-jdx="1">Cancel</button></div></form>`;
  }
  /* The Service box on a machine page. */
  function svcView(m) {
    const u = U() || {}, j = jobOf(m), mech = u.role === 'mechanic';
    const past = S.jobs.filter(x => x.m === m.id && x.s === 'done').sort((a, b) => b.done.localeCompare(a.done));
    let h = '';
    if (j && j.s === 'sched') h += `<div class="bkd"><p><b>${esc(j.id)}: ${fd(pd(j.due))}</b> with ${whoLine(j)}</p><p class="sm">${j.conf ? 'Confirmed by the mechanic.' : 'Waiting for the mechanic to confirm.'}${j.note ? ' Problem: ' + esc(j.note) : ''}</p>${snapshot(j)}
      <div class="acts">${mech ? (j.conf ? '' : `<button class="btn pri" type="button" data-cf="${esc(j.id)}">Confirm the booking</button>`) + (jdOpen === j.id ? '' : `<button class="btn${j.conf ? ' pri' : ''}" type="button" data-jd="${esc(j.id)}">Record the job done</button>`)
        : `<button class="btn" type="button" data-cx="${esc(j.id)}">Cancel the booking</button>`}</div></div>`;
    else if (!mech) h += `<p class="mut sm">${m.st === 'act' || m.st === 'plan' ? 'This machine needs a service. Book a HICORE-certified mechanic, or record a job an outside mechanic has done.' : 'No service booked.'}</p>
      <div class="acts">${bk.key === m.key ? '' : `<button class="btn${m.st === 'act' || m.st === 'plan' ? ' pri' : ''}" type="button" data-bk="${esc(m.key)}">Book a mechanic</button>`}${jdOpen === 'out:' + m.key ? '' : `<button class="btn" type="button" data-jd="out:${esc(m.key)}">Record a job done</button>`}</div>`;
    updateList('svc-status', h);

    // Live readings and booking confirmations can change without ending the edit.
    // Keep the original controls mounted so the browser retains the draft, focus and selection.
    const booking = !mech && bk.key === m.key && j?.s !== 'sched';
    $('svc-book').hidden = !booking;
    if (booking) bookPanel(m);
    else $('svc-request').replaceChildren();

    const report = $('svc-report'), open = mech ? j && jdOpen === j.id : jdOpen === 'out:' + m.key;
    if (!open) report.replaceChildren();
    else if (report.firstElementChild?.dataset.jdf !== jdOpen) report.innerHTML = doneForm(m, mech ? j : null);
    else {
      const date = $('jd-date'), today = ymd(nowD());
      if (date.max !== today) date.max = today;
    }

    updateList('svc-history', past.length ? `<h3 class="pj3">Jobs done on this machine</h3><ul class="jdl">${past.map(x => `<li><p><b>${fd(pd(x.done))}</b> · ${esc(x.task)} · ${whoLine(x)}</p>${x.rep ? `<p class="sm mut">${esc(repText(x.rep))}</p>` : ''}</li>`).join('')}</ul>` : '');
  }

  /* Customer and admin: what needs a mechanic, what is booked, what is done. */
  function serviceView() {
    const vis = visIds(), js = S.jobs.filter(j => vis.has(j.m)), delays = blockers();
    const need = machines().filter(m => (m.st === 'act' || m.st === 'plan') && m.f && !jobOf(m)).sort(byRank);
    $('kbs').textContent = `${need.length} ${need.length === 1 ? 'machine needs' : 'machines need'} a mechanic · ${js.filter(j => j.s === 'sched').length} booked`;
    const card = (j, k) => {
      const m = byId(j.m), c = k === 'done' ? repairCost(j) : HC.COST[j.f] || HC.COST.pump, key = m ? m.key : j.m.toLowerCase();
      return `<div class="job"><p class="sm mut">${esc(j.id)} · <a href="#m-${esc(key)}">${esc(machineName(j.m))}</a>${demoName(m)}${m ? ' · ' + esc(site(m).short) : ''}</p><p><b>${esc(j.task)}</b></p>
        <p class="sm">${k === 'done' ? `Done ${fd(pd(j.done))} by ${whoLine(j)}${c ? `. Estimated saving about ${inr(c.b(rateFor(j.m)) - c.e(rateFor(j.m)))} against a breakdown.` : '.'}` : `${fd(pd(j.due))} with ${whoLine(j)}. ${j.conf ? 'Confirmed.' : 'Waiting for the mechanic to confirm.'} Estimated ${inr(c.e(rateFor(j.m)))}.`}</p>
        ${k === 'sched' ? delays.filter(x => x.jobId === j.id && x.reason !== 'To confirm').map(x => `<p class="sm"><b>${esc(blockerText(x))}</b></p>`).join('') : ''}
        ${k === 'done' && j.rep ? `<p class="sm mut">${esc(repText(j.rep))}</p>` : ''}</div>`;
    };
    const cols = [
      ['To book', need.map(m => `<div class="job"><p class="sm mut"><a href="#m-${esc(m.key)}">${esc(machineName(m.id))}</a>${demoName(m)} · ${esc(site(m).short)}</p><p><b>${esc(HC.F[m.f].job)}</b></p><p class="sm">${chip(m.st)} Needed: ${m.svc ? esc(byWhen(m)) : 'soon'}.</p><div class="acts"><button class="btn pri" type="button" data-bk="${esc(m.key)}">Book a mechanic</button></div></div>`)],
      ['Booked', js.filter(j => j.s === 'sched').sort((a, b) => a.due.localeCompare(b.due)).map(j => card(j, 'sched'))],
      ['Done', js.filter(j => j.s === 'done').sort((a, b) => b.done.localeCompare(a.done)).map(j => card(j, 'done'))]
    ];
    $('kb').innerHTML = cols.map(([t, items]) => `<div class="col"><h2>${t}<span class="mut">${items.length}</span></h2>${items.join('') || '<p class="empty">Nothing here.</p>'}</div>`).join('');
  }

  /* Mechanic: their bookings, soonest first, then what they have done. */
  function jobsView() {
    const u = U(), me = HC.MECH[u.mechanic], mine = S.jobs.filter(j => j.mech === me.id);
    const up = mine.filter(j => j.s === 'sched').sort((a, b) => {
      const priority = j => dayIdx(pd(j.due)) < 0 ? 0 : byId(j.m)?.st === 'act' ? 1 : dayIdx(pd(j.due)) === 0 ? 2 : !j.conf ? 3 : 4;
      return priority(a) - priority(b) || a.due.localeCompare(b.due);
    }), done = mine.filter(j => j.s === 'done').sort((a, b) => b.done.localeCompare(a.done));
    const toConf = up.filter(j => !j.conf).length;
    const overdue = up.filter(j => dayIdx(pd(j.due)) < 0).length;
    $('jh').textContent = 'My jobs · ' + (up.length ? up.length + ' booked' + (overdue ? ' · ' + overdue + ' overdue' : '') : 'No bookings');
    $('js').textContent = `${me.name} · covers ${me.covers.map(s => s==='lab'?'Chennai operations centre':s==='chn'?'Oragadam quarry':HC.SITE[s].short).join(' and ')}${toConf ? ` · ${toConf} to confirm` : ''}`;
    const row = j => {
      const m = byId(j.m), key = m ? m.key : j.m.toLowerCase(), signal = m && Rig.cardSignal(m);
      const windowEnd = m && endDay(m);
      return `<article class="mjob ${m ? m.st : ''}"><div class="mjd"><span>${WD[pd(j.due || j.done).getDay()]}</span><b>${pd(j.due || j.done).getDate()}</b><span>${MO[pd(j.due || j.done).getMonth()]}</span></div>
        <div><p class="sm mut" style="margin:0">${esc(j.id)} · ${esc(custOf(j.m).name)} · ${m ? esc(site(m).name) : ''}</p>
        <h3><a href="#m-${esc(key)}">${esc(machineName(j.m))}</a>${demoName(m)} · ${esc(j.task)}</h3>
        ${j.s === 'done' ? `<p class="sm">${esc(repText(j.rep)) || 'Done.'}</p>` : `${m ? `<p class="job-issue">${chip(cardStatus(m))} <b>${esc(machineIssue(m,signal))}</b></p>
          <p class="sm">${esc([machineEvidence(m,signal),serviceLine(m)].filter(Boolean).join(' · '))}</p>
          ${bookingWarning(j, windowEnd)}${partsLine({m,end:windowEnd})}` : ''}${snapshot(j)}${j.note ? `<p class="sm mut">Customer’s note: ${esc(j.note)}</p>` : ''}`}
        <div class="acts">${j.s === 'sched' ? (j.conf ? '<span class="pill ok">Confirmed</span>' : `<button class="btn pri" type="button" data-cf="${esc(j.id)}">Confirm</button>`) + `<a class="btn" href="#m-${esc(key)}" data-jdgo="${esc(j.id)}">Open the machine and record the job</a>` : ''}</div></div>
        ${m && j.s === 'sched' ? `<div class="mjr">${smallHealth(m, 56)}</div>` : ''}</article>`;
    };
    updateList('jl', (up.length ? up.map(row).join('') : '<p class="empty">Nothing booked. New bookings from customers appear here.</p>') + (done.length ? `<h2>Done</h2>${done.map(row).join('')}` : ''));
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
        : `<div class="cd ${x.st}"><b>${dt.getDate()}${dt.getDate() === 1 || d === 1 ? ' ' + MO[dt.getMonth()] : ''}</b><span>${x.j ? `<a href="#m-${esc(x.j.m.toLowerCase())}">${esc(x.j.m)}</a>` : CALW[x.st]}</span></div>`;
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
    productHealth('mechanic-health');
    $('mks').textContent = `${HC.MECHS.length} mechanics covering ${new Set(HC.MECHS.flatMap(x => x.covers)).size} sites`;
    $('mkl').innerHTML = legend() + HC.MECHS.map(x => {
      const up = S.jobs.filter(j => j.mech === x.id && j.s === 'sched').length, fr = freeDays(x);
      return `<div class="mkr"><div><p style="margin:0"><b>${esc(x.name)}</b></p><p class="sm mut" style="margin:0">Covers ${x.covers.map(s => s==='lab'?'Chennai operations centre':s==='chn'?'Oragadam quarry':HC.SITE[s].short).join(', ')} · ${up} booked · ${fr.length ? 'next free ' + fd(addD(fr[0])) : 'no free days'}</p></div>${calendar(x, true)}</div>`;
    }).join('');
  }

  /* ================= SAVINGS ================= */
  let savingsDays = 30;
  $('sv-period').addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button) return;
    savingsDays = Number(button.value);
    for (const b of $('sv-period').children) b.setAttribute('aria-pressed', String(b === button));
    savingsView();
  });
  function savingsView() {
    const fleet = machines(), R = S.rates, byMachine = new Map(fleet.map(m => [m.id, m]));
    const { visits, done, open, saved, stake } = totals(fleet, savingsDays);
    const date = d => `${d.getDate()} ${MO[d.getMonth()]} ${d.getFullYear()}`;
    const count = (n, label) => `${n} ${label}${n === 1 ? '' : 's'}`;
    $('sv-dates').textContent = savingsDays ? `Jobs completed ${date(addD(1 - savingsDays))} – ${date(nowD())}` : 'All completed jobs through ' + date(nowD());
    $('ex-savings').hidden = !fleet.some(m => m.demo);
    const metric = (label, value, note) => `<div><strong>${label}</strong><b>${value}</b><span>${note}</span></div>`;
    updateList('sf', metric('Estimated savings', inr(saved), count(done.length, 'confirmed repair')) +
      metric('Completed jobs', visits.length, count(new Set(visits.map(j => j.m)).size, 'machine') + ' serviced') +
      metric('At stake now', inr(stake), count(open.length, 'open problem')));
    function item(m, job) {
      const fault = job ? job.rep?.fault : m.f, cost = job ? repairCost(job) : HC.COST[fault];
      const rates = rateFor(m.id), early = cost ? cost.e(rates) : 0, breakdown = cost ? cost.b(rates) : 0;
      return { m, job, fault, cost, early, breakdown, difference: breakdown - early };
    }
    const history = visits.sort((a, b) => b.done.localeCompare(a.done) || (b.doneAt || 0) - (a.doneAt || 0)).map(j => item(byMachine.get(j.m), j));
    const risks = open.map(m => item(m)).sort((a, b) => b.difference - a.difference);
    const max = [...history, ...risks].reduce((n, r) => Math.max(n, r.early, r.breakdown), 1);
    const bar = (label, value) => `<div class="ln"><span>${label}</span><i aria-hidden="true"><i style="width:${100 * value / max}%"></i></i><span>${inr(value)}</span></div>`;
    function comparison({ m, job, fault, cost, early, breakdown, difference }) {
      const name = cost ? HC.F[fault].short : fault === 'none' ? 'No fault found' : 'Fault unconfirmed';
      const meta = job ? `${esc(job.id)} · ${date(pd(job.done))}` : chip(m.st);
      const amount = cost ? `<span>${job ? 'Est. saving' : 'At stake'}</span><b>${inr(difference)}</b>` : '<span>No estimate</span>';
      return `<article class="it"><div class="sv-line"><div><a href="#m-${esc(m.key)}">${esc(machineName(m.id))}</a>${demoName(m)} · ${esc(name)}<div class="sv-meta">${meta}</div></div>
        <div class="sv-amount">${amount}</div></div>
        ${cost ? bar(job ? 'Early repair' : 'Fix now', early) + bar('If it breaks', breakdown) : ''}</article>`;
    }
    updateList('sv-jobs', history.map(comparison).join('') || '<p class="mut">No completed jobs in this period.</p>');
    updateList('sv-open', risks.map(comparison).join('') || '<p class="mut">No open problems with cost estimates.</p>');
    updateList('how', Object.keys(HC.COST).map(k => `<tr><td><b>${esc(HC.F[k].short)}</b></td><td>${esc(HC.COST[k].et)}<br><span class="mut">${inr(HC.COST[k].e(R))}</span></td><td>${esc(HC.COST[k].bt)}<br><span class="mut">${inr(HC.COST[k].b(R))}</span></td></tr>`).join(''));
  }
  function ratesForm() {
    $('rt').innerHTML = HC.RL.map(([k, l]) => `<label for="r-${k}">${esc(l)} (₹)<input id="r-${k}" type="number" min="0" step="500" inputmode="numeric" value="${S.rates[k]}"></label>`).join('');
  }
  ratesForm();
  $('rt').addEventListener('input', e => { const k = e.target.id.slice(2), v = Number(e.target.value); if (Object.hasOwn(HC.R0,k) && isFinite(v) && v >= 0) maintenance.rate(k,v); });

  /* ================= UNITS ================= */
  function unitReporting(m) { return m.bundle ? m.bundle.online : m.last != null && m.last <= 15; }
  function unitsView() {
    const all = machines(), on = all.filter(unitReporting).length;
    $('sysh').textContent = `${on} of ${all.length} HICORE units sending data`;
    $('sys').innerHTML = all.slice().sort((a, b) => (b.last == null ? 1e9 : b.last) - (a.last == null ? 1e9 : a.last)).map(m => {
      return `<tr><td><a href="#m-${esc(m.key)}"><b>${esc(machineName(m.id))}</b></a><br><span class="sm mut">${esc(site(m).short)}${demoName(m)}</span></td><td>${esc(machineName(m.unit))}</td><td>${!unitReporting(m) ? chip('nd') + ' ' : ''}${ago(m.last)}</td><td>${esc(m.sig)}</td><td>${m.q ? `${m.q.toLocaleString('en-IN')} readings, ${m.last > 15 ? 'will upload on reconnect' : 'uploading now'}` : m.src === 'live' ? '—' : 'Nothing'}</td></tr>`;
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
    const a = S.api, u = U() || {}, cu = HC.CUST[u.customer] || {}, clk = clockText(), mc = HC.MECH[u.mechanic];
    const link = a.state === 'disabled' ? (S.showSample ? 'Showing fleet records' : 'Not connected yet') : { connecting: 'Connecting…', ok: Object.values(S.live).some(m => m.st !== 'nd') || !S.showSample ? 'Connected to the HICORE cloud' : 'Connected to the HICORE cloud. No machine has an assessment yet, showing fleet records', partial: 'Connected, some machines not answering', off: 'Not connected yet', paused: 'The HICORE cloud is disconnected. Check the machine connection', down: 'Can’t reach the HICORE cloud right now' }[a.state] || a.state;
    $('ds').innerHTML = `<dt>Signed in as</dt><dd>${esc(displayName(u))}, ${esc(u.title)}</dd><dt>Email</dt><dd>${esc(u.email)}</dd>` +
      (u.role === 'customer' ? `<dt>Company</dt><dd>${esc(cu.name)}</dd><dt>Customer code</dt><dd>${esc(cu.code)}</dd>` : u.role === 'driver' ? `<dt>Assigned machine</dt><dd>${esc(machineName(u.machine))}</dd>` : u.role === 'site' ? `<dt>Site</dt><dd>${esc(HC.SITE[u.site].name)}</dd>` : u.role === 'admin' ? '<dt>Sees</dt><dd>Every customer, machine and mechanic</dd>' : `<dt>Covers</dt><dd>${esc(mc.covers.map(s => HC.SITE[s].name).join('; '))}</dd>`) +
      (u.role === 'mechanic' ? '' : `<dt>Data</dt><dd>${u.role === 'site' || u.role === 'driver' && sampleIds.has(u.machine) ? 'Fleet records' : esc(link)}</dd>`) +
      (a.lastOk ? `<dt>Last update</dt><dd>${ft(a.lastOk)}</dd>` : '') + (clk ? `<dt>Clock</dt><dd>${esc(clk)}</dd>` : '');
    $('ds-c').hidden = ['mechanic', 'driver', 'site'].includes(u.role);
    $('dm-d').textContent = `Follow a pump wear alert on ${demoId()} over one minute. The walkthrough runs only in this browser.`;
    $('o-excavators').checked = S.showExcavators;
    $('o-sample').checked = S.showSample; $('o-poll').value = String(S.poll);
  }

  /* ================= HISTORY: alerts raised and service jobs, newest first ================= */
  let hm = '', hf = '', ht = '';
  function events() {
    const ev = [], al = alerts(), vis = visIds();
    for (const a of al) if (a.t) ev.push({ t: a.t, m: a.m, st: a.st, k: a.live && a.st === 'nd' ? 'Last reading' : a.pat ? 'Fleet pattern alert' : 'Alert', text: a.msg, sub: SL[a.s] });
    for (const j of S.jobs) {
      if (!vis.has(j.m)) continue;
      const by = `${j.who}${j.cert ? ' (HICORE-certified)' : ' (outside mechanic)'}`;
      if (j.booked) ev.push({ t: new Date(j.booked), m: j.m, st: 'plan', k: 'Booking', text: `${j.id}: ${j.who} booked for ${fd(pd(j.due))}`, sub: j.s === 'cx' ? 'Cancelled' : j.note || '' });
      const first = al.filter(a => a.job === j.id).sort((x, y) => x.t - y.t)[0];
      const made = j.created ? new Date(j.created) : first ? new Date(+first.t + 36e5) : null;
      if (made && !j.booked && !j.fresh) ev.push({ t: made, m: j.m, st: 'plan', k: 'Service job', text: `${j.id} created: ${j.task}`, sub: j.s === 'sched' ? `Booked for ${fd(pd(j.due))} with ${j.who}` : j.s === 'todo' ? 'Waiting to be booked' : '' });
      if (j.s === 'done' && j.done) { const d = j.fresh && j.doneAt && j.done === ymd(nowD()) ? new Date(j.doneAt) : pd(j.done); if (+d === +pd(j.done)) d.setHours(16, 0); const cs = repairCost(j);
        ev.push({ t: d, m: j.m, st: 'ok', k: 'Job done', text: `${j.id} done: ${j.task}`, sub: [`By ${by}`, repText(j.rep), cs ? `Estimated saving about ${inr(cs.b(rateFor(j.m)) - cs.e(rateFor(j.m)))} against a breakdown` : ''].filter(Boolean).join(' · ') }); }
    }
    return ev.sort((a, b) => b.t - a.t);
  }
  function historyView() {
    const all = events(), ids = [...new Set(all.map(e => e.m))].sort();
    $('hm').innerHTML = '<option value="">All machines</option>' + ids.map(id => `<option value="${esc(id)}"${id === hm ? ' selected' : ''}>${esc(machineName(id))}</option>`).join('');
    const from = hf ? pd(hf) : null, to = ht ? pd(ht) : null; if (to) to.setHours(23, 59, 59);
    const list = all.filter(e => (!hm || e.m === hm) && (!from || e.t >= from) && (!to || e.t <= to));
    const u = U() || {}, cu = HC.CUST[u.customer] || {};
    $('hs').textContent = `${list.length} ${list.length === 1 ? 'event' : 'events'}${hm ? ' for ' + machineName(hm) : ''} · ${cu.code ? cu.code + ' · ' + (cu.name || '') + ' · ' : ''}as of ${fd(nowD())}, ${ft(nowD())}`;
    let lastDay = '', html = '';
    const dayName = d => { const i = dayIdx(d); return i === 0 ? 'Today' : i === -1 ? 'Yesterday' : fd(d); };
    for (const e of list) {
      const dn = dayName(e.t);
      if (dn !== lastDay) { html += `<h3 class="hd3">${esc(dn)}</h3>`; lastDay = dn; }
      const m = byId(e.m);
      html += `<div class="he"${m ? ` data-go="m-${esc(m.key)}"` : ''}><time>${ft(e.t)}</time><span class="mid">${EXC}<span>${m ? `<a href="#m-${esc(m.key)}">${esc(machineName(e.m))}</a>` : esc(machineName(e.m))}<br><span class="sm mut">${esc(e.k)}</span></span></span><span><b>${esc(e.text)}</b>${e.sub ? `<br><span class="sm mut">${esc(e.sub)}</span>` : ''}</span>${chip(e.st)}</div>`;
    }
    $('hl').innerHTML = html || '<p class="empty">No events match these filters.</p>';
  }

  /* ================= HOME: the fleet on a globe ================= */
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
  const donut = (c, sz, selected = gHea, parts = false) => {
    const total = c.act + c.plan + c.ok + c.nd + (c.sc || 0), tot = total || 1, r = sz / 2 - 9, C = 2 * Math.PI * r, gap = 3;
    let off = 0, arcs = '';
    for (const k of ['act', 'plan', 'sc', 'nd', 'ok']) {
      if (!c[k]) continue;
      const len = C * c[k] / tot, show = Math.max(0.5, len - (Object.values(c).filter(Boolean).length > 1 ? gap : 0));
      arcs += `<circle cx="${sz / 2}" cy="${sz / 2}" r="${r}" fill="none" stroke="var(--${k === 'sc' ? 'plan' : k})" stroke-width="10" stroke-dasharray="${show.toFixed(1)} ${(C - show).toFixed(1)}" stroke-dashoffset="${(-off).toFixed(1)}" transform="rotate(-90 ${sz / 2} ${sz / 2})"${selected && selected !== k ? ' opacity=".25"' : ''}/>`;
      off += len;
    }
    const center = parts ? `<text x="50%" y="50%" dy=".33em" text-anchor="middle" class="dn">${c.ok}/${tot}</text>` :
      `<text x="50%" y="50%" dy=".1em" text-anchor="middle" class="dn">${total}</text><text x="50%" y="50%" dy="1.9em" text-anchor="middle" class="dl">${total === 1 ? 'machine' : 'machines'}</text>`;
    return `<svg viewBox="0 0 ${sz} ${sz}" width="${sz}" height="${sz}" role="img" aria-label="${c.act} act now, ${c.plan} plan service, ${c.ok} healthy, ${c.nd} no data${c.sc ? `, ${c.sc} sensor checks` : ''}"><circle cx="${sz / 2}" cy="${sz / 2}" r="${r}" fill="none" stroke="var(--line)" stroke-width="10"/>${arcs}${center}</svg>`;
  };
  /* The spares price index: each item's price against its own price 90 days ago, weighted by a typical year's spend. */
  function sparesIndex(days, ahead) {
    const ser = HC.PRICE_ITEMS.map(it => ({ w: HC.PRICE_W[it.k], s: HC.priceSeries(it.k, S.rates[it.k] || 1, 180, ahead) }));
    const at = (pick) => ser.reduce((t, o) => t + o.w * pick(o.s) , 0);
    const base = at(s => s.hist[180 - days].v / s.hist[179].v);
    const hist = Array.from({ length: days }, (_, i) => 100 * at(s => s.hist[180 - days + i].v / s.hist[179].v) / base);
    const fc = Array.from({ length: ahead }, (_, i) => 100 * at(s => s.fc[i].v / s.hist[179].v) / base);
    return { hist, fc };
  }
  const spark = (hist, fc, w, h) => {
    const all = hist.concat(fc), lo = Math.min(...all), hi = Math.max(...all), n = all.length - 1;
    const X = i => (i / n * (w - 4) + 2).toFixed(1), Y = v => (h - 3 - (v - lo) / (hi - lo || 1) * (h - 6)).toFixed(1);
    const ph = hist.map((v, i) => `${X(i)},${Y(v)}`).join(' '), pf = [hist.length - 1, ...fc.map((_, i) => hist.length + i)].map((i, j) => `${X(i)},${Y(j ? fc[j - 1] : hist.at(-1))}`).join(' ');
    return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${ph}" fill="none" stroke="var(--lk)" stroke-width="1.6" vector-effect="non-scaling-stroke"/><polyline points="${pf}" fill="none" stroke="var(--lk)" stroke-width="1.6" stroke-dasharray="3 3" opacity=".7" vector-effect="non-scaling-stroke"/><circle cx="${X(hist.length - 1)}" cy="${Y(hist.at(-1))}" r="2.6" fill="var(--lk)"/></svg>`;
  };
  const pctTxt = v => `${v >= 0 ? '▲' : '▼'} ${Math.abs(v).toFixed(1)} %`;
  function homeView() {
    const adm = (U() || {}).role === 'admin';
    $('gc-l').hidden = !adm;
    if (adm) $('gc').innerHTML = '<option value="">All</option>' + HC.CUSTOMERS.map(c => `<option value="${c.code}"${c.code === custF ? ' selected' : ''}>${esc(c.name)}</option>`).join('');
    const sites = siteAgg();
    $('gr').innerHTML = '<option value="">All</option>' + REGIONS.filter(r => sites.some(x => x.region === r)).map(r => `<option${r === gReg ? ' selected' : ''}>${r}</option>`).join('');
    $('gh').value = gHea;
    /* HUD: the region's machines (the health filter only highlights) */
    const inReg = sites.filter(x => !gReg || x.region === gReg), c = { act: 0, plan: 0, ok: 0, nd: 0 };
    inReg.forEach(x => { for (const k in c) c[k] += x.c[k]; });
    $('hdonut').innerHTML = donut(c, 132);
    const SHORT = { act: 'Act now', plan: 'Plan', ok: 'Healthy', nd: 'No data' };
    $('hleg').innerHTML = ['act', 'plan', 'ok', 'nd'].map(k => `<button type="button" class="${k}" data-gh="${k}" aria-pressed="${gHea === k}" title="${SN[k]}: show only these">${IC[k]}<b>${c[k]}</b><span>${SHORT[k]}</span></button>`).join('');
    const d = decisions(inReg.flatMap(x => x.ms));
    const first = d.rows.filter(r => isFault(r.m) || r.severity).sort((a,b) => score(b) - score(a) || byDecision(a,b)).slice(0, 4);
    updateList('hact', first.map(({ m, label, end, list }) => {
      const st = m.st === 'ok' && m.sensor ? 'sc' : m.st;
      const due = end == null ? (list.length ? 'Check' : 'Review') : end === 0 ? 'Now' : fd(addD(end));
      const title = [SN[st], HC.F[m.f]?.short || m.sensor, ...list.map(blockerText)].filter(Boolean).join(' · ');
      return `<li><a href="#m-${esc(m.key)}" class="${st}" title="${esc(title)}">${IC[st]}<b>${esc(machineName(m.id))}</b><time>${due}</time><span>${SN[st]} · <strong>${esc(label)}</strong></span></a></li>`;
    }).join('') || '<li class="none">Nothing to act on</li>');
    updateList('hcost', `<a class="hcl" href="#savings"><p><b>${inr(d.stake)}</b><span>At stake</span><b>${inr(d.saved)}</b><span>Saved (30 d)</span></p></a>
      <div class="value-links"><a href="#today" class="pill" data-blocked>${d.blocked} blocked</a><a href="#service">Service →</a></div>`);

    updateList('hsl', sites.map(x => `<button type="button" data-gs="${x.id}" class="${x.worst}${x.dim ? ' dim' : ''}" aria-pressed="${gSel === x.id}" aria-label="${esc(x.short)}, ${x.n} machines, ${SN[x.worst]}">${IC[x.worst]}${esc(x.short)}<b>${x.n}</b></button>`).join(''));
    /* status line */
    const a = S.api, live = Object.values(S.live).filter(m => sees(m) && m.st !== 'nd').length;
    $('glive').innerHTML = `<i class="${a.state === 'ok' || a.state === 'partial' ? 'on' : ''}"></i>${a.state === 'ok' || a.state === 'partial' ? `Live: ${live} reporting` : S.showSample ? 'Fleet overview' : 'Not connected'}<span>${ft(nowD())}</span>`;
    const demos = inReg.flatMap(x=>x.ms).filter(m=>m.demo).length;
    $('ex-globe').hidden = !demos;
    if (demos) {
      const reporting = inReg.flatMap(x=>x.ms).filter(m=>m.src==='live' && m.st!=='nd').length;
      $('glive').innerHTML = `<i class="${reporting?'on':''}"></i>${reporting} cloud reporting · ${demos} assigned excavators<span>${ft(nowD())}</span>`;
    }
    /* globe */
    if (!G) {
      G = HC.globe.mount($('gl'), {
        pad: () => !$('gl').offsetWidth ? { r: 0, b: 0 } : innerWidth >= 900 ? { r: Math.min(360, $('hud').offsetWidth + 40), b: 0 } : { r: 0, b: $('hud').offsetHeight + 12 },
        onSelect: (id, tap) => { gSel = id || ''; if (tap) gHi = ''; siteCard(); homeHud(); }
      });
      G.sites(sites); G.fly(78, 20, 0.9, 0); setTimeout(() => { if (!gSel) G.fit(siteAgg().filter(x => !x.dim).map(x => x.id), 1200); }, 120);
      gSig = gReg + '|' + gHea + '|' + custF + '|' + sites.map(x=>x.id).sort().join(',');
    } else {
      if (!G.view().w || !G.view().h) G.resize();
      G.sites(sites);
      const sig = gReg + '|' + gHea + '|' + custF + '|' + sites.map(x=>x.id).sort().join(',');
      if (sig !== gSig) { gSig = sig; const keep = sites.filter(x => !x.dim).map(x => x.id); G.fit(keep.length ? keep : null); }
    }
    if (pendingSite && sites.some(x=>x.id===pendingSite)) {
      G.select(pendingSite); pendingSite=''; homeHud();
    }
    siteCard();
  }
  let pendingSite = '';
  document.addEventListener('click', e => {
    const link = e.target.closest('a[data-locate]');
    if (!link) return;
    const m = byId(link.dataset.locate);
    gReg = gHea = gSel = gHi = '';
    pendingSite = m?.s || siteF || '';
    if (m && link.id === 'ex-locate') gHi=m.id;
  });
  const homeHud = () => document.querySelectorAll('#hsl [data-gs]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.gs === gSel)));
  function siteCard() {
    const box = $('gsite'), x = gSel && siteAgg().find(s => s.id === gSel);
    if (!x) { box.hidden = true; return; }
    const S0 = HC.SITE[x.id];
    box.hidden = false;
    updateList('gsite', `<div class="gsh"><div><h2>${esc(S0.name)}</h2><p>${esc(S0.region)}<span>${esc(plus.wxNow(S0))}</span>${plus.alt(S0) !== '—' ? `<span>${plus.alt(S0)}</span>` : ''}</p></div><button type="button" class="gx" data-gx="1" aria-label="Close the site card"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
      ${S0.demo ? `<p class="ex-location">${esc(S0.address)}<br>${EX.coords(S0)}</p>` : ''}
      <ul class="gml">${x.ms.map(m => m.demo ? `<li class="ex-row ${m.st}${m.id === gHi ? ' hi' : ''}${gHea && m.st !== gHea ? ' dim' : ''}"><a href="#m-${esc(m.key)}">${IC[m.st]}<span><b>${esc(m.demo.name)} · ${esc(machineName(m.id))}</b>${esc(m.demo.model)} · ${esc(m.activity.phase)} · ${SN[m.st]}</span>${smallHealth(m,34)}</a></li>` : `<li class="${m.st}${m.id === gHi ? ' hi' : ''}${gHea && m.st !== gHea ? ' dim' : ''}"><a href="#m-${esc(m.key)}">${IC[m.st]}<b>${esc(machineName(m.id))}</b><span>${esc(m.st === 'act' || m.st === 'plan' ? (m.f && HC.F[m.f] ? HC.F[m.f].short : 'Needs a look') : m.st === 'nd' ? 'No data' : typeName(m))}</span>${smallHealth(m, 34)}</a></li>`).join('')}</ul>`);
  }
  /* Search: sites, cities, regions and machines, one list, arrow keys and Enter */
  let gOpts = [], gIdx = -1;
  function gSearch(q) {
    q = q.trim().toLowerCase();
    const sites = siteAgg(), out = [];
    if (!q) sites.forEach(x => out.push({ k: 'site', id: x.id, t: x.short, s: `${x.n} ${x.n === 1 ? 'machine' : 'machines'}`, st: x.worst }));
    else {
      REGIONS.filter(r => r.toLowerCase().includes(q) && sites.some(x => x.region === r)).forEach(r => out.push({ k: 'region', id: r, t: r, s: 'Region', st: '' }));
      sites.filter(x => (x.short + ' ' + x.name + ' ' + (HC.SITE[x.id].address || '')).toLowerCase().includes(q)).forEach(x => out.push({ k: 'site', id: x.id, t: x.short, s: HC.SITE[x.id].name, st: x.worst }));
      sites.flatMap(x => x.ms).filter(m => EX.search(m).includes(q)).slice(0, 6).forEach(m => out.push({ k: 'machine', id: m.id, t: machineName(m.id), s: `${typeName(m)}, ${site(m).short}`, st: m.st }));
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
  $('gc').addEventListener('change', e => { custF = e.target.value; siteF = ''; gSel = ''; render(); });
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-gh],[data-gs],[data-gx]'); if (!t) return;
    if (t.dataset.gh) { gHea = gHea === t.dataset.gh ? '' : t.dataset.gh; homeView(); }
    else if (t.dataset.gs) { gSel = t.dataset.gs; gHi = ''; G.select(gSel); siteCard(); homeHud(); }
    else { gSel = ''; gHi = ''; G.select(null); siteCard(); homeHud(); }
  });

  /* ================= COSTS: price trends, and what waiting costs ================= */
  let cr = 90, pk = 'oil';
  const DAY = 864e5;
  /* Expected cost of a repair started w weeks from now: the repair at that week's prices, plus the chance the problem
     turns into a breakdown first times the breakdown's cost. The chance grows as the service window runs out:
     p(w) = 1 - exp(-(days / T)^2), T = days to the end of the window. */
  function waitCurve(m, R0, fcs) {
    const v = m.svc, T = !v ? 30 : v.kind === 'now' ? 3 : v.kind === 'days' ? Math.max(3, v.hi) : Math.max(3, v.hi / hpd(m));
    const C = HC.COST[m.f], pts = [];
    for (let w = 0; w <= 12; w++) {
      const R = Object.assign({}, R0); for (const it of HC.PRICE_ITEMS) if (w) R[it.k] = R0[it.k] ? fcs[it.k][7 * w - 1].v : 0;
      const p = 1 - Math.exp(-Math.pow(7 * w / T, 2));
      pts.push({ w, cost: (1 - p) * C.e(R) + p * C.b(R), p });
    }
    return pts;
  }
  function costsView() {
    const R0 = S.rates, fcs = {}, ser = {};
    plus.pricesHead();
    for (const it of HC.PRICE_ITEMS) { ser[it.k] = HC.priceSeries(it.k, R0[it.k] || 1, 180, 84); fcs[it.k] = ser[it.k].fc; }
    document.querySelectorAll('#cs-r [data-cr]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.cr === cr)));
    const ix = sparesIndex(cr, 30), chg = ix.hist.at(-1) / ix.hist[0] * 100 - 100;
    $('ex-costs').hidden = !EX.visible().length;
    $('cs-s').textContent = `Spares index ${pctTxt(chg)} over ${cr === 180 ? '6 months' : cr + ' days'}. Today’s prices are your rates in Settings.`;
    $('pcards').innerHTML = HC.PRICE_ITEMS.map(it => {
      const s = ser[it.k], h = s.hist.slice(-cr).map(p => p.v), now = h.at(-1), d = now / h[0] * 100 - 100, f = s.fc[29].v / now * 100 - 100;
      return `<button type="button" class="pc${it.k === pk ? ' on' : ''}" data-pk="${it.k}" aria-pressed="${it.k === pk}"><span class="pn">${esc(it.name)}</span><b>${inr(now)}</b><span class="pd"><em>${pctTxt(d)}</em><em class="fc">${pctTxt(f)} next 30 d</em></span>${spark(h, s.fc.slice(0, 30).map(p => p.v), 200, 40)}</button>`;
    }).join('');
    bigChart(ser[pk], HC.PRICE_ITEMS.find(x => x.k === pk));
    $('cs-out').textContent = plus.outlook(ser[pk], HC.PRICE_ITEMS.find(x => x.k === pk));
    const open = machines().filter(m => (m.st === 'act' || m.st === 'plan') && m.f && HC.COST[m.f]);
    const rows = open.map(m => { const pts = waitCurve(m, R0, fcs); return { m, pts, extra: pts[4].cost - pts[0].cost }; }).sort((a, b) => b.extra - a.extra);
    plus.fixOrWait(rows);
    $('waits').innerHTML = rows.map(({ m, pts }) => waitCard(m, pts, true)).join('') || '<p class="empty">No open problems: nothing is waiting on a repair.</p>';
  }
  function machineCost(m) {
    const part = Rig.focus(m);
    const fault = m.bundle ? part?.key : m.f;
    if (!isFault(m) || !HC.COST[fault] || m.sensor || part?.c?.evidence?.service?.scheduled_due) {
      $('machine-cost').textContent = m.st === 'nd' || m.sensor || (m.bundle && !m.bundle.currentForecast) ? 'Check the readings before comparing repair costs.' :
        isFault(m) ? 'No repair estimate is available for this inspection.' : 'No repair is currently recommended.';
      return;
    }
    const rates = rateFor(m.id), fcs = {};
    for (const it of HC.PRICE_ITEMS) fcs[it.k] = HC.priceSeries(it.k, rates[it.k] || 1, 180, 84).fc;
    const machine = {...m, f:fault};
    const pts = waitCurve(machine, rates, fcs);
    $('machine-cost').innerHTML = plus.verdict(machine, pts) + waitCard(machine, pts, false);
  }
  function waitCard(m, pts, linked) {
    const wait4 = roundEstimate(pts[4].cost), extra = wait4 - Math.round(pts[0].cost);
    const mx = Math.max(...pts.map(p => p.cost)), mn = Math.min(...pts.map(p => p.cost)), W = 240, H = 64;
    const X = w => 4 + w / 12 * (W - 8), Y = v => H - 6 - (v - mn) / ((mx - mn) || 1) * (H - 14);
    const line = pts.map(p => `${X(p.w).toFixed(1)},${Y(p.cost).toFixed(1)}`).join(' ');
    const tag = linked ? 'a' : 'div';
    return `<${tag} class="wc ${m.st}"${linked ? ` href="#m-${esc(m.key)}"` : ''}><span class="wh">${IC[m.st]}<b>${esc(machineName(m.id))}</b><span>${esc(HC.F[m.f].short)}</span></span>
      <span class="wn"><span><em>Repair now</em><b>${inr(pts[0].cost)}</b></span><span><em>Wait 4 weeks (estimate)</em><b>${inr(wait4)}</b><i>${extra >= 0 ? '+' : '−'}${inr(Math.abs(extra))}</i></span></span>
      <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" preserveAspectRatio="none" role="img" aria-label="Expected cost rises from ${inr(pts[0].cost)} now to ${inr(roundEstimate(pts[12].cost))} if it waits 12 weeks"><line x1="${X(0)}" x2="${X(12)}" y1="${Y(pts[0].cost)}" y2="${Y(pts[0].cost)}" stroke="var(--line)" stroke-dasharray="3 3"/><polyline points="${line}" fill="none" stroke="var(--lk)" stroke-width="1.8" vector-effect="non-scaling-stroke"/><circle cx="${X(0)}" cy="${Y(pts[0].cost)}" r="3.5" fill="var(--ok)"/><circle cx="${X(4)}" cy="${Y(pts[4].cost)}" r="3.5" fill="var(--${m.st})"/></svg>
      <span class="wx"><span>now</span><span>4 wk</span><span>12 wk</span></span></${tag}>`;
  }
  function bigChart(s, it) {
    const h = s.hist.slice(-cr), f = s.fc.slice(0, Math.min(60, Math.round(cr / 2))), all = h.map(p => p.v).concat(f.map(p => p.hi), f.map(p => p.lo));
    const W = Math.max(320, Math.round(($('pbig').clientWidth || 760) - 36)), H = 250, L = 70, Rr = 16, T = 16, B = 28, lo = Math.min(...all) * 0.995, hi = Math.max(...all) * 1.005;
    const d0 = h[0].d, d1 = f.at(-1).d, X = d => L + (d - d0) / (d1 - d0) * (W - L - Rr), Y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
    const step = Math.pow(10, Math.floor(Math.log10((hi - lo) / 3))), ticks = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(v);
    const yt = ticks.length > 6 ? ticks.filter((_, i) => i % 2 === 0) : ticks;
    const dt = d => { const x = new Date(API.now() + d * DAY); return `${x.getDate()} ${MO[x.getMonth()]}`; };
    const xt = [h[0].d, Math.round(h[0].d / 2), 0, f.at(-1).d];
    const band = f.map(p => `${X(p.d).toFixed(1)},${Y(p.hi).toFixed(1)}`).join(' ') + ' ' + f.slice().reverse().map(p => `${X(p.d).toFixed(1)},${Y(p.lo).toFixed(1)}`).join(' ') + ` ${X(0).toFixed(1)},${Y(h.at(-1).v).toFixed(1)}`;
    $('pbig').innerHTML = `<div class="pbh"><h3>${esc(it.name)}</h3><span class="mut sm">${esc(it.why)}. Dashed: forecast, shaded: 9 in 10 outcomes.</span></div>
      <div class="pbc"><svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(it.name)} price over ${cr} days and the forecast" id="pbs">
      ${yt.map(v => `<line x1="${L}" x2="${W - Rr}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="var(--line)"/><text x="${L - 8}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end" class="ax">${inr(v)}</text>`).join('')}
      ${xt.map(d => `<text x="${X(d).toFixed(1)}" y="${H - 8}" text-anchor="middle" class="ax">${d === 0 ? 'Today' : dt(d)}</text>`).join('')}
      <line x1="${X(0).toFixed(1)}" x2="${X(0).toFixed(1)}" y1="${T}" y2="${H - B}" stroke="var(--mut)" stroke-dasharray="2 3"/>
      <polygon points="${band}" fill="var(--lk)" opacity=".13"/>
      <polyline points="${h.map(p => `${X(p.d).toFixed(1)},${Y(p.v).toFixed(1)}`).join(' ')}" fill="none" stroke="var(--lk)" stroke-width="2"/>
      <polyline points="${X(0).toFixed(1)},${Y(h.at(-1).v).toFixed(1)} ${f.map(p => `${X(p.d).toFixed(1)},${Y(p.v).toFixed(1)}`).join(' ')}" fill="none" stroke="var(--lk)" stroke-width="2" stroke-dasharray="5 4"/>
      <g id="pbx" hidden><line id="pbl" y1="${T}" y2="${H - B}" stroke="var(--ink)" stroke-width="1"/><circle id="pbd" r="4" fill="var(--lk)" stroke="var(--bg)" stroke-width="2"/></g>
      <rect x="${L}" y="${T}" width="${W - L - Rr}" height="${H - T - B}" fill="transparent" id="pbr"/></svg><div class="ptip" id="ptip" hidden></div></div>`;
    const svg = $('pbs'), pts = h.concat(f), tip = $('ptip');
    $('pbr').addEventListener('pointermove', e => {
      const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W, d = Math.round(d0 + (x - L) / (W - L - Rr) * (d1 - d0));
      const p = pts.find(q => q.d === d) || pts.reduce((a, b) => Math.abs(b.d - d) < Math.abs(a.d - d) ? b : a);
      $('pbx').hidden = false; $('pbl').setAttribute('x1', X(p.d)); $('pbl').setAttribute('x2', X(p.d)); $('pbd').setAttribute('cx', X(p.d)); $('pbd').setAttribute('cy', Y(p.v));
      tip.hidden = false; tip.innerHTML = `<b>${inr(p.v)}</b><span>${p.d === 0 ? 'Today' : dt(p.d)}${p.d > 0 ? ', forecast' : ''}</span>${p.lo ? `<span>${inr(p.lo)} to ${inr(p.hi)}</span>` : ''}`;
      const px = X(p.d) / W * r.width; tip.style.left = Math.min(r.width - 150, Math.max(0, px + 12)) + 'px'; tip.style.top = (Y(p.v) / H * r.height - 10) + 'px';
    });
    $('pbr').addEventListener('pointerleave', () => { $('pbx').hidden = true; tip.hidden = true; });
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-cr],[data-pk]'); if (!b) return;
    if (b.dataset.cr) cr = +b.dataset.cr; else pk = b.dataset.pk;
    costsView();
  });

  /* ================= ROUTING: the part after # in the address picks the page ================= */
  /* Pages each kind of user may open. Tabs carry data-r: c = customer, a = admin, m = mechanic. */
  function customersView() {
    if (U()?.role !== 'admin') return;
    const fleet = allMachines(), query = $('customer-search').value.trim().toLowerCase();
    const groups = HC.CUSTOMERS.filter(c => c.code !== 'HCL').map(c => ({ ...c, ms: fleet.filter(m => custOf(m).code === c.code) })).filter(c => c.ms.length);
    const ms = groups.flatMap(c => c.ms), lab = S.live[labId];
    $('customer-summary').textContent = `${groups.length} ${groups.length===1?'customer':'customers'} · ${ms.length} machines · ${ms.filter(m => m.st === 'act').length} act now · ${ms.filter(m => m.st === 'plan').length} plan service · Excavator 1 ${lab && lab.st !== 'nd' ? 'reporting' : 'offline'}`;
    const priority = g => Math.min(...g.ms.map(m => m.sensor && m.st === 'ok' ? RANK.nd : RANK[m.st]));
    const cards = groups.sort((a,b) => priority(a) - priority(b)).filter(c => [c.code, c.name, ...c.ms.map(m => EX.search(m))].join(' ').toLowerCase().includes(query)).map(({code,name,ms}) => {
      const counts = cardCounts(ms);
      const sites = [...new Set(ms.map(m => m.s))], first = ms.filter(m => isFault(m) || m.sensor).sort(byRank).slice(0,3);
      const avg = Array.from({length:30}, (_,i) => ms.filter(m => m.st !== 'nd' && !m.sensor).map(m => m.hi?.[i]).filter(Number.isFinite)).filter(v => v.length).map(v => v.reduce((a,b) => a+b,0)/v.length);
      const fresh = alerts().filter(a => a.s === 'new' && custOf(a.m).code === code).length;
      const open = (route,label,siteId='') => `<a class="btn${route==='home'?' pri':''}" href="#${route}" data-fleet="${code}" data-csite="${siteId}">${label}</a>`;
      return `<article class="owner-card" style="--stripe:var(--${first[0]?.sensor && !isFault(first[0]) ? 'plan' : first[0]?.st || (counts.nd?'nd':'ok')})">
        <div class="owner-head"><b class="tag">${code}</b><div><h2>${esc(name)}</h2><span class="mut sm">${ms.length} machines on ${sites.length} ${sites.length===1?'site':'sites'}</span></div></div>
        <div class="hfleet"><div class="donut">${donut(counts,108,'')}</div><div class="owner-legend">${Object.keys(counts).map(st => `<span style="color:var(--${st === 'sc' ? 'plan' : st}t)">${IC[st]} <b>${counts[st]}</b> <span>${SN[st]}</span></span>`).join('')}</div></div>
        <section class="hact"><h3>Act first</h3>${first.map(m => {
          const st = m.sensor && !isFault(m) ? 'sc' : m.st;
          const when = m.bundle ? (m.st === 'plan' && !m.sensor ? 'Plan inspection' : nodeTiming(m)) : m.sensor ? 'Check sensor' : win(m).split(' – ').pop() || SN[st];
          return `<a class="${st}" href="#m-${esc(m.key)}">${IC[st]}<b>${esc(machineName(m.id))}</b><span>${m.demo ? esc(m.demo.name) + ' · ' : ''}${esc(machineIssue(m, Rig.cardSignal(m)))} · ${esc(site(m).short)}</span><time>${esc(when)}</time></a>`;
        }).join('')||(counts.nd ? open('today','Check missing readings') : 'No urgent work')}</section>
        ${avg.length>1 ? `<div class="mut sm">Average health, 30 days<div class="owner-spark">${spark(avg,[],300,38)}<b>${Math.round(avg.at(-1))}</b></div></div>` : ''}
        <div class="acts">${sites.map(id => { const m=ms.filter(x=>x.s===id).sort(byRank)[0];return open('today',`<i class="${m.st}"></i>${esc(site(m).short)}`,id); }).join('')}</div>
        <div class="acts">${open('home','Open fleet')}${open('today','Today')}${open('alerts','Alerts'+(fresh?` <span class="ct">${fresh}</span>`:''))}</div></article>`;
    });
    if (('hicore operations '+machineName(labId)).toLowerCase().includes(query)) cards.push(`<article class="owner-card" style="--stripe:var(--lk)"><div class="owner-head"><b class="tag">HCL</b><div><h2>HICORE Operations</h2><span class="mut sm">${machineName(labId)} · Chennai</span></div></div><div class="acts"><a class="btn pri" href="#lab">Open Excavator 1</a></div></article>`);
    const grid = $('customer-grid');
    if (!grid.contains(document.activeElement)) grid.innerHTML = cards.join('') || '<p class="empty">No customers match this search.</p>';
  }
  const labId = 'hicore-node-1';
  let labDemo = 0;
  function labView() {
    if (U()?.role !== 'admin') return;
    const m = S.live[labId], live = m && m.st !== 'nd', demo = !!labDemo && !live, t = (Date.now()-labDemo)/1000;
    const values = demo ? {flow_lpm:125-t*.12,oil_temp_c:56+t/12,filter_dp_bar:.6+.01*t,pump_dp_bar:180,
      oil_level_pct:85,vibration_rms_mms:1.5+.02*t,oil_cleanliness_iso4um:16+t/30} : live ? m.readings : {};
    const state = live ? m.st : 'nd';
    $('lab-state').innerHTML = `${IC[state]} ${demo?'Local sequence':SN[state]}`;
    $('lab-head').textContent = demo?'Local readings':live?Rig.source(m):m?.linkOff||S.api.state==='disabled'?'Cloud disconnected':'Waiting for readings';
    $('lab-note').textContent = demo?'These readings stay on this device.':live?'A dash marks a missing or invalid reading.':'Check power and the machine connection.';
    $('lab-play').hidden = !!live;
    $('lab-play').textContent = demo?'Stop playback':'Play a local sequence';
    $('lab-health').textContent = live ? Rig.focus(m)?.time?.short || '—' : '—';
    HC.renderReadings($('lab-readings'), HC.rigChannels, values);
    $('lab-model').textContent = demo ? 'Local readings only.' : live ? Rig.outlook(m) || 'Live status only. Service forecast not ready yet.' : 'Waiting for readings.';
  }
  $('customer-search').addEventListener('input',customersView);
  $('lab-play').addEventListener('click',()=>{ labDemo=labDemo?0:Date.now(); labView(); });
  setInterval(()=>{ if(labDemo){ if(Date.now()-labDemo>=60000 || !$('lab-play').offsetWidth) labDemo=0; labView(); } },1000);
  document.addEventListener('click',e=>{
    const a=e.target.closest('a[data-fleet]');
    if (!a || U()?.role!=='admin') return;
    custF=a.dataset.fleet; siteF=a.dataset.csite; filt=''; gSel=''; gReg=''; gHea='';
  });

  const VIEWS = {
    customer: ['home', 'today', 'sites', 'alerts', 'service', 'costs', 'history', 'savings', 'units', 'data'],
    admin: ['customers', 'lab', 'rig3d', 'home', 'today', 'sites', 'alerts', 'service', 'mechs', 'costs', 'history', 'savings', 'units', 'data'],
    driver: ['shift', 'data'],
    site: ['site', 'data'],
    mechanic: ['jobs', 'cal', 'data']
  };
  const RL = { customer: 'c', admin: 'a', mechanic: 'm', driver: 'd', site: 's' };
  const landing = { customer: 'today', admin: 'customers', driver: 'shift', mechanic: 'jobs', site: 'site' };
  /* Fit the tabs to the header. On tablets and PCs, tabs that don't fit go into the More menu, last ones first,
     but the page you are on always stays visible. On phones the tabs scroll sideways instead. */
  const wideNav = matchMedia('(min-width: 760px)');
  let navSig = '';
  function fitNav() {
    const nav = $('nav'), more = $('more'), links = [...nav.querySelectorAll('a')].filter(a => !a.hidden);
    links.forEach(a => a.classList.remove('ov')); more.classList.remove('on');
    const over = [];
    if (wideNav.matches && !document.body.classList.contains('out') && nav.scrollWidth > nav.clientWidth + 1) {
      more.classList.add('on');
      for (let i = links.length - 1; i >= 0 && nav.scrollWidth > nav.clientWidth + 1; i--) {
        if (links[i].hasAttribute('aria-current')) continue;
        links[i].classList.add('ov'); over.unshift(links[i]);
      }
    }
    const html = over.map(a => {
      const ct = a.querySelector('.ct'), ic = a.querySelector('.ti');
      return `<a class="mi" href="${a.getAttribute('href')}">${ic ? ic.outerHTML.replace('class="ti"', 'class="mic"') : ''}${esc(a.querySelector('span').textContent)}${ct && !ct.hidden ? `<span class="ct">${esc(ct.textContent)}</span>` : ''}</a>`;
    }).join('');
    if (html !== navSig) { $('more-p').innerHTML = html; navSig = html; }
  }
  wideNav.addEventListener('change', fitNav);
  let lastKey = '', enterT = 0;
  let testRig, loadingRig;
  function rig3DView() {
    if (testRig) return testRig.update(S.live);
    if (loadingRig) return;
    loadingRig = import('./test-rig.js').then(({ mount }) => {
      if (U()?.role !== 'admin' || !document.querySelector('[data-v="rig3d"].on')) return;
      testRig = mount($('tr-root'));
      testRig.update(S.live);
    }).catch(() => {
      $('tr-root').textContent = 'Could not open the test rig. Refresh to retry.';
    }).finally(() => { loadingRig = null; });
  }
  function route() {
    const u = U();
    document.body.classList.toggle('out', !u);
    if (testRig && (u?.role !== 'admin' || location.hash !== '#rig3d')) {
      testRig.dispose(); testRig = null;
    }
    if (!u) {
      document.querySelectorAll('.view').forEach(sct => sct.classList.toggle('on', sct.dataset.v === 'login'));
      loginView(); lastKey = 'login'; document.title = 'Sign in · HICORE'; return;
    }
    const home = landing[u.role], ok = VIEWS[u.role];
    document.querySelector('.logo').href = '#' + home;
    if (u.role === 'admin' && (!location.hash || location.hash === '#customers')) { custF = siteF = ''; }
    const h = location.hash.slice(1) || home, mm0 = h.startsWith('m-') ? byKey(h.slice(2)) : null, mm = u.role !== 'driver' && u.role !== 'site' && mm0 && sees(mm0) ? mm0 : null;
    const v = mm ? 'machine' : ok.includes(h) ? h : home;
    document.querySelectorAll('.view').forEach(sct => sct.classList.toggle('on', sct.dataset.v === v));
    document.querySelectorAll('.tabs a').forEach(a => {
      a.hidden = !(a.dataset.r || '').includes(RL[u.role]);
      if (a.getAttribute('href') === '#' + (mm ? home : v)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    const pending = mm && nextMachineTab?.hash === location.hash ? nextMachineTab.tab : null;
    nextMachineTab = null;
    if (mm && h !== lastKey) {
      selectMachineTab(pending || $(readingsTarget === location.hash ? 'tab-readings' : 'tab-early'), false);
      readingsTarget = '';
      $('mtech').open = false;
    }
    if (mm) { cur = mm; if (mm.src === 'live' && !mm.linkOff) refreshOne(mm.id).then(() => { if (cur?.id === mm.id) render(); }); }
    render();
    const key = mm ? h : v;
    if (key !== lastKey) {
      const sec = document.querySelector('.view.on');
      if (sec) { sec.classList.remove('enter'); void sec.offsetWidth; sec.classList.add('enter'); clearTimeout(enterT); enterT = setTimeout(() => sec.classList.remove('enter'), 1400); }
    }
    if (lastKey && key !== lastKey) window.scrollTo(0, 0); lastKey = key;
    if (pending) jumpToTab(pending);
    document.title = (mm ? machineName(mm.id) + ' · ' : '') + 'HICORE fleet dashboard';
  }
  const dismissed = new Set();
  let showing = [];
  $('early-hide').onclick = () => {
    for (const id of showing) dismissed.add(id);
    $('early-risk').hidden = true;
  };
  function earlyWarning(fresh,u) {
    const box=$('early-risk'), text=$('early-text');
    const risks = u?.role==='customer' ? fresh.map(a=>{
      const d=diagnosis(S.live[a.m]);
      return d?.notify && ['plan','act'].includes(a.st) && !dismissed.has(a.id) ? {a,d}:null;
    }).filter(Boolean).sort((x,y)=>Number(y.a.st==='act')-Number(x.a.st==='act')) : [];
    showing=risks.map(x=>x.a.id);
    box.hidden=!risks.length;
    if(!risks.length)return;
    const first=risks[0];
    box.classList.toggle('urgent',first.a.st==='act');
    const label=machineName(first.a.m)+' · '+first.d.title+' · '+(first.a.st==='act'?'Inspect now':'Plan an inspection')+(risks.length>1?' · +'+(risks.length-1)+' more':'');
    if(text.textContent!==label)text.textContent=label;
  }
  function render() {
    const oldRates = S.rates;
    maintenance.select();
    if (S.rates !== oldRates) ratesForm();
    const u = U(), cu = u && HC.CUST[u.customer];
    $('who-n').textContent = u ? displayName(u) : '';
    $('who').textContent = u ? (u.role === 'customer' ? `${cu.name} · ${u.title || 'Fleet owner'}` : u.role === 'driver' ? 'Driver · ' + machineName(u.machine) : u.role === 'site' ? 'Site manager · ' + HC.SITE[u.site].short : u.role === 'mechanic' ? 'Maintenance engineer' : 'HICORE admin') : '';
    $('av').textContent = u ? displayName(u).split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase() : '';
    $('acn').textContent = u ? displayName(u).split(/\s+/)[0] : '';
    $('so-btn').hidden = !u;
    $('pt-lnk').hidden = !u || !['customer', 'admin'].includes(u.role);
    $('fl-lnk').hidden = !u || u.role !== 'admin';   /* the cloud data flow site is a HICORE staff tool, not for customers or mechanics */
    const fresh = alerts().filter(a => a.s === 'new'), n = fresh.length, badge = $('nav-al');
    earlyWarning(fresh,u);
    badge.textContent = n; badge.hidden = !n;
    badge.title = `${n} new ${n === 1 ? 'alert' : 'alerts'}`;
    badge.setAttribute('aria-label', badge.title);
    const c = $('conn'), a = S.api, visibleCloud = Object.values(S.live).filter(sees);
    c.className = 'conn ' + (a.state === 'ok' || a.state === 'partial' ? 'on' : a.state === 'connecting' ? '' : 'off');
    if (a.state === 'disabled') { c.className = 'conn'; c.textContent = DM.on ? (DM.playing ? 'Walkthrough playing' : 'Walkthrough paused') : S.showSample ? 'Fleet records' : 'Not connected'; }
    else c.textContent = a.state === 'ok' || a.state === 'partial' ? (n => n || !S.showSample ? `Live: ${n} of ${visibleCloud.length} reporting` : 'Cloud linked')(visibleCloud.filter(m => m.st !== 'nd').length) : a.state === 'connecting' ? 'Connecting…' : a.state === 'paused' ? 'Cloud disconnected' : S.showSample ? 'Fleet records' : 'Not connected';
    if (u?.role === 'site' || u?.role === 'driver' && sampleIds.has(u.machine)) {
      c.className = 'conn'; c.textContent = 'Fleet records';
    }
    if (visibleCloud.length === 0 && EX.rows.some(sees)) { c.className='conn'; c.textContent='Excavator fleet'; }
    $('av-d').className = c.className.replace('conn', '').trim();
    fitNav();
    const v = (document.querySelector('.view.on') || {}).dataset;
    const name = v && v.v;
    if (!U()) return;
    if (name !== 'machine') cur = null;
    if (name === 'customers') customersView();
    else if (name === 'lab') labView();
    else if (name === 'rig3d' && u.role === 'admin') rig3DView();
    else if (name === 'home') homeView();
    else if (name === 'costs') costsView();
    else if (name === 'today') today();
    else if (name === 'sites') sitesView();
    else if (name === 'machine') { const fresh = cur && byKey(cur.key); if (fresh) machineView(fresh); }
    else if (name === 'alerts') alertsView();
    else if (name === 'service') serviceView();
    else if (name === 'shift') shiftView();
    else if (name === 'site') plus.siteView();
    else if (name === 'jobs') jobsView();
    else if (name === 'cal') calView();
    else if (name === 'mechs') mechsView();
    else if (name === 'history') historyView();
    else if (name === 'savings') savingsView();
    else if (name === 'units') unitsView();
    else if (name === 'data') dataView();
  }

  // Only use the existing role-filtered roster for display and archive choices.
  EX.visible = () => machines().filter(m=>m.demo);
  function refreshExcavators(force=false) {
    if (!S.showExcavators || !U() || ['driver','site'].includes(U().role) || document.hidden) return;
    return EX.refresh(S.jobs, () => {
      EX.rows.forEach(trackAlert);
      if (location.hash.startsWith('#m-') && !cur && EX.visible().some(m=>location.hash==='#m-'+m.key)) route();
      else render();
      EX.syncArchive?.();
    }, force);
  }
  setInterval(() => refreshExcavators(), 5000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshExcavators(); });
  $('o-excavators').onchange = e => {
    S.showExcavators = e.target.checked;
    EX.reset(); gSel=gHi=pendingSite=siteF=''; save(); render(); refreshExcavators();
  };

  /* ================= TALKING TO THE CLOUD ================= */
  /* config.js liveMachines lists the cloud machines this dashboard may show, by machine ID. Later the
     HICORE cloud's machine register will supply this list instead. */
  let busy = false, lastFleet = -Infinity, pushDue = 0;
  const metaOf = id => {
    const sm = sampleIds.has(id) && sample.find(m => m.id === id);   /* a sample-fleet ID keeps its site and model */
    return Object.assign({ id }, sm ? { site: sm.s, type: sm.type, unit: sm.unit } : {}, (C.liveMachines || {})[id]);
  };
  const cloudKnows = id => Object.prototype.hasOwnProperty.call(C.liveMachines || {}, id);
  async function refreshOne(id) {
    const res = await API.get('status', id);
    if (res.ok ? res.data?.machine_id === id : !S.live[id]?.bundle)
      S.live[id] = trackAlert(API.toMachine(metaOf(id), res));
    return res;
  }
  async function refreshFleet() {
    /* Cloud link switched off: show the configured machines as "Not connected" and never call the cloud. */
    if (!C.liveData) {
      S.api.state = 'disabled';
      S.api.roster = Object.keys(C.liveMachines || {});
      S.live = {};
      for (const id of S.api.roster) S.live[id] = API.placeholder(metaOf(id));
      lastFleet = performance.now(); render(); return;
    }
    if (busy) return; busy = true; lastFleet = performance.now(); pushDue = 0;
    try {
      /* One call for the whole fleet: the cloud allows about 5 calls a second, so 22 separate calls would be refused. */
      const fleet = await API.get('fleet');
      if (!fleet.ok || !Array.isArray(fleet.data)) { S.api.state = fleet.disconnected ? 'paused' : fleet.status === 503 ? 'off' : 'down';
        S.live = Object.fromEntries(Object.keys(C.liveMachines || {}).filter(id=>id.startsWith('hicore-node-')).map(id => [id, API.toMachine(metaOf(id),fleet)])); return; }
      const rows = fleet.data.filter(d => d && typeof d.machine_id === 'string' && cloudKnows(d.machine_id));
      S.api.roster = rows.map(d => d.machine_id);
      S.live = {};
      for (const d of rows) S.live[d.machine_id] = trackAlert(API.toMachine(metaOf(d.machine_id), { ok: true, status: 200, data: d }));
      S.api.state = 'ok'; S.api.lastOk = nowD();
    } finally {
      busy = false; render();
      /* A link straight to a cloud machine opens once that machine has loaded. */
      if (location.hash.startsWith('#m-') && !document.querySelector('.view.on[data-v=machine]') && byKey(location.hash.slice(3))) route();
    }
  }
  // The initial detail fetch loads history. A single fleet request then
  // feeds both the active card and owner warnings for the other machines.
  function refreshIfDue() {
    if (document.hidden || busy || !C.liveData) return;
    const delay=cur?.bundle ? (C.machineRefreshSec||5) : S.poll;
    const now = performance.now();
    if ((pushDue && now >= pushDue) || now-lastFleet >= delay*1000) refreshFleet();
  }
  Rig.init(push => {
    if (!push) return render();
    if (!pushDue) pushDue = Math.max(performance.now() + 350, lastFleet + 2000);
  }, () => selectMachineTab($('tab-readings'), false));
  $('rig-asset').addEventListener('change', e => {
    nextMachineTab = {hash: '#m-' + e.target.value, tab: $('tab-readings')};
  });
  setInterval(refreshIfDue,250);
  document.addEventListener('visibilitychange',refreshIfDue);

  /* Light / dark theme. With no saved choice the page follows the device setting; the button saves a choice. */
  const root = document.documentElement, darkMq = matchMedia('(prefers-color-scheme: dark)');
  const effTheme = () => root.dataset.theme || (darkMq.matches ? 'dark' : 'light');
  /* The choice lives on the Settings page: Light, Dark, or Match device (no saved choice). */
  function showTheme() {
    root.dataset.eff = effTheme();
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

  const hd = document.querySelector('.hd');
  addEventListener('scroll', () => hd.classList.toggle('sh', scrollY > 4), { passive: true });

  /* ================= BUTTONS ================= */
  document.addEventListener('click', e => {
    if (e.target.closest('[data-high]')) { af = e.target.closest('[data-high]').dataset.high || 'high'; if(location.hash === '#alerts') alertsView(); return; }
    if (e.target.closest('[data-blocked]')) {
      blockedOnly = true; filt = ''; siteF = ''; query = ''; $('q').value = ''; return;
    }
    const service = e.target.closest('a[data-jdgo],a[data-svc]');
    if (service) {
      if (service.dataset.jdgo) jdOpen = service.dataset.jdgo;
      jumpToTab($('tab-service'), service.hash);
    }
    const lu = e.target.closest('[data-lu]'); if (lu) { $('le').value = lu.dataset.lu; $('lp').value = HC.auth.DEMO_PASSWORD; $('lerr').hidden = true; $('lf').querySelector('button[type=submit]').focus(); return; }
    const t = e.target.closest('button,[data-go]'); if (!t) return;
    if (t.hasAttribute('data-check-unit')) {
      jumpToTab($('tab-site'));
      return;
    }
    if (t.dataset.brief) {
      const j=S.jobs.find(job=>job.id===t.dataset.brief);
      const m=j && byId(j.m);
      if (!m || !sees(m) || !j.diagnosis) return;
      const lines=['HICORE   /   '+j.id+'   /   '+machineName(m.id),site(m).name,
        j.who+' · '+fd(pd(j.due)),j.task,'','Observations at booking',j.diagnosis,
        '',j.note?'Customer note\n'+j.note+'\n':'','Confirm suspected faults through inspection. Forecasts have not been validated on field failures.'];
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob(['\ufeff',lines.join('\r\n')],{type:'text/plain;charset=utf-8'}));
      link.download='HICORE-'+j.id+'-brief.txt';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      return;
    }
    if (t.dataset.cv && cur) {
      const [k, v] = t.dataset.cv.split(':');
      cv[cur.id+':'+k] = v;
      const m = byKey(cur.key) || cur;
      if (m.bundle) Rig.render(m, chip, rateFor(m.id), cloudComponent);
      else Hydraulics.updateCards($('mcomp'), compData(m).map(x => compCard(m, x, compWhy(m))).join(''));
      const cards = $(m.bundle ? 'rig-cards' : 'mcomp');
      cards.querySelector('[data-cv="'+t.dataset.cv+'"]')?.focus({preventScroll:true});
      return;
    }
    if (t.dataset.go && !e.target.closest('a,details.hydraulic-readings')) { location.hash = t.dataset.go; return; }
    if (t.dataset.call) { showContact(t.dataset.call); return; }
    if (t.id === 'blocked') {
      blockedOnly = !blockedOnly; filt = ''; today();
      if (blockedOnly) { $('attention').focus({ preventScroll: true }); $('attention').scrollIntoView({ block: 'start' }); }
      return;
    }
    if (t.id === 'healthy-more') {
      healthyExpanded = !healthyExpanded;
      today();
      if (healthyExpanded) $('tc').children[healthyLimit]?.querySelector('a')?.focus();
      else $('attention').focus();
      return;
    }
    if (t.id === 'reset-cards') { filt = ''; today(); $('attention').focus(); return; }
    if (t.dataset.f) { blockedOnly = false; filt = filt === t.dataset.f ? '' : t.dataset.f; today(); if (U().role === 'customer') { $('attention').focus({preventScroll:true}); if (matchMedia('(max-width:800px)').matches) $('attention').scrollIntoView({block:'start'}); } else if (filt) { $('fall').open = true; $('fall').scrollIntoView({ behavior: 'smooth', block: 'start' }); } return; }
    if (t.id === 'fc') { filt = ''; today(); return; }
    if (t.dataset.af) { af = t.dataset.af; alertsView(); return; }
    if (t.dataset.ack) { const a = alerts().find(x => x.id === t.dataset.ack); if (!a) return; S.alertState[a.id] = Object.assign({}, S.alertState[a.id], { s: 'seen' }); save(); render(); toast(`${machineName(a.m)} alert marked as seen`); return; }
    /* Service: open the booking panel on the machine's page, pick a mechanic's day, cancel, confirm, job done. */
    if (t.dataset.bk) {
      bk = { key: t.dataset.bk, mech: '', date: '' }; jdOpen = '';
      const hash = '#m-' + bk.key;
      if (location.hash === hash) render();
      jumpToTab($('tab-service'), hash);
      location.hash = hash;
      return;
    }
    if (t.dataset.pick) { const [mech, date] = t.dataset.pick.split('|'); bk.mech = mech; bk.date = date; render(); setTimeout(() => { const n = $('bk-note'); if (n) n.focus({ preventScroll: true }); n && n.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 60); return; }
    if (t.dataset.bkx) { bk = { key: '', mech: '', date: '' }; render(); return; }
    if (t.dataset.jd) { jdOpen = t.dataset.jd; bk = { key: '', mech: '', date: '' }; render(); jumpToTab($('tab-service')); return; }
    if (t.dataset.jdx) { jdOpen = ''; render(); return; }
    if (t.dataset.cf) { const j = S.jobs.find(x => x.id === t.dataset.cf); if (!j) return; j.conf = true; save(); render(); toast(`${j.id} confirmed for ${fd(pd(j.due))}`); return; }
    if (t.dataset.cx) {
      const j = S.jobs.find(x => x.id === t.dataset.cx); if (!j) return;
      j.s = 'cx';
      alerts().forEach(a => { if (a.job === j.id && a.s !== 'closed') S.alertState[a.id] = Object.assign({}, S.alertState[a.id], { s: 'seen', job: null }); });
      save(); render(); toast(`${j.id} cancelled. ${j.who.split(' ')[0]}’s day is free again`); return;
    }
    if (t.id === 'rs') { S.alertState = {}; save(); render(); maintenance.sync(); toast('Local alerts reset. Refreshing jobs and costs.'); }
    if (t.id === 'so-btn' || t.id === 'so2') signOut();
  });
  document.addEventListener('submit', e => {
    const f = e.target; e.preventDefault();
    if (f.id === 'lf') {
      const u = HC.auth.signIn($('le').value, $('lp').value);
      if (!u) { $('lerr').textContent = 'That email and password don’t match an account.'; $('lerr').hidden = false; return; }
      $('lp').value = ''; custF = ''; siteF = ''; filt = ''; bk = { key: '', mech: '', date: '' }; jdOpen = '';
      const requested = location.hash.slice(1);
      const start = landing[u.role];
      lastKey = ''; location.hash = VIEWS[u.role].includes(requested) || requested.startsWith('m-') ? requested : start;
      route(); maintenance.sync(); refreshExcavators(); return;
    }
    if (f.dataset.bkf) {
      const m = byKey(f.dataset.bkf), mech = HC.MECH[bk.mech]; if (!m || !mech) return;
      const open = S.jobs.find(j => j.m === m.id && j.s === 'todo');
      const job = open || { id: nextId(), m: m.id, f: m.f || null, task: m.f ? HC.F[m.f].job : 'Inspect the hydraulic system', created: API.now(), demo: DM.on && m.id === DM.id || undefined };
      if (!claim(mech, bk.date, job)) { toast(`${mech.name} was just booked on ${fd(pd(bk.date))}. Pick another day`); bk.date = ''; render(); return; }
      job.note = $('bk-note').value.trim().slice(0, 500);
      // Retain the evidence even if the machine recovers before the visit.
      job.diagnosis = diagnosis(m)?.text || '';
      if (!open) S.jobs.push(job);
      closeAlerts(m, 'job', job.id);
      bk = { key: '', mech: '', date: '' }; save(); render();
      toast(`${job.id}: ${mech.name} booked for ${fd(pd(job.due))}`); return;
    }
    if (f.dataset.jdf) {
      const v = id => ($(id) ? $(id).value.trim().slice(0, 500) : ''), err = s => { $('jd-err').textContent = s; $('jd-err').hidden = false; };
      const rep = { found: v('jd-found'), did: v('jd-did'), parts: v('jd-parts'), fault: v('jd-fault') }, date = v('jd-date');
      if (!date || date > ymd(nowD())) return err('Pick the day the service was done (today or earlier).');
      if (!rep.found && !rep.did) return err('Say what was found or what was done.');
      let job, m;
      if (f.dataset.jdf.startsWith('out:')) {
        m = byKey(f.dataset.jdf.slice(4)); if (!m) return;
        if (!$('jd-out').checked) return err('A HICORE-certified mechanic records the job from their own login. Book one above, or tick the box for an outside mechanic.');
        if (!v('jd-name')) return err('Type the mechanic’s name.');
        job = { id: nextId(), m: m.id, f: HC.F[rep.fault] ? rep.fault : m.f || null, task: 'Service by an outside mechanic', mech: null, who: v('jd-name'), cert: false, created: API.now() };
        S.jobs.push(job);
      } else {
        job = S.jobs.find(x => x.id === f.dataset.jdf); if (!job) return; m = byId(job.m);
        if (HC.F[rep.fault]) job.f = rep.fault;
      }
      Object.assign(job, { s: 'done', done: date, doneAt: API.now(), rep, fresh: true, conf: true });
      if (m?.demo) job.excavator = true;
      if (m) closeAlerts(m, 'closed', job.id);
      jdOpen = ''; rebuild(); save(); render();
      if (job.excavator) { refreshExcavators(true); toast(`${job.id} saved. Updating the machine record`); return; }
      toast(`${job.id} saved. HICORE will relearn ${machineName(job.m)}’s normal levels`); return;
    }
  });
  function signOut() {
    if (DM.on) demoEnd(true);
    $('offline-list').open = false;
    savingsDays = 30;
    for (const b of $('sv-period').children) b.setAttribute('aria-pressed', String(Number(b.value) === savingsDays));
    for (const id of ['sf', 'sv-jobs', 'sv-open', 'how', 'tc', 'offline-cards', 'shift-board', 'jl', 'svc-status', 'svc-days', 'svc-history']) updateList(id, '');
    $('svc-request').replaceChildren();
    $('svc-report').replaceChildren();
    contacts.clear(); $('contact').close(); $('call-phone').value = ''; $('dial').removeAttribute('href');
    af = 'open'; blockedOnly = false; healthyExpanded = false; query = ''; $('q').value = '';
    for (const id of ['sl', 'gsite', 'hsl']) updateList(id, '');
    EX.reset(); gSel=gHi=gReg=gHea=pendingSite='';
    plus.reset(); HC.auth.signOut(); productHealth('mechanic-health'); custF = ''; bk = { key: '', mech: '', date: '' }; jdOpen = '';
    location.hash = 'login'; route();
  }
  function loginView() {
    $('lpw').textContent = HC.auth.DEMO_PASSWORD;
    const us = HC.auth.users(), grp = (t, list) => `<h3>${t}</h3><div class="lul">${list.map(u => `<button type="button" class="lu" data-lu="${esc(u.email)}"><b>${esc(displayName(u))}</b><span>${esc(u.role === 'customer' ? HC.CUST[u.customer].name + ' · ' + HC.SITES.filter(s => sample.some(m => m.cu === u.customer && m.s === s.id)).map(s => s.short).join(', ') : u.role === 'driver' ? machineName(u.machine) : u.role === 'site' ? HC.SITE[u.site].name : u.role === 'mechanic' ? 'Covers ' + HC.MECH[u.mechanic].covers.map(s => s==='lab'?'Chennai operations centre':s==='chn'?'Oragadam quarry':HC.SITE[s].short).join(', ') : 'Every customer and mechanic')}</span><span class="em">${esc(u.role === 'driver' || u.role === 'site' ? HC.CUST[u.customer].name : u.email)}</span></button>`).join('')}</div>`;
    $('lus').innerHTML = grp('Fleet owners', us.filter(u => u.role === 'customer')) + grp('Site managers', us.filter(u => u.role === 'site')) + grp('Drivers', us.filter(u => u.role === 'driver')) + grp('Maintenance engineers', us.filter(u => u.role === 'mechanic')) + grp('HICORE', us.filter(u => u.role === 'admin'));
  }
  $('shift-refresh').addEventListener('click', async () => {
    if (U()?.role !== 'driver') return;
    $('shift-refresh').disabled = true;
    try { await refreshFleet(); } finally { $('shift-refresh').disabled = false; }
  });
  $('cf').addEventListener('change', e => { custF = e.target.value; siteF = ''; render(); });
  $('so').addEventListener('change', e => { sortBy = e.target.value; today(); });
  $('cloud-only').addEventListener('click', () => { siteF = siteF === 'lab' ? '' : 'lab'; blockedOnly = false; filt = ''; today(); });
  $('si').addEventListener('change', e => { siteF = e.target.value; healthyExpanded = false; today(); });
  $('rf').addEventListener('click', async () => { const b = $('rf'); b.disabled = true; try { await Promise.all([refreshFleet(),refreshExcavators()]); } finally { b.disabled = false; } render(); toast(`Updated at ${ft(nowD())}`); });
  $('hm').addEventListener('change', e => { hm = e.target.value; historyView(); });
  $('hf').addEventListener('change', e => { hf = e.target.value; historyView(); });
  $('ht').addEventListener('change', e => { ht = e.target.value; historyView(); });
  /* Export PDF: the browser's print dialog, with only the history list on the page ("Save as PDF"). */
  $('hx').addEventListener('click', () => { historyView(); document.body.classList.add('print-h'); window.print(); });
  addEventListener('afterprint', () => document.body.classList.remove('print-h'));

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
    const m = sample.find(x => x.id === DM.id);
    if (DM.on && m) for (const st of ['plan', 'act']) if ((m.st === st || (st === 'plan' && m.st === 'act')) && !DM.crossed[st]) {
      DM.crossed[st] = API.now(); toast(st === 'act' ? `${DM.id}: pump wearing out. Act now` : `${DM.id}: pump wearing out. Plan a service`);
    }
    $('dm-p').style.width = (DM.p * 100).toFixed(1) + '%';
    $('dm-s').textContent = m ? ` · ${DM.id} health ${m.h}` : '';
    $('dm-pp').textContent = DM.playing ? 'Pause' : DM.p >= 1 ? 'Done' : 'Play';
    $('dm-pp').disabled = DM.p >= 1;
    $('demo').hidden = !DM.on;
  }
  function demoTick() {
    if (!DM.playing) return;
    DM.p = Math.min(1, (Date.now() - DM.t0) / DM.dur);
    if (DM.p >= 1) { DM.playing = false; clearInterval(DM.timer); }
    demoApply(); render();
  }
  function demoPlay() { DM.playing = true; DM.t0 = Date.now() - DM.p * DM.dur; clearInterval(DM.timer); DM.timer = setInterval(demoTick, 400); demoApply(); render(); }
  function demoStart() {
    if (!S.showSample) { S.showSample = true; save(); }
    blockedOnly = false; siteF = ''; custF = ''; filt = '';
    Object.assign(DM, { id: demoId(), on: true, p: 0, crossed: {}, start: API.now() });
    for (const st of ['plan', 'act']) delete S.alertState['DM-' + st];
    demoPlay();
  }
  function demoEnd(quiet) {
    clearInterval(DM.timer); Object.assign(DM, { on: false, playing: false, p: 0, crossed: {} });
    S.jobs = S.jobs.filter(j => !j.demo); for (const st of ['plan', 'act']) delete S.alertState['DM-' + st]; save();
    demoApply(); render(); if (!quiet) toast(`Walkthrough ended. ${DM.id} is back to normal`);
  }
  $('dm-start').addEventListener('click', () => { demoStart(); location.hash = '#today'; });
  $('dm-pp').addEventListener('click', () => { if (DM.playing) { DM.playing = false; clearInterval(DM.timer); demoApply(); render(); } else demoPlay(); });
  $('dm-r').addEventListener('click', () => { S.jobs = S.jobs.filter(j => !j.demo); demoStart(); });
  $('dm-x').addEventListener('click', () => demoEnd());
  $('q').addEventListener('input', e => { query = e.target.value.trim().toLowerCase(); today(); });
  $('o-sample').addEventListener('change', e => { S.showSample = e.target.checked; save(); render(); });
  $('o-poll').addEventListener('change', e => { S.poll = Number(e.target.value); save(); });

  /* Phone tables: copy each column's heading into its cells so stacked rows stay labelled. */
  const labelCells = () => { for (const c of document.querySelectorAll('.stack td:not([data-l])')) { let i = 0, p = c; while ((p = p.previousElementSibling)) i += p.colSpan; const th = c.closest('table').rows[0].cells[i]; c.dataset.l = th ? th.textContent : ''; } };
  new MutationObserver(labelCells).observe(document.body, { childList: true, subtree: true });

  window.addEventListener('hashchange', route);
  route();
  maintenance.sync();
  refreshFleet();
  refreshExcavators();
  /* Correct the clock from the server, then redraw so every date uses it. Repeat every 10 minutes. */
  const resync = () => API.syncClock().then(ok => { if (ok) render(); });
  resync(); setInterval(resync, 600000);
})();
