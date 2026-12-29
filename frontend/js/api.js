/* HICORE cloud client.
   1. get(): asks our own server (/api/data) for one kind of data. The server adds the secret token.
   2. toMachine(): turns the cloud's status answer for a machine into the same machine shape the sample
      fleet uses, so every page draws sample and cloud machines the same way. */
(function () {
  'use strict';
  const HC = (window.HC = window.HC || {});
  const API = (HC.api = {});

  /* Anchor elapsed time to the server clock. Data age is measured on the server's clock, because a visitor's
     computer or phone clock can be wrong (and on some office PCs it can't be corrected). */
  let anchor = null, offsetSource = 'none';
  const monotonic = () => performance.now();
  function sync(server, start, source) {
    const end = monotonic();
    if (!Number.isFinite(server) || server <= 0 || end - start > 12000) return false;
    if (anchor && start < anchor.start) return false;
    anchor = { server, start, middle: (start + end) / 2 };
    offsetSource = source;
    return true;
  }
  API.now = () => anchor ? Math.round(anchor.server + monotonic() - anchor.middle) : Date.now();
  API.clockInfo = () => ({ offsetMs: API.now() - Date.now(), source: offsetSource });

  /* Clock sync from the website itself (works with the cloud link off).
     Every HTTP (HyperText Transfer Protocol) response carries a Date header: the server's time, to the second.
     We ask for one of our own small files and assume the server stamped it halfway through the round trip
     (Cristian's method):
         offset = (serverDate + 0.5 s) - (sentAt + receivedAt) / 2
     The +0.5 s is because Date is cut down to whole seconds, so the true time is on average half a second later.
     Worst-case error = half the round trip + 0.5 s, far below anything the dashboard displays. */
  API.syncClock = async function () {
    if (offsetSource === 'api') return true;           /* the data function's millisecond clock is better; keep it */
    try {
      const t0 = monotonic();
      const r = await fetch('config.js?clock=' + t0, { method: 'HEAD', cache: 'no-store' });
      if (offsetSource === 'api') return true;  // The fleet response may have arrived during the HEAD request.
      const t1 = monotonic(), d = Date.parse((r.headers.get('Date') || '').split('GMT')[0]+'GMT');
      if (!isFinite(d) || t1 - t0 > 10000) return false;     /* no header, or too slow to trust */
      return sync(d + 500, t0, 'page');
    } catch (e) { return false; }
  };

  API.get = async function (kind, machine) {
    const q = new URLSearchParams({ kind });
    if (machine) q.set('machine', machine);
    const opt = { cache: 'no-store' };
    if (window.AbortSignal && AbortSignal.timeout) opt.signal = AbortSignal.timeout(12000);
    let r; const t0 = monotonic();
    try { r = await fetch('/api/data?' + q, opt); } catch (e) { return { ok: false, status: 0, data: null, error: 'unreachable' }; }
    const st = Number(r.headers.get('X-HICORE-Server-Time'));
    if (st > 0) sync(st, t0, 'api');
    let data = null;
    try { data = await r.json(); } catch (e) { /* not JSON: treat as an error below */ }
    if (r.ok && data === null) return { ok: false, status: r.status, data: null, error: 'not JSON' };
    if(r.ok && ['fleet','status'].includes(kind) && (data?.asset_id || data?.[0]?.asset_id)){await Rig.ready;data=Array.isArray(data)?data.map(Rig.map):Rig.map(data)}
    return { ok: r.ok, status: r.status, data, error: r.ok ? null : (data && data.error) || 'HTTP ' + r.status,
      disconnected: !r.ok && !!(data && data.disconnected) };
  };

  /* Fields every machine needs, from its entry in config.js. */
  function base(meta) {
    const id = String(meta.id).startsWith('hicore-node-')?meta.id:String(meta.id).toUpperCase();
    const m = { id, key: id.toLowerCase(), src: 'live', s: meta.site || 'lab', type: meta.type || 'Machine', hrs: null,
      cls: meta.cls, unit: meta.unit || '—', sig: '—', q: 0, st: 'nd', h: null, f: null, svc: null, last: null,
      sc: { pump: null, filter: null, oil: null, heat: null, cav: null } };
    m.site = (HC.SITE[m.s] || HC.SITE.lab).name;
    return m;
  }

  /* A machine whose cloud link is switched off (config.js liveData: false): shown, never fetched. */
  API.placeholder = function (meta) {
    return Object.assign(base(meta), { tag: 'Not connected', linkOff: true,
      reason: 'The link to the HICORE cloud is switched off for now. When it is switched on, readings and assessments appear here within a few minutes.' });
  };

  /* The cloud's status answer for one machine (GET /api/data?kind=status&machine=SEM-0007):
       machine_id        'SEM-0007'
       assessed_at       when the cloud last assessed it (ISO 8601 date and time)
       last_reading_at   when the last reading arrived
       condition         'act' | 'plan' | 'ok' | 'nodata'
       health            0 to 100, or null
       health_daily      up to 30 daily health values, oldest first, the last one is today
       problem           'pump' | 'filter' | 'contam' | 'heat' | 'cav' | 'water' | 'oil' | null
       service_hours     [earliest, latest] operating hours until it needs service, or null
       inspect_now       true when it should be inspected at once
       part_scores       { pump, filter, oil, heat, cav }, each 0 to 1
       evidence          [[label, ratio to this machine's normal], ...]
       sensor_fault      { sensor, value, reason } or null
       learning          { hours_done, hours_needed } while it is still learning its normal levels, else null
       component_risk    { pump, filter, oil }: chance of needing service within [10, 25, 50, 100] operating hours, each 0 to 1
       readings, normal  latest reading and normal level for each field in HC.CH
       engine_hours, queued_readings, signal, note
     res = the get() result, meta = this machine's entry in config.js. */
  const fin = v => typeof v === 'number' && isFinite(v);
  const COND = { act: 'act', plan: 'plan', ok: 'ok', nodata: 'nd' };
  API.toMachine = function (meta, res) {
    const m = Object.assign(base(meta), { tag: 'Live' }), d = res && res.ok ? res.data : null;
    if (!d) {
      m.tag = 'Not connected'; m.linkOff = true;
      m.reason = !res || res.status === 0 ? 'The HICORE cloud could not be reached from this page.'
        : res.disconnected ? 'The HICORE cloud is disconnected. Check the machine connection.'
        : res.status === 503 ? 'The HICORE cloud is not connected to this website yet.' : 'No assessment is available yet.';
      return m;
    }
    m.bundle=d.bundle; m.st = COND[d.condition] || 'nd';
    if (m.bundle) m.tag = Rig.source(m);
    m.h = fin(d.health) ? Math.round(d.health) : null;
    if (Array.isArray(d.health_daily) && d.health_daily.length >= 2 && d.health_daily.every(fin)) m.hi = d.health_daily.slice(-30).map(Math.round);
    if (m.hi && m.h == null) m.h = m.hi[m.hi.length - 1];
    m.f = HC.F[d.problem] ? d.problem : null;
    /* Further problems found at the same time, the worst first: {f, h: that part's health or null}. */
    m.also = (Array.isArray(d.problems) ? d.problems : []).filter(p => p && HC.F[p.fault] && p.fault !== m.f).slice(0, 3).map(p => ({ f: p.fault, h: fin(p.health) ? Math.round(p.health) : null }));
    if (d.part_scores && typeof d.part_scores === 'object') for (const p in m.sc) if (fin(d.part_scores[p])) m.sc[p] = d.part_scores[p];
    if (d.inspect_now === true) m.svc = { kind: 'now' };
    else if (Array.isArray(d.service_hours) && d.service_hours.length === 2 && d.service_hours.every(fin)) m.svc = { kind: 'hours', lo: Math.round(d.service_hours[0]), hi: Math.round(d.service_hours[1]) };
    if (Array.isArray(d.evidence)) m.ev = d.evidence.filter(e => Array.isArray(e) && typeof e[0] === 'string' && fin(e[1]));
    const rd = d.readings_daily;
    if (rd && typeof rd === 'object' && /^\d{4}-\d\d-\d\d$/.test(rd.to) && rd.v && typeof rd.v === 'object') {
      m.rdDays = { to: rd.to, v: {} };
      for (const f in rd.v) if (typeof rd.v[f] === 'string') m.rdDays.v[f] = rd.v[f].split(' ').slice(-30).map(x => { const n = Number(x); return x === '-' || !isFinite(n) ? null : n; });
    }
    const sp = d.spells;
    if (sp && typeof sp === 'object' && Array.isArray(sp.days) && Array.isArray(sp.list) && sp.days.every(x => /^\d{4}-\d\d-\d\d$/.test(x)))
      m.spells = { days: sp.days, list: sp.list.filter(e => Array.isArray(e) && e.slice(0, 4).every(fin) && e[0] >= 0 && e[0] < sp.days.length), last3: +sp.last3 || 0, prev3: +sp.prev3 || 0, share: +sp.share || 0 };
    if (m.st === 'ok') { m.f = null; m.also = []; if (typeof d.watching === 'string' && HC.F[d.watching]) m.watch = d.watching; }
    if (d.sensor_fault && d.sensor_fault.sensor) { m.sensor = String(d.sensor_fault.sensor); m.sensorVal = String(d.sensor_fault.value || 'No valid reading'); m.sensorWhy = String(d.sensor_fault.reason || ''); }
    if (d.learning && fin(d.learning.hours_done) && fin(d.learning.hours_needed)) {
      m.learning = d.learning;
      m.note = `It is still learning its normal levels: ${Math.round(d.learning.hours_done)} of ${Math.round(d.learning.hours_needed)} operating hours recorded. Alerts are held until then.`;
    } else if (typeof d.note === 'string') m.note = d.note;
    /* Chance each component needs service within 10 / 25 / 50 / 100 operating hours, each 0 to 1. */
    if (d.component_risk && typeof d.component_risk === 'object') {
      m.risk = {};
      for (const k of ['pump', 'filter', 'oil']) { const r = d.component_risk[k]; if (Array.isArray(r) && r.length === 4 && r.every(v => fin(v) && v >= 0 && v <= 1)) m.risk[k] = r; }
    }
    m.readings = d.readings && typeof d.readings === 'object' ? d.readings : null;
    m.normal = d.normal && typeof d.normal === 'object' ? d.normal : null;
    if (fin(d.engine_hours)) m.hrs = Math.round(d.engine_hours);
    if (fin(d.queued_readings)) m.q = d.queued_readings;
    if (typeof d.signal === 'string') m.sig = d.signal;
    const t = Date.parse(d.last_reading_at || '');
    m.last = isFinite(t) ? Math.max(0, Math.round((API.now() - t) / 60000)) : null;
    m.assessedAt = d.assessed_at || null;
    /* The health chart and its service window, drawn the same way as for sample machines. */
    if (m.hi) {
      const fromCloud = m.svc;
      HC.project(m);                       /* the trend line; the service window itself comes only from the cloud */
      if (!fromCloud) { m.svc = null; m.lo = m.hiD = null; }
      else if (m.svc.kind === 'hours') { const hpd = (HC.SITE[m.s] || HC.SITE.lab).hpd || 10; m.lo = Math.max(1, Math.floor(m.svc.lo / hpd)); m.hiD = Math.max(m.lo + 1, Math.ceil(m.svc.hi / hpd)); }
    }
    if (m.bundle) HC.node.fill(m);
    if (m.st === 'nd') m.reason = m.last != null ? 'The HICORE unit has stopped sending readings.' : 'No readings have arrived from this machine yet.';
    return m;
  };
})();
