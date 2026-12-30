/* The five machines that report through AWS (hicore-node-1 ... 5), drawn in the dashboard's design.
   js/rig.js checks the cloud's rows and turns them into a machine; js/service-forecast.js reads the model's answer. This
   file fills in what every page needs (fill) and draws the tabs only these machines have:
     predict()   the five faults the model scores, each part's estimated life, and the latest readings with the forecast
     history()   the earlier forecasts, newest first
     live()      the seven sensor readings against their limits, and the saved records of any day
     parts()     pump, filter and oil: estimated life, risk by operating hours, the readings behind it
   Nothing here is made up: with no forecast it says what the cloud is waiting for, and a saved forecast is marked saved. */
(function () {
  'use strict';
  const HC = (window.HC = window.HC || {}), N = (HC.node = {}), H = window.Hydraulics, $ = id => document.getElementById(id);
  const CH = HC.rigChannels, CK = Object.fromEntries(CH.map(c => [c[0], c])), fin = Number.isFinite, IST = 'Asia/Kolkata';
  const esc = H.safe, PART = { pump: 'pump', filter: 'filter', oil: 'oil' }, STATE = { low: 'ok', watch: 'plan', elevated: 'plan', indicated: 'act' };
  const EV = ['pump_wear', 'pump_failure', 'filter_clogging', 'filter_failure', 'oil_degradation'];
  const SHORT = { flow: 'Oil flow', temp: 'Oil temperature', dp: 'Filter drop', rise: 'Pump pressure', level: 'Oil level', vib: 'Vibration', part: 'Contamination' };
  const clock = (t, s) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: s ? '2-digit' : undefined, timeZone: IST });
  const day = t => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: IST });
  N.stamp = t => `${day(t)}, ${clock(t, 1)} IST`;
  const n = (v, d) => v.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });
  const h = v => Math.round(v).toLocaleString('en-IN');

  /* Called once for each answer from the cloud, before any page draws the machine. */
  N.fill = function (m) {
    const b = m.bundle, parts = Rig.parts(m), top = Rig.focus(m);
    m.node = true; m.saved = Rig.savedForecast(b); m.row = b.live || b.history[b.history.length - 1] || null;
    m.brief = H.brief(m, HC.api.now()) || null;
    if (!m.brief && (m.st === 'act' || m.st === 'plan') && m.row && !m.sensor) {      /* no forecast yet, but a reading is past its limit: name it */
      const k = off(m)[0], t = k && `${CK[k][1]} is too ${limit(k)[2] > 0 ? 'high' : 'low'}`;
      if (t) m.brief = { title: t, summary: `${t} · ${waiting(m)}` };
    }
    /* After a problem clears, the cloud's score recovers later than its status: leave the score out until the two agree. */
    m.settling = m.h != null && (m.st === 'ok' && m.h < 70 || m.st === 'plan' && m.h < 40); if (m.settling) m.h = null;
    if (m.st === 'act' || m.st === 'plan') {
      m.also = parts.filter(p => p.rank > 0 && p.key !== m.f).map(p => ({ f: p.key, h: fin(p.c && p.c.health_score) ? Math.round(p.c.health_score) : null }));
      const t = top && top.time;
      if (!m.svc && t && t.planned && t.mid > 0) m.svc = { kind: 'hours', lo: 0, hi: Math.ceil(t.mid) };
      else if (!m.svc && t && !t.noDeadline && t.bounds) m.svc = { kind: 'hours', lo: Math.round(t.bounds[0]), hi: Math.max(1, Math.round(t.bounds[1])) };
    } else if (m.st === 'ok') {
      const e = b.outlook && EV.find(k => ['indicated', 'elevated', 'watch'].includes((b.outlook.events[k] || {}).state));
      if (e) m.watch = e.split('_')[0];
    }
  };
  /* The headline and the line under it. */
  N.words = function (m) {
    if (m.st === 'nd') return { big: m.last == null ? 'No data yet' : null, sub: m.saved ? `The last saved forecast, from ${N.stamp(m.saved.p.observed_ms)}, is shown below. New predictions start when readings arrive.` : 'New predictions start when readings arrive.' };
    const t = Rig.outlook(m), b = m.brief;
    if (m.st === 'ok' && m.settling && !m.sensor) return { big: 'Readings are normal again', sub: 'The forecast is still recovering.' };
    if (m.st === 'ok') return { big: m.sensor ? 'Check a sensor' : m.bundle.currentForecast ? 'Working normally' : 'Readings are normal', sub: m.sensor ? m.sensorWhy : t || (m.bundle.currentForecast ? 'Every reading is inside its limits.' : waiting(m)) };
    return { big: b ? b.title : null, sub: (b && b.summary.split(' · ')[1] || '').replace(/([^.])$/, '$1.') || t || '' };
  };
  /* The most telling reading, for the middle of the loop. */
  N.mid = function (m) {
    const k = (m.st === 'act' || m.st === 'plan') && off(m)[0] || { pump: 'vib', filter: 'dp', oil: 'part' }[m.f] || 'flow', c = CK[k], v = val(m.row, k), L = limit(k);
    return m.st === 'nd' || v == null ? {} : { label: c[1], value: n(v, c[3]), unit: c[2], note: L && m.st !== 'ok' ? `warning at ${n(L[0], c[3])}` : '', st: m.st === 'ok' ? '' : m.st };
  };
  const spec = () => (Rig.rules || {}).spec, limit = k => ((Rig.rules || {}).thresholds || {})[CK[k][4]];
  const val = (r, k) => (r && spec() && H.sensorValid(r, CK[k][4], spec()) ? r[CK[k][4]] : null);
  const grade = (k, v) => { const L = limit(k); return v == null ? 'nd' : !L ? 'ok' : (v - L[1]) * L[2] >= 0 ? 'act' : (v - L[0]) * L[2] >= 0 ? 'plan' : 'ok'; };
  const off = m => CH.map(c => c[0]).filter(k => ['act', 'plan'].includes(grade(k, val(m.row, k)))).sort((a, b) => (grade(a, val(m.row, a)) === 'act' ? 0 : 1) - (grade(b, val(m.row, b)) === 'act' ? 0 : 1));

  const PN = { pump: 'Hydraulic pump', filter: 'Return filter', oil: 'Hydraulic oil' };
  const PK = { pump: ['vib'], filter: ['dp'], oil: ['temp', 'level', 'part'] };
  const cond = m => Rig.overviewParts(m, m.saved && m.st === 'nd' ? m.saved : null).map(p => {
    let rank = Math.max(p.rank, p.reading); const sc = p.c && p.c.health_score;
    /* A late reading is held back from the forecast, but its values are good: show them against their limits. */
    if (rank < 0 && m.st !== 'nd' && !m.sensor && m.row && m.row.pump_on) rank = Math.max(0, ...PK[p.key].map(k => ['ok', 'plan', 'act'].indexOf(grade(k, val(m.row, k)))));
    return Object.assign({}, p, { st: ['ok', 'plan', 'act'][rank] || 'nd', h: fin(sc) && !(rank === 0 && sc < 70) ? Math.round(sc) : null });
  });
  N.comps = m => cond(m).map(p => ({ c: HC.COMP.find(c => c.key === p.key), score: null, h: p.h, st: m.st === 'nd' && !m.saved ? 'nd' : p.st, isF: p.rank > 0, risk: null,
    word: m.st === 'nd' || m.sensor || m.bundle.currentForecast ? '' : { ok: 'Normal now', plan: 'Past its limit', act: 'Past its limit' }[p.st] || '' }));

  /* ---------- tab: Predictions ---------- */
  const forecast = m => (m.st === 'nd' ? m.saved && m.saved.p : m.sensor ? null : m.bundle.currentForecast);
  const LATE = /^(Sensor or operating gap|Waiting for valid running data)$/;
  function waiting(m) {
    const r = m.row;
    if (m.st === 'nd') return 'No readings are arriving, so there is no current forecast.';
    if (m.sensor) return m.sensorWhy || 'Check the sensor first.';
    if (r && !r.pump_on) return 'The pump is off. Predictions need the pump running under load.';
    const w = H.collecting(m.bundle.assessment);
    return LATE.test(w) ? 'Some readings arrived late. The forecast returns after 30 seconds of steady readings.' : /^Collecting/.test(w) ? 'HICORE needs 30 seconds of steady readings for a forecast.' : w + '.';
  }
  /* Earlier forecasts: the cloud keeps every one (/api/data?kind=predictions, 120 a page). Forecasts that say the same
     thing one after another are shown as one line; tapping it shows the last forecast of that time. */
  const DAY1 = [Date.parse('2026-12-29T13:15:00+05:30'), Date.parse('2026-12-29T15:15:00+05:30')];   /* Excavator 1 was fed a repeated test sequence then */
  let past = { id: '' };
  function groups(b) {
    const out = [];
    for (const p of [...b.map.values()].sort((x, y) => x.observed_ms - y.observed_ms)) {
      const ps = Rig.parts({ bundle: { currentForecast: p } }), rank = Math.max(['healthy', 'warning', 'critical'].indexOf(p.status), ...ps.map(x => x.rank)), bad = ps.filter(x => x.rank > 0).map(x => x.key), key = rank + bad.join(), g = out[out.length - 1];
      if (g && g.key === key && p.observed_ms - g.to <= 120000) { g.to = p.observed_ms; g.p = p; g.ps = ps; } else out.push({ key, rank, bad, from: p.observed_ms, to: p.observed_ms, p, ps });
    }
    return out.reverse();
  }
  async function pull(m, b, before, want) {
    b.busy = true; b.err = ''; const had = groups(b).length;
    try {
      for (let i = 0; i < 16; i++) {
        const q = { kind: 'predictions', machine: m.id }; if (before) q.before = before;
        const r = await fetch('/api/data?' + new URLSearchParams(q), { cache: 'no-store', signal: AbortSignal.timeout(12000) }), d = await r.json();
        if (!r.ok || !Array.isArray(d)) throw Error();
        const ok = d.filter(x => x && x.asset_id === m.id && Number.isSafeInteger(x.observed_ms) && Number.isSafeInteger(x.ts_epoch_ms));
        for (const x of ok) if (x.trained && x.events && /^hicore-7-xgb-lstm-.*-cal\d+$/.test(x.model_version) && x.profile_hash === Rig.rules.profile_hash) b.map.set(x.observed_ms, x);
        const low = Math.min(...ok.map(x => x.ts_epoch_ms));
        if (!ok.length) { if (before || !b.low) b.end = true; break; }
        if (!b.low || low < b.low) b.low = low;
        const c = groups(b).length; if (!want || c > want || c > had && i >= 3) break;   /* one more than asked for, so the oldest line shown is whole */
        if (past === b) b.draw();
        before = b.low - 1;
      }
    } catch (e) { b.err = 'The earlier forecasts did not load. Try again.'; }
    b.busy = false; b.at = performance.now();
    if (past === b && b.draw) b.draw();
  }
  const span = g => { const a = clock(g.from), z = clock(g.to); return a === z ? a : day(g.from) === day(g.to) ? `${a}–${z}` : `${a}–${day(g.to)}, ${z}`; };
  N.history = function (m, chip) {
    if (past.id !== m.id) past = { id: m.id, map: new Map(), show: 6, open: 0, low: 0, end: false, busy: false, err: '', at: 0 };
    const b = past; b.draw = () => { if (b === past) $('npt').html = `<div class="box" id="nef">${body()}</div>`; };
    const test = g => m.id === 'hicore-node-1' && g.from >= DAY1[0] && g.to <= DAY1[1];
    function body() {
      const all = groups(b), gs = all.slice(0, b.show);
      return `<h2>Earlier forecasts</h2><p class="mut sm">Newest first, India time. Tap one to see what HICORE said then.</p>${gs.length ? `<ul class="nef">${gs.map(g => { const o = b.open >= g.from && b.open <= g.to, st = ['ok', 'plan', 'act'][g.rank] || 'nd', ev = EV.map(k => [k, H.eventView(g.p, k, true)]).filter(x => x[1] && x[1].state !== 'low');
        return `<li><button type="button" data-ef="${g.to}" aria-expanded="${o}"><span class="efw"><b>${day(g.from)}</b><small>${span(g)}</small></span><span class="efp">${g.bad.length ? g.bad.map(k => `<span>${PN[k]}</span>`).join('') : '<span>All parts normal</span>'}${test(g) ? '<small class="mut">Test sequence</small>' : ''}</span>${chip(st)}</button>${o ? `<div class="efd"><p class="mut sm">Forecast at ${N.stamp(g.p.observed_ms)}</p>${test(g) ? '<p class="sm"><b>Test sequence, not readings from the water loop.</b></p>' : ''}
          <dl>${g.ps.map(x => `<div><dt>${PN[x.key]}</dt><dd><b>${x.time ? x.time.lifeText : 'No estimate'}</b>${x.time && x.time.bounds ? `<small>${h(x.time.bounds[0])}–${h(x.time.bounds[1])} h</small>` : ''}</dd></div>`).join('')}</dl>
          ${ev.length || g.rank === 0 ? `<p class="sm">${ev.length ? ev.map(([k, e]) => `<span>${H.eventNames[k]}</span>: <b>${e.text}</b>`).join('<br>') : '<span>Low risk of all five faults</span>'}</p>` : ''}</div>` : ''}</li>`; }).join('')}</ul>` : b.busy ? '' : b.err ? '' : `<p class="empty">${b.end ? 'No earlier forecasts are saved for this machine.' : 'No forecast found yet.'}</p>`}
        <div class="acts">${b.end && all.length <= b.show ? '' : `<button class="btn" type="button" data-ef="more"${b.busy ? ' disabled' : ''}>Show earlier</button>`}<span class="mut sm" role="status">${b.busy ? 'Loading earlier forecasts…' : esc(b.err) || (b.end && all.length && all.length <= b.show ? 'That is the first saved forecast.' : '')}</span></div>`;
    }
    if (!b.busy && (!b.at || m.st !== 'nd' && !b.err && performance.now() - b.at > 60000)) pull(m, b, 0, b.at ? 0 : b.show);
    b.draw();
  };
  N.past = function (m, what) {
    const b = past; if (b.id !== m.id) return;
    if (what !== 'more') { const g = groups(b).find(x => x.to === +what); b.open = g && b.open >= g.from && b.open <= g.to ? 0 : +what; }
    else if (!b.busy) { if (!b.err) b.show += 6; if (!b.end && groups(b).length <= b.show) pull(m, b, b.low ? b.low - 1 : 0, b.show); }
    b.draw();
    const el = document.querySelector(`#nef [data-ef="${what}"]`); if (el) el.focus({ preventScroll: true });
  };
  N.predict = function (m, ring) {
    const p = forecast(m), past = m.st === 'nd', ps = cond(m), rows = ps.filter(x => x.time && x.time.life != null), cap = Math.max(1, ...rows.map(x => (x.time.bounds ? x.time.bounds[1] : x.time.life)));
    const tiles = EV.map(k => { const e = p && H.eventView(p, k, past), st = e ? STATE[e.state] : 'nd', s = p && p.events && p.events[k], v = s && fin(s.by_horizon_score) ? s.by_horizon_score : null;
      return `<li class="${st}"><span>${H.eventNames[k]}</span><b>${e ? e.text : 'Waiting'}</b><small>${e ? (past ? 'then: next ' : 'next ') + h(s.hours) + ' operating hours' : '&nbsp;'}</small><i class="nsc" aria-hidden="true"><u style="width:${v == null ? 0 : Math.max(2, v * 100).toFixed(1)}%"></u></i></li>`; }).join('');
    const life = ps.map(x => { const t = x.time, b = t && t.bounds, X = v => (v / cap * 100).toFixed(1); return `<div class="nlf ${x.st}">${ring(x.h, x.st, 44)}<span><b>${PN[x.key]}</b><small>${t ? (t.planned ? (t.mid ? 'check in ' + t.short : 'check now') : 'estimated life') : 'no estimate yet'}</small></span>
        <span class="nlt" aria-hidden="true">${t && t.life != null ? `${b ? `<i style="left:${X(b[0])}%;width:${X(b[1] - b[0])}%"></i>` : ''}<u style="left:${X(t.life)}%"></u>` : ''}</span><span class="nlv">${t ? `<b>${t.lifeText}</b>${b ? `<small>${h(b[0])}–${h(b[1])} h</small>` : ''}` : '—'}</span></div>`; }).join('');
    if (!p) {
      const r = m.row, rows = r ? CH.map(([k, l, u, dp]) => { const v = val(r, k), g = grade(k, v); return `<li class="${g}"><span>${esc(l)}</span><b>${v == null ? 'no valid reading' : `${n(v, dp)} ${esc(u)}`}</b><em>${v == null ? '' : side(k, v)}</em></li>`; }).join('') : '';
      $('npr').innerHTML = `<div class="box nof"><h2>No prediction right now</h2><p>${esc(waiting(m))}</p><h3>To get predictions again</h3><ol class="do">${(past ? ['Switch the machine and its HICORE unit on.', 'Check that the unit has Wi-Fi or a mobile signal.', 'Run the pump under load for about a minute.'] : m.sensor ? ['Check the sensor and its cable.', 'Run the pump under load for about a minute.'] : m.row && m.row.pump_on ? ['Nothing to do. Keep the machine working, and the forecast comes back by itself.'] : ['Run the pump under load.', 'Keep it running for about a minute. The prediction appears here by itself.']).map(x => `<li>${x}</li>`).join('')}</ol></div>
        <div class="box"><h2>${past ? 'Last readings before it stopped' : 'Readings now'}</h2>${rows ? `<p class="mut sm">${N.stamp(r.ts_epoch_ms)}</p><ul class="nlr">${rows}</ul><div class="acts"><button class="btn" type="button" data-mt="live">See the sensor charts</button></div>` : '<p class="mut">No readings yet.</p>'}</div>`;
      return;
    }
    $('npr').innerHTML = `<div class="box"><h2>What HICORE predicts</h2><p class="mut sm">${p ? (past ? `Saved forecast, ${N.stamp(p.observed_ms)}` : `Updated ${clock(p.observed_ms, 1)} IST`) + '. HICORE learned from simulated data and is not yet proven on working machines.' : esc(waiting(m))}</p>
        <ul class="nev">${tiles}</ul></div>
      <div class="box"><h2>How long each part is likely to last</h2><p class="mut sm">In hours of work, up to 1,000 ahead. Dot: best estimate. Band: likely range.${ps.some(x => x.c && x.c.evidence && x.c.evidence.service && fin(x.c.evidence.service.used_h)) ? ' Simulated machine: hours already worked are example values.' : ' Hours worked before HICORE was fitted are not known.'}</p><div class="nls">${life}</div>
        <div class="acts"><a class="btn" href="/hydraulics.html?asset=${m.id.slice(-1)}">Open the full forecast</a><button class="btn" type="button" data-mt="live">See the sensors</button></div></div>`;
  };

  /* ---------- tab: Sensor readings ---------- */
  /* All seven readings side by side, on one time line; tap one and it fills the page. sel = '' shows all. */
  let sel = '', book = { id: '', rows: null, stack: [], busy: false, err: '' };
  N.pick = k => { sel = k; };
  N.records = () => book;
  const side = (k, v) => { const L = limit(k), g = grade(k, v); return v == null ? 'No valid reading' : !L ? 'No limit set' : g === 'ok' ? `Normal, limit ${n(L[0], CK[k][3])}` : `${L[2] > 0 ? 'Too high' : 'Too low'}, limit ${n(L[0], CK[k][3])}`; };
  /* When each reading passed its warning limit in the time shown, and whether it is still past it. */
  function passed(rows) {
    return CH.map(c => c[0]).filter(limit).map(k => { const g = rows.map(r => grade(k, val(r, k))), i = g.findIndex(x => x === 'plan' || x === 'act'); return i < 0 ? null : { k, i, t: rows[i].ts_epoch_ms, start: i === 0 || !g.slice(0, i).includes('ok') }; }).filter(Boolean).sort((a, b) => a.t - b.t);
  }
  N.live = function (m, W, Hp) {
    if (book.id !== m.id) { book = { id: m.id, rows: null, stack: [], busy: false, err: '' }; sel = ''; }
    const r = m.row, now = m.st !== 'nd', rows = book.rows || (r ? H.chartRows(m.bundle.history, r) : []), last = book.rows ? rows[rows.length - 1] : r, p = !book.rows && (m.st === 'nd' ? m.saved && m.saved.p : m.bundle.currentForecast), curve = p && Array.isArray(p.curve) ? p.curve : [];
    const head = book.rows ? (rows.length ? `Saved readings, ${N.stamp(rows[0].ts_epoch_ms)} to ${clock(rows[rows.length - 1].ts_epoch_ms, 1)}` : 'No saved readings before that time') : r ? `${now ? 'Live. Last reading' : 'Last readings before it stopped,'} ${N.stamp(r.ts_epoch_ms)}` : 'No readings yet';
    const ctl = `<div class="nrec"><button class="btn" type="button" data-nb="older"${book.busy ? ' disabled' : ''}>&larr; Earlier</button><button class="btn" type="button" data-nb="newer"${book.rows && !book.busy ? '' : ' disabled'}>Later &rarr;</button><label class="sm">Go to <input type="datetime-local" id="nb-at" value="${esc(book.at || '')}" aria-label="Go to a day and time (India time)"></label>${book.rows ? '<button class="btn" type="button" data-nb="now">Back to live</button>' : ''}<button class="btn" type="button" data-nb="csv"${rows.length ? '' : ' disabled'}>Save for Excel</button><span class="mut sm" role="status">${book.busy ? 'Loading saved readings…' : esc(book.err)}</span></div>`;
    const num1 = k => { const v = val(last, k), c = CK[k]; return `<b>${v == null ? '—' : n(v, c[3])}<small>${esc(c[2])}</small></b><em>${side(k, v)}</em>`; };
    if (sel) {
      const c = CK[sel];
      $('nlv').innerHTML = `<div class="box sbig ${grade(sel, val(last, sel))}"><div class="sbh"><button class="btn" type="button" data-nrd="">&larr; All seven sensors</button><h2>${esc(c[1])}</h2><p class="sbv">${num1(sel)}</p></div><p class="mut sm">${head}${curve.length ? '. Dashes: where HICORE expects it to go' : ''}</p>
        <div class="epc npl">${chart(rows, sel, Math.max(280, W - 40), Hp ? Math.max(170, Math.min(460, Hp - 178)) : 260, curve)}</div>${ctl}</div>`;
      return;
    }
    const cols = W >= 1000 ? 4 : W >= 640 ? 3 : W >= 340 ? 2 : 1, cw = Math.floor((W - 16 - (cols - 1) * 10) / cols) - 26, ps = passed(rows), first = ps.filter(x => !x.start), old = ps.filter(x => x.start), nmK = x => SHORT[x.k].toLowerCase(), cap = s => s.charAt(0).toUpperCase() + s.slice(1);
    const story = !rows.length ? '<p>No readings to compare yet.</p>' : !ps.length ? '<p><b>Nothing passed its limit</b> in the time shown.</p>' :
      (old.length ? `<p>Already past its limit when this chart starts: <b>${old.map(nmK).join(', ')}</b>.</p>` : '') + (first.length ? `<ol>${first.map(x => `<li><b>${cap(nmK(x))}</b> at ${clock(x.t, 1)}</li>`).join('')}</ol>` : '');
    $('nlv').innerHTML = `<div class="sall"><div class="sbh"><h2>All seven sensors</h2><p class="mut sm">${head}. Tap one to make it bigger.</p></div>
      <div class="sgrid" style="--n:${cols}">${CH.map(([k]) => { const g = grade(k, val(last, k)); return `<button type="button" class="scd ${g === 'ok' || g === 'nd' ? '' : g}" data-nrd="${k}"><span>${SHORT[k]}</span>${num1(k)}${chart(rows, k, Math.max(120, cw), Hp ? Math.max(84, Math.min(150, Math.floor((Hp - 150) / 2) - 84)) : 96, null)}</button>`; }).join('')}
        <div class="scd sty"><span>Which moved first?</span>${story}</div></div>${ctl}</div>`;
  };
  /* Saved records come from the same history the cloud keeps for every machine, about 120 rows a page. */
  N.turn = async function (m, what, redraw) {
    const b = book, cur = b.rows || (m.row ? H.chartRows(m.bundle.history, m.row) : []);
    if (what === 'now') { b.rows = null; b.stack = []; b.at = ''; b.err = ''; return redraw(); }
    if (what === 'newer') { b.rows = b.stack.pop() || null; b.err = ''; return redraw(); }
    if (what === 'csv') return csv(m, cur);
    let before;
    if (what === 'at') { b.at = $('nb-at').value; before = Date.parse(b.at + ':00+05:30'); if (!fin(before)) return; } else before = cur.length ? cur[0].ts_epoch_ms - 1 : HC.api.now();
    b.busy = true; b.err = ''; redraw();
    try {
      const r = await fetch('/api/data?' + new URLSearchParams({ kind: 'history', machine: m.id, before: Math.floor(before) }), { cache: 'no-store', signal: AbortSignal.timeout(12000) }), d = await r.json();
      if (!r.ok || !Array.isArray(d)) throw Error();
      const rows = d.filter(x => x && x.asset_id === m.id && Number.isSafeInteger(x.ts_epoch_ms) && x.ts_epoch_ms <= before).sort((x, y) => x.ts_epoch_ms - y.ts_epoch_ms);
      if (rows.length) { if (what === 'at') b.stack = []; else b.stack.push(b.rows); b.rows = rows; } else b.err = 'There are no readings before that time.';
    } catch (e) { b.err = 'The saved readings did not load. Try again.'; }
    b.busy = false; if (book === b) redraw();
  };
  function csv(m, rows) {
    const q = v => (v == null ? '' : /[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v);
    const t = [['Machine', 'Time (IST)', 'Status', ...CH.map(c => `${c[1]} (${c[2]})`)], ...rows.map(r => [HC.machineName(m.id), new Date(r.ts_epoch_ms + 19800000).toISOString().slice(0, 23).replace('T', ' '), r.status, ...CH.map(c => val(r, c[0]))])].map(r => r.map(q).join(',')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + t], { type: 'text/csv;charset=utf-8' })); a.download = `HICORE ${HC.machineName(m.id)} ${new Date(rows[rows.length - 1].ts_epoch_ms + 19800000).toISOString().slice(0, 16).replace(/[T:]/g, '-')}.csv`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  /* One reading over time, its warning and critical limits, and the model's forecast (dashed, with its range). */
  function chart(rows, k, W, Ht, curve) {
    const mini = !curve; curve = curve || [];
    const [, l, u, dp, f] = CK[k], pts = rows.map(r => ({ t: r.ts_epoch_ms, v: val(r, k) })), good = pts.filter(p => p.v != null);
    if (!good.length) return '<p class="mut">No valid readings to draw.</p>';
    const last = pts[pts.length - 1], fc = last.v == null ? [] : curve.filter(c => Array.isArray(c[f]) && c[f].length === 3 && c[f].every(fin)).map(c => ({ h: c.hours, a: c[f] })).sort((a, b) => a.h - b.h);
    const L = limit(k), all = good.map(p => p.v).concat(fc.flatMap(c => c.a)); let lo = Math.min(...all), hi = Math.max(...all);
    if (L) { const near = (hi - lo || Math.abs(hi) * .05 || 1) * 6; for (const x of L.slice(0, 2)) if (x > lo - near && x < hi + near || L[2] * (hi - x) > 0 && L[2] * (lo - x) < 0) { lo = Math.min(lo, x); hi = Math.max(hi, x); } }
    const pad = Math.max((hi - lo) * .14, Math.abs(hi) * .01, .02); lo -= pad; hi += pad;
    const A = mini ? 40 : 58, R = mini ? 8 : 16, T = 10, B = mini ? 18 : 26, X1 = fc.length ? A + (W - A - R) * .64 : W - R, t0 = pts[0].t, t1 = last.t, X = t => (t1 === t0 ? X1 : A + (t - t0) / (t1 - t0) * (X1 - A)), Y = v => T + (hi - v) / (hi - lo) * (Ht - T - B);
    const maxH = fc.length ? fc[fc.length - 1].h : 1, XF = q => X1 + Math.sqrt(q / maxH) * (W - R - X1), dec = hi - lo < 2 ? 2 : hi - lo < 20 ? 1 : 0;
    let s = ''; for (let i = 0, c = mini ? 2 : 4; i < c; i++) { const v = lo + (hi - lo) * (i + .5) / c; s += `<line x1="${A}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="var(--line)"/><text class="ax" x="${A - 7}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${n(v, dec)}</text>`; }
    if (L) [[L[0], 'plan', 'warning'], [L[1], 'act', 'act now']].forEach(([v, c, w]) => { if (v > lo && v < hi) s += `<line x1="${A}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="var(--${c})" stroke-dasharray="6 4"/>${mini ? '' : `<text class="bl" x="${A + 6}" y="${(Y(v) - 5).toFixed(1)}" fill="var(--${c}t)">${w} ${n(v, dp)}</text>`}`; });
    let d = '', pen = 0; pts.forEach((p, i) => { if (p.v == null) { pen = 0; return; } if (i && p.t - pts[i - 1].t > 120000) pen = 0; d += (pen ? 'L' : 'M') + X(p.t).toFixed(1) + ',' + Y(p.v).toFixed(1); pen = 1; });
    s += `<path d="${d}" fill="none" stroke="var(--lk)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
    if (last.v != null) s += `<circle cx="${X(t1).toFixed(1)}" cy="${Y(last.v).toFixed(1)}" r="4" fill="var(--lk)"/>`;
    if (fc.length) {
      const P = [[X1, last.v, last.v, last.v], ...fc.map(c => [XF(c.h), ...c.a])];
      s += `<polygon points="${P.map(p => p[0].toFixed(1) + ',' + Y(p[1]).toFixed(1)).join(' ')} ${P.slice().reverse().map(p => p[0].toFixed(1) + ',' + Y(p[3]).toFixed(1)).join(' ')}" fill="var(--lk)" opacity=".13"/><polyline points="${P.map(p => p[0].toFixed(1) + ',' + Y(p[2]).toFixed(1)).join(' ')}" fill="none" stroke="var(--lk)" stroke-width="2" stroke-dasharray="6 4"/><line x1="${X1}" x2="${X1}" y1="${T}" y2="${Ht - B}" stroke="var(--mut)" stroke-dasharray="2 3"/>`;
      let px = X1 + (mini ? 34 : 64); for (const c of fc) { const x = XF(c.h), e = c === fc[fc.length - 1]; if (e ? x - px > 20 : x - px > 0 && W - R - x > 58) { s += `<text class="ax" x="${x.toFixed(1)}" y="${Ht - 6}" text-anchor="${e ? 'end' : 'middle'}">+${h(c.h)} h</text>`; px = x + 40; } }
    }
    const far = t1 - t0 > 2 * 864e5, at = t => (far ? day(t) + ' ' : '') + clock(t, t1 - t0 < 36e5);
    s += `<text class="ax" x="${A}" y="${Ht - 6}">${at(t0)}</text><text class="ax" x="${X1}" y="${Ht - 6}" text-anchor="${fc.length ? 'middle' : 'end'}">${at(t1)}</text>`;
    if (!mini) s += pts.filter(p => p.v != null).map(p => `<circle class="nhp" cx="${X(p.t).toFixed(1)}" cy="${Y(p.v).toFixed(1)}" r="7" fill="transparent"><title>${N.stamp(p.t)}: ${n(p.v, dp)} ${esc(u)}</title></circle>`).join('');
    return `<svg viewBox="0 0 ${W} ${Ht}" width="100%" height="${Ht}" role="img" aria-label="${esc(l)} from ${N.stamp(t0)} to ${N.stamp(t1)}">${s}</svg>`;
  }

  /* ---------- tab: Parts ---------- */
  const more = h => (h ? `<details class="xtra"><summary>More numbers</summary>${h}</details>` : '');
  const calm = x => x.st === 'ok' && !(x.rank > 0) && x.time && x.time.lifeText;   /* a healthy part: one line, the rest a tap away */
  N.parts = function (m, ring, chip) {
    const past = m.st === 'nd', row = past && m.saved ? m.saved.row : m.row, p = forecast(m), cfg = Rig.rules;
    return cond(m).map(x => `<article class="cc ${x.st} npt" id="pt-${x.key}"><div class="cch">${ring(x.h, x.st, 48)}<div><h3>${PN[x.key]}</h3><span class="rsk ${x.st}">${past && p ? 'Saved forecast' : x.st === 'nd' ? 'No forecast yet' : 'Condition score of 100'}</span></div>${chip(x.st)}</div>
      ${p && (x.c || x.time) ? (calm(x) ? `<p class="krl"><span>Est. remaining life</span><b>${x.time.lifeText}</b></p>` : H.render(x.time, x.c, x.rank, past, x.key)) : `<p class="mut sm">${esc(waiting(m))}</p>`}${row && cfg ? more((p && calm(x) ? H.render(x.time, x.c, x.rank, past, x.key) : '') + H.why(x.key, row, cfg, past) + (p ? H.guidance(p, row, x.key, past, m.bundle.history) : '')) : ''}</article>`).join('');
  };

  /* A push from the cloud when new readings are in; the page then asks for them. Without it the usual refresh goes on. */
  N.listen = function (tell) {
    const again = s => setTimeout(go, s * 1000);
    async function go() {
      if (document.hidden) return again(30);
      try {
        const r = await fetch('/api/data?kind=socket', { cache: 'no-store' }), d = r.ok ? await r.json() : {};
        if (!d.url) return again(60);
        const ws = new WebSocket(d.url); ws.onmessage = tell; ws.onclose = () => again(15);
      } catch (e) { again(30); }
    }
    go();
  };
})();
