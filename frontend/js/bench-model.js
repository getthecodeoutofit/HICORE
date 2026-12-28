/* The lab rig's physics and model (rig-v5), ported line by line from cloud/lambdas/rig/rig_physics.py and rig_model.py.
   The dashboard's Simulated mode runs a simulated rig through these same rules in the browser, and the Connect board
   page uses the physics for its "(calculated)" and "(synthesised)" values. Keep this file in step with the Python:
   tools/rig_parity.mjs feeds both the same frames and checks they grade them the same. flow-site/js/rig-model.js is a
   copy made by tools/sync_rig.sh. */
(function (root) {
  'use strict';
  /* ---------------------------------------------------------------- physics (rig_physics.py) */
  const P = { G: 9.80665, H0: 5.0, QFREE: 10.0, Z0: 0.10, PUMP_BELOW: 0.11, TANK_FULL: 0.060, SUCT_K: 0.002, AIR_PTS: 40.0, TURBID_PCT: 10.0 };
  P.rho = t => 1000.0 - 0.0178 * Math.pow(Math.abs(t - 4.0), 1.7);
  P.visc = t => 0.02939 * Math.exp(507.88 / (t + 273.15 - 149.3));
  P.airShare = (flick, flick0) => Math.min(0.5, Math.max(0.0, (flick - flick0) / P.AIR_PTS));
  /* Synthesised pump pressures: [inlet bar g, outlet bar g, pump head m], or null. */
  P.pressure = (duty, q, level, t, flick, flick0) => {
    if (duty == null || q == null || duty <= 0) return null;
    const s = duty / 100, T = t == null ? 25 : t, lv = level == null ? 85 : level;
    const a = flick != null && flick0 != null ? P.airShare(flick, flick0) : 0;
    const head = Math.max(0, P.H0 * s * s - (P.H0 / (P.QFREE * P.QFREE)) * q * q) * (1 - a);
    const hIn = P.PUMP_BELOW + Math.max(0, lv) / 100 * P.TANK_FULL - P.SUCT_K * q * q;
    const r = P.rho(T), pIn = r * P.G * hIn / 1e5;
    return [pIn, pIn + r * P.G * head / 1e5, head];
  };
  P.loopK = (duty, q) => { const s = duty / 100; return q <= 0.05 ? 0.05 : Math.max(0.005, (P.H0 * s * s - P.Z0) / (q * q) - P.H0 / (P.QFREE * P.QFREE)); };
  P.flowAt = (duty, k, t = 25, air = 0) => {
    const s = duty / 100, kt = k * Math.pow(P.visc(t) / P.visc(25), 0.25), lift = P.H0 * s * s * (1 - air) - P.Z0;
    return lift <= 0 ? 0 : Math.sqrt(lift / ((P.H0 / (P.QFREE * P.QFREE)) * (1 - air) + kt)) * (1 - air);
  };
  P.vibAt = duty => 0.25 + 1.4 * Math.pow(duty / 100, 1.5);

  /* A simulated rig (rig_physics.Synth): one fault, or several at once; sev 0..1 (1 = where the part would fail). */
  function rng(seed) {
    let a = (seed >>> 0) || 1, spare = null;
    const u = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const gauss = (mu, sd) => {
      if (spare !== null) { const z = spare; spare = null; return mu + sd * z; }
      let x = 0; while (x === 0) x = u();
      const y = u(), r = Math.sqrt(-2 * Math.log(x)); spare = r * Math.sin(2 * Math.PI * y); return mu + sd * r * Math.cos(2 * Math.PI * y);
    };
    return { u, gauss };
  }
  class Synth {
    constructor(o = {}) {
      this.r = rng(o.seed || 1);
      this.duty = o.duty || 70; this.t0 = o.t != null ? o.t : 26; this.level0 = o.level != null ? o.level : 85; this.flick0 = o.flick != null ? o.flick : 0.6;
      this.k = o.q ? P.loopK(this.duty, o.q) : 0.211; this.v0 = o.vib || P.vibAt(this.duty);
      this.n = o.noise || { q: 0.015, v: 0.04, l: 0.8, u: 0.3, k: 0.2, t: 0.05 };
    }
    /* kind: a fault's name with sev, or several at once as {name: severity} */
    frame(kind = null, sev = 0, duty = null) {
      const g = this.r.gauss, n = this.n; duty = duty == null ? this.duty : duty;
      const s = kind && typeof kind === 'object' ? c => kind[c] || 0 : c => (kind === c ? sev : 0);
      const t = this.t0 + 25 * s('heat'), k = this.k * (1 + 6 * s('restriction')), level = this.level0 - 55 * s('low_level');
      let air = 0.45 * s('aeration');
      if (level < 25) air = Math.max(air, (25 - level) / 60);
      const q = P.flowAt(duty, k, t, air) * (1 - 0.08 * s('pump'));
      const v = this.v0 * Math.pow(duty / this.duty, 1.5) * (1 + 2.2 * s('pump') + 0.6 * air);
      const u = 40 * s('contam'), fk = this.flick0 + P.AIR_PTS * air + 1.5 * s('contam');
      const rd = (x, d) => Math.round(x * 10 ** d) / 10 ** d;
      const f = { state: 'running', rig_pump_duty_pct: rd(duty, 1), oil_flow_lpm: rd(Math.max(0, q * g(1, n.q)), 3),
        pump_vibration_rms_mm_s: rd(Math.max(0.02, v * g(1, n.v)), 3), oil_level_pct: rd(Math.min(100, Math.max(0, level + g(0, n.l))), 1),
        rig_turbidity_pct: rd(u + g(0, n.u), 2), rig_flicker_pct: rd(Math.max(0, fk + Math.abs(g(0, n.k)) * (1 + 4 * air)), 2), oil_temperature_c: rd(t + g(0, n.t), 2) };
      const p = P.pressure(f.rig_pump_duty_pct, f.oil_flow_lpm, f.oil_level_pct, f.oil_temperature_c, f.rig_flicker_pct, this.flick0);
      f.pump_inlet_pressure_bar_g = rd(p[0], 5); f.pump_outlet_pressure_bar_g = rd(p[1], 5);
      return f;
    }
  }

  /* ---------------------------------------------------------------- model (rig_model.py) */
  const M = { T_TYP: 26, MODEL: 'rig-v5', SIDE: 1.4, ALSO_S: 10, LEARN_S: 300, BAND_S: 150, SETTLE_S: 15, FRAME_S: 5, KEEP: 240,
    T_HOT: 45, T_ROOM: 38, DRIFT_C_MIN: 1, REST_S: 300, RISE_S: 60 };
  const PRACTICE = { restriction: 'rig_knob_restriction_pct', pump: 'rig_knob_wear_pct' };      /* fault: the knob that practises it */
  const SIG = { q: ['oil_flow_lpm', 'L/min', 2, 'flow'], p: ['pump_outlet_pressure_bar_g', 'kPa', 2, 'outlet pressure (synthesised)'],
    v: ['pump_vibration_rms_mm_s', 'mm/s', 2, 'pump vibration'], l: ['oil_level_pct', '%', 0, 'tank level'], u: ['rig_turbidity_pct', '%', 1, 'turbidity'],
    k: ['rig_flicker_pct', '%', 1, 'bubble flicker'], t: ['oil_temperature_c', '°C', 1, 'water temperature'] };
  const FLOOR = { q: 0.02, p: 0.03, v: 0.06, l: 1.5, u: 0.8, k: 0.5, t: 0.3 };
  const STEP = { q: 0.10, p: 0.15, v: 0.40, l: 8.0, k: 3.0, t: 5.0 };
  const FEATS = ['q', 'p', 'v', 'l', 'u', 'k', 't'];
  const INFO = {
    heat: ['Running hot', 'The water has warmed faster than the pump warms it by itself, or it is above 45 °C.', 'Pump overheating: seals harden and the pump wears faster. In a hydraulic system, oil this hot thins and leaks inside the pump.', 'heat'],
    restriction: ['Restriction in the line', 'Less flow at the same pump setting: the outlet line is pinched or a filter is clogging. If the line is clear, the pump itself is weak; without a pressure sensor the two look alike.', 'A blocked line: the pump works against rising pressure, overheats and starves.', 'filter'],
    aeration: ['Air in the pump', "Bubbles flicker the laser and the flow drops with the pressure: air is being drawn into the pump (a pinched suction hose or a splashing return).", "Cavitation damage: bubbles collapse on the pump's impeller and pit it; the flow turns unstable.", 'cav'],
    contam: ['Dirty water', "The water is turbid: the laser's light is being blocked by particles.", 'A clogged filter and abrasive wear inside the pump.', 'contam'],
    low_level: ['Low water', 'The tank level has dropped below its normal.', 'The pump drawing air, then running dry.', 'cav'],
    pump: ['Pump shaking', 'The pump vibrates much more than normal at this setting.', 'Bearing failure or the pump working loose from its mount.', 'pump']
  };
  const num = v => typeof v === 'number' && Number.isFinite(v);
  const median = xs => { const s = xs.slice().sort((a, b) => a - b), n = s.length; return n % 2 ? s[(n - 1) / 2] : 0.5 * (s[n / 2 - 1] + s[n / 2]); };
  const band = duty => String(Math.floor(duty / 10 + 0.5) * 10);
  const tsec = s => Date.parse(s) / 1000;
  const newState = () => ({ v: 5, tref: null, rest: 0, cursor: '', prev: null, hours: 0, learn_s: 0, learned: false, run_since: null, learn: {}, base: {}, trained: null,
    open: {}, episodes: [], events: [], recent: [], last: null, now: null, cal: null, rise: 0 });
  /* A sensor was calibrated again on the board: a normal learned with the old calibration no longer means anything. */
  function recalibrated(st, ts) {
    const fresh = newState();
    for (const k of ['tref', 'learn_s', 'learned', 'run_since', 'learn', 'base', 'trained', 'open', 'recent', 'rise']) st[k] = fresh[k];
    delete st.late;
    st.events.push({ kind: 'calibrated', start: ts });
  }
  /* {fault: knob position in %} for the practice knobs that are turned up. */
  const practice = f => Object.fromEntries(Object.entries(PRACTICE).filter(([, k]) => num(f[k]) && f[k] > 0).map(([c, k]) => [c, f[k]]));

  function values(f, flick0) {
    const g = k => (num(f[k]) ? f[k] : null);
    const x = { q: g('oil_flow_lpm'), v: g('pump_vibration_rms_mm_s'), l: g('oil_level_pct'), u: g('rig_turbidity_pct'), k: g('rig_flicker_pct'), t: g('oil_temperature_c'), d: g('rig_pump_duty_pct') };
    let po = null;      /* always synthesised here: the reading and its normal must use the same pump curve */
    if (x.d && x.q != null) { const pr = P.pressure(x.d, x.q, x.l, x.t, x.k, flick0 != null ? flick0 : x.k); po = pr ? pr[1] : null; }
    x.p = po != null ? po * 100 : null;
    return x;
  }
  function fit(rows) {
    const out = {};
    for (const k of FEATS) {
      const xs = rows.map(r => r[k]).filter(v => v != null);
      if (xs.length >= 6) { const m = median(xs); out[k] = [m, 1.4826 * median(xs.map(x => Math.abs(x - m)))]; }
    }
    return out;
  }
  function normalAt(st, duty, t) {
    if (!Object.keys(st.base).length || !num(duty) || duty <= 0) return null;
    const bk = band(duty), src = st.base[bk] ? bk : Object.keys(st.base).reduce((a, b) => (Math.abs(+b - duty) < Math.abs(+a - duty) ? b : a));
    const b = st.base[src], db = b._d ? b._d[0] : +src;
    const tb = b.t ? b.t[0] : M.T_TYP; if (t == null) t = tb;      /* a reading this rig has never given has no normal: null, not judged */
    let qn = null;
    if (b.q) { const kk = P.loopK(db, b.q[0]), q0 = P.flowAt(db, kk, tb); qn = b.q[0] * (q0 > 0 ? P.flowAt(duty, kk, t) / q0 : 1); }
    const nm = { q: qn, t: b.t ? Math.min(M.T_HOT - STEP.t, st.tref == null ? tb : st.tref) : null, band: bk, scaled: src !== bk, from: src };
    for (const k of ['l', 'u', 'k']) nm[k] = b[k] ? b[k][0] : null;
    nm.v = b.v ? b.v[0] * Math.pow(duty / db, 1.5) : null;
    const pr = qn == null ? null : P.pressure(duty, qn, nm.l, t, nm.k, nm.k); nm.p = pr ? pr[1] * 100 : null;
    nm.sd = {};
    for (const k of FEATS) {
      const s = b[k] ? b[k][1] : 0;
      if (k === 'q' || k === 'p' || k === 'v') { const ref = b[k] && b[k][0] ? b[k][0] : 1; nm.sd[k] = Math.max(FLOOR[k], s / ref); } else nm.sd[k] = Math.max(FLOOR[k], s);
    }
    return nm;
  }
  function deviations(x, nm) {
    const d = {}, off = [], sd = nm.sd;
    for (const k of FEATS) {
      const v = x[k], n = nm[k];
      d[k] = v == null || n == null ? 0 : (k === 'q' || k === 'p' || k === 'v') ? (v - n) / Math.max(Math.abs(n), 0.05) : v - n;
    }
    if (x.q != null && Math.abs(d.q) >= Math.max(STEP.q, 4 * sd.q)) off.push('q');
    if (x.p != null && Math.abs(d.p) >= Math.max(STEP.p, 4 * sd.p)) off.push('p');
    if (x.v != null && d.v >= Math.max(STEP.v, 4 * sd.v)) off.push('v');
    if (x.l != null && -d.l >= Math.max(STEP.l, 4 * sd.l)) off.push('l');
    if (x.u != null && x.u >= P.TURBID_PCT && d.u >= 4 * sd.u) off.push('u');
    if (x.k != null && d.k >= Math.max(STEP.k, 4 * sd.k)) off.push('k');
    if (x.t != null && d.t >= Math.max(STEP.t, 6 * sd.t)) off.push('t');
    return [d, off];
  }
  function severity(cls, d, x) {
    const s = { heat: d.t / 20, restriction: Math.max(-d.q / 0.5, d.p / 1.0), aeration: Math.max(d.k / 15, -d.q / 0.5),
      contam: (x.u || 0) / 40, low_level: -d.l / 50, pump: d.v / 2 }[cls] || 0;
    return Math.min(1.5, Math.max(0, s));
  }
  function probabilities(tr, d) {
    const xs = FEATS.map(k => d[k]), lp = tr.classes.map((c, ci) => {
      let s = Math.log(tr.prior[ci]);
      xs.forEach((xv, i) => { const m = tr.mean[ci][i], v = tr['var'][ci][i]; s += -0.5 * Math.log(2 * Math.PI * v) - (xv - m) ** 2 / (2 * v); });
      return s;
    });
    const mx = Math.max(...lp), ex = lp.map(a => Math.exp(a - mx)), z = ex.reduce((a, b) => a + b, 0);
    return Object.fromEntries(tr.classes.map((c, i) => [c, ex[i] / z]));
  }
  function classify(tr, d) {
    if (!tr) return [null, 0];
    const p = probabilities(tr, d), c = Object.keys(p).reduce((a, b) => (p[b] > p[a] ? b : a));
    return [c, p[c]];
  }
  /* The faults that are there together, each with the deviations it causes itself: from the readings only one fault can
     move, to those that also move as a side effect of another. */
  const OWN = { heat: ['t'], restriction: ['q', 'p'], aeration: ['k'], contam: ['u'], low_level: ['l'], pump: ['v'] };
  function split(st, x, nm, d, off) {
    const sd = nm.sd, out = [], lim = k => Math.max(STEP[k], 4 * sd[k]), n = k => nm[k] != null && x[k] != null;
    const b = st.base[nm.from], duty = x.d, t = x.t != null ? x.t : b.t ? b.t[0] : M.T_TYP;
    const kk = b.q ? P.loopK(b._d ? b._d[0] : +nm.from, b.q[0]) : null;
    const flow = (air, wear = 0) => {      /* the share of the normal flow that is left */
      if (kk == null) return 1;
      const q0 = P.flowAt(duty, kk, t);
      return q0 > 0 ? P.flowAt(duty, kk, t, Math.min(0.6, air)) * (1 - wear) / q0 : 1;
    };
    const add = (cls, own) => {
      const v = Object.assign(Object.fromEntries(FEATS.map(k => [k, 0])), own);
      if (nm.p && nm.q != null && cls !== 'heat') {
        const pr = P.pressure(duty, nm.q * (1 + v.q), nm.l == null ? null : nm.l + v.l, t, nm.k == null ? null : nm.k + v.k, nm.k);
        v.p = pr ? pr[1] * 100 / nm.p - 1 : 0;
      }
      out.push([cls, v]);
    };
    if (off.includes('t')) add('heat', { t: d.t });
    let airL = 0, dirt = 0;
    if (off.includes('l')) { airL = Math.max(0, (25 - x.l) / 60); add('low_level', { l: d.l, k: P.AIR_PTS * airL, q: flow(airL) - 1, v: 0.6 * airL }); }      /* low water: the pump draws air by itself */
    if (off.includes('u') && x.u - Math.max(0, d.k) >= P.TURBID_PCT) { dirt = 1.5 * x.u / 40; add('contam', { u: d.u, k: dirt }); }                          /* bubbles dim the light a little too */
    if (n('k') && d.k - M.SIDE * (P.AIR_PTS * airL + dirt) >= lim('k')) {
      const dk = d.k - P.AIR_PTS * airL - dirt, a = Math.min(0.5, dk / P.AIR_PTS);
      add('aeration', { k: dk, q: flow(a) - 1, v: 0.6 * a });
    }
    const air = Math.min(0.5, Math.max(0, d.k - dirt) / P.AIR_PTS);      /* all the air in the pump, whatever let it in */
    let wear = 0;
    if (n('v') && d.v - M.SIDE * 0.6 * air >= lim('v')) { wear = 0.08 * Math.min(1, (d.v - 0.6 * air) / 2.2); add('pump', { v: d.v - 0.6 * air, q: -wear }); }
    if (n('q') && off.includes('q') && d.q < 0) {
      const left = 1 + d.q;
      if (1 - left / Math.max(0.05, flow(M.SIDE * air, M.SIDE * wear)) >= lim('q') * (air > 0.02 ? 1.5 : 1)) add('restriction', { q: left / Math.max(0.05, flow(air, wear)) - 1 });
    }
    return out;
  }
  /* The faults in one frame: [class, probability, severity, readings that show it]. One: the classifier names it from the
     whole pattern. Several: each is recognised from what is left once the others' effects are taken off. */
  function found(st, x, nm, d, off) {
    const parts = [];
    if (st.trained) for (const [cls, own] of split(st, x, nm, d, off)) {
      const p = probabilities(st.trained, own)[cls];
      if (p >= 0.5) parts.push([cls, p, severity(cls, own, x), OWN[cls].filter(k => off.includes(k))]);
    }
    if (parts.length > 1) return parts;
    let [cls, conf] = classify(st.trained, d);
    if (cls === 'contam' && !off.includes('u') && (off.includes('k') || off.includes('q'))) cls = 'aeration';
    return [[cls, conf, severity(cls, d, x), off.slice()]];
  }
  function learn(st, x, bk, dt) {
    const L = st.learn[bk] || (st.learn[bk] = { s: 0, rows: [], d: [] });
    L.s += dt; L.rows.push(Object.fromEntries(FEATS.map(k => [k, x[k]]))); L.d.push(x.d);
    if (L.rows.length > M.KEEP) { L.rows.splice(0, L.rows.length - M.KEEP); L.d.splice(0, L.d.length - M.KEEP); }
    if (L.s >= M.BAND_S && L.rows.length >= 12 && !st.base[bk]) { const b = fit(L.rows); b._d = [median(L.d)]; st.base[bk] = b; return true; }
    return false;
  }
  /* A sensor wired up after the learning: its normal is learned from its first quiet frames, then it is judged too. */
  function late(st, x, bk) {
    const b = st.base[bk]; if (!b) return;
    for (const k of FEATS) if (!b[k] && x[k] != null) {
      const L = (st.late = st.late || {}), v = ((L[bk] = L[bk] || {})[k] = L[bk][k] || []);
      v.push({ [k]: x[k] });
      if (v.length >= M.BAND_S / M.FRAME_S) { b[k] = fit(v)[k]; delete L[bk][k]; }
    }
  }
  /* Faults that were open and aren't in this frame: 20 s without one closes its episode. */
  function quiet(st, dt, ts, still = []) {
    for (const cls of Object.keys(st.open)) {
      if (still.includes(cls)) continue;
      const op = st.open[cls]; op.quiet += dt;
      if (op.quiet < 20) continue;
      if (op.secs >= 10 || op.peak >= 0.5) {
        st.episodes.push({ start: op.start, end: op.end || ts, secs: Math.round(op.secs), cls, peak: op.peak, at_h: op.at_h, signals: Object.keys(op.worst).sort(), practice: !!op.practice });
        if (st.episodes.length > 100) st.episodes.shift();
      }
      delete st.open[cls];
      const left = Object.values(st.open);
      if (left.length && !left.some(o => o.named)) left[0].named = true;      /* the first one is gone: the next takes its place */
    }
  }
  /* Feed frames, oldest first. trained = classifier parameters (the cloud trains its own; the browser uses
     js/rig-trained.js, made by tools/train_rig_model.py). */
  function step(st, frames, trained) {
    for (const f of frames) {
      const ts = f.ts;
      if (typeof ts !== 'string' || ts <= st.cursor) continue;
      const t = tsec(ts), gap = st.prev == null ? 0 : t - st.prev, dt = st.prev == null ? M.FRAME_S : Math.min(30, Math.max(1, gap));
      st.prev = t; st.cursor = ts; st.now = ts;
      if (num(f.rig_cal_id)) { if (st.cal != null && f.rig_cal_id !== st.cal) recalibrated(st, ts); st.cal = f.rig_cal_id; }
      const pr = practice(f), prOn = Object.keys(pr).length > 0;
      const state = f.state;
      st.rest = state === 'running' && gap < M.REST_S && st.rest < M.REST_S ? 0 : st.rest + Math.max(0, gap);
      if (state === 'running' && st.rest >= M.REST_S) { st.tref = null; st.rest = 0; }      /* a new session: the water starts at the day's temperature */
      let x = values(f, null);
      st.last = Object.assign({ ts, state, op_hours: f.op_hours, pr }, Object.fromEntries(FEATS.concat('d').map(k => [k, x[k]])));
      if (state === 'guard_stop') {
        const e = st.events[st.events.length - 1];
        if (!e || e.kind !== 'dry_run' || e.end) st.events.push({ kind: 'dry_run', start: ts, at_h: st.hours });
        st.run_since = null; continue;
      }
      { const e = st.events[st.events.length - 1]; if (e && e.kind === 'dry_run' && !e.end) e.end = ts; }
      if (state !== 'running' || !x.d) { st.run_since = null; quiet(st, dt, ts); continue; }
      if (st.run_since == null) st.run_since = t;
      st.hours += dt / 3600;
      if (t - st.run_since < M.SETTLE_S) continue;
      const bk = band(x.d);
      if (!st.learned) {
        if (prOn) continue;                                     /* never learn a normal from a practice fault */
        learn(st, x, bk, dt); st.learn_s += dt;
        if (st.learn_s >= M.LEARN_S && Object.keys(st.base).length) { st.learned = true; st.trained = trained || null; }
        continue;
      }
      if (!st.trained) st.trained = trained || null;
      const nm0 = normalAt(st, x.d);
      if (nm0 && nm0.k != null) { x = values(f, nm0.k); st.last.p = x.p; }      /* the page shows the pressure that is judged, bubbles counted */
      if (st.tref == null && x.t != null && x.t <= M.T_ROOM) st.tref = x.t;
      const nm = normalAt(st, x.d, x.t); if (!nm) continue;
      const [d, off] = deviations(x, nm);
      if (st.tref != null && x.t != null && !off.includes('t')) { const lim = M.DRIFT_C_MIN * dt / 60; st.tref = Math.round((st.tref + Math.max(-lim, Math.min(lim, x.t - st.tref))) * 1000) / 1000; }   /* follow slow warming and cooling */
      const now = off.length ? found(st, x, nm, d, off) : [], first = now.reduce((a, b) => (!a || b[2] > a[2] ? b : a), null);
      if (!off.length && !prOn && x.l != null && nm.l != null && d.l >= Math.max(3, 2 * nm.sd.l)) {      /* topped up? */
        st.rise = (st.rise || 0) + dt;
        if (st.rise >= M.RISE_S) { for (const b of Object.values(st.base)) if (b.l) b.l[0] = x.l; st.rise = 0; st.events.push({ kind: 'refilled', start: ts, level: Math.round(x.l) }); }
      } else st.rise = 0;
      if (!st.base[bk] && !Object.keys(st.open).length && !off.length && !prOn && learn(st, x, bk, dt)) st.events.push({ kind: 'learned_band', start: ts, band: bk });
      st.recent.push(Object.assign({ ts, d: x.d, n: Object.fromEntries(FEATS.map(k => [k, nm[k]])), off, c: first && first[0], s: first ? first[2] : 0 }, now.length > 1 ? { cs: now.map(e => e[0]) } : null, Object.fromEntries(FEATS.map(k => [k, x[k]]))));
      if (st.recent.length > 120) st.recent.shift();
      for (const [c, conf, s, shownBy] of now) {
        let op = st.open[c];                                    /* a fault beside another one is named once it has lasted ALSO_S */
        if (!op) op = st.open[c] = { start: ts, secs: 0, peak: 0, sev: [], worst: {}, at_h: st.hours, quiet: 0, named: !Object.keys(st.open).length };
        op.quiet = 0; op.secs += dt; op.end = ts; op.conf = conf;
        op.named = op.named || op.secs >= M.ALSO_S;
        op.peak = Math.max(op.peak, s);
        op.sev.push([t, s]); if (op.sev.length > 24) op.sev.shift();
        for (const k of shownBy) { const w = op.worst[k]; if (!w || Math.abs(d[k]) > Math.abs(w[3])) op.worst[k] = [x[k], nm[k], ts, d[k]]; }
        if (c in pr) op.practice = true;
      }
      quiet(st, dt, ts, now.map(e => e[0]));
      if (!off.length && !prOn) late(st, x, bk);
    }
  }
  function eta(hist) {
    if (!hist || !hist.length) return null;
    const tEnd = hist[hist.length - 1][0], pts = hist.filter(([t]) => tEnd - t <= 90), now = pts[pts.length - 1][1];
    if (now >= 1) return 0;
    if (pts.length < 4 || pts[pts.length - 1][0] - pts[0][0] < 15) return null;
    const mt = pts.reduce((a, p) => a + p[0], 0) / pts.length, ms = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    const den = pts.reduce((a, p) => a + (p[0] - mt) ** 2, 0), slope = den ? pts.reduce((a, p) => a + (p[0] - mt) * (p[1] - ms), 0) / den : 0;
    return slope <= 0.0005 ? null : Math.round((1 - now) / slope);
  }
  const mins = s => (s < 90 ? `${Math.round(s)} s` : `${Math.round(s / 60)} min`);
  const STAGES = ['watch', 'plan', 'act'];
  /* 0 watch, 1 plan, 2 act for one open fault. It never steps back down while the fault lasts. */
  function gradeOf(op) {
    const sev = op.sev[op.sev.length - 1][1], secs = op.secs, et = eta(op.sev);
    const g = (secs >= 45 && (sev >= 0.35 || (et != null && et <= 300))) || (secs >= 15 && sev >= 0.9) ? 2 : secs >= 20 || sev >= 0.5 ? 1 : 0;
    op.g = Math.max(g, op.g || 0);
    return [op.g, sev, et];
  }
  /* Every fault that is named right now, the most urgent first. */
  function faultsOf(st, again) {
    return Object.entries(st.open).filter(([, op]) => op.named && op.sev.length).map(([c, op]) => {
      const [g, sev, et] = gradeOf(op), info = INFO[c];
      return { cls: c, label: info[0], anomaly: info[1], next: info[2], sev, eta_s: et, conf: op.conf, secs: Math.round(op.secs), since: op.start, repeats: again[c] || 0, stage: STAGES[g], practice: !!op.practice };
    }).sort((a, b) => STAGES.indexOf(b.stage) - STAGES.indexOf(a.stage) || Math.round(st.open[b.cls].peak * 10) - Math.round(st.open[a.cls].peak * 10) || (a.since < b.since ? -1 : a.since > b.since ? 1 : 0));
  }
  function assess(st) {
    const last = st.last || {}, learning = !st.learned;
    const nm = !learning && last.d ? normalAt(st, last.d, last.t) : null;
    const e0 = st.events[st.events.length - 1], dry = !!(e0 && e0.kind === 'dry_run' && !e0.end);
    const nowT = st.now ? tsec(st.now) : 0, recentEps = st.episodes.filter(e => !e.practice && nowT - tsec(e.end) <= 1800), again = {};
    recentEps.forEach(e => { again[e.cls] = (again[e.cls] || 0) + 1; });
    const repeat = Object.keys(again).find(c => again[c] >= 3 && again[c] === Math.max(...Object.values(again))) || null;
    const faults = learning || dry ? [] : faultsOf(st, again), top = faults[0] || null, op = top && st.open[top.cls];      /* the most urgent one leads */
    const cls = top && top.cls, sev = top ? top.sev : 0;
    let cond, stage;
    if (learning) [cond, stage] = ['ok', 'learning'];
    else if (dry) [cond, stage] = ['act', 'act'];
    else if (top) [cond, stage] = [top.stage === 'watch' ? 'ok' : top.stage, top.stage];
    else if (repeat) [cond, stage] = ['plan', 'plan'];
    else [cond, stage] = ['ok', 'ok'];
    let health = { ok: 96 - 4 * recentEps.length, watch: 82 - 20 * sev, plan: 69 - 30 * sev, act: 39 - 30 * Math.min(1, sev) }[stage];
    if (dry) health = 5;
    health -= 4 * Math.max(0, faults.length - 1);      /* every further fault costs a little more */
    const pcls = dry ? 'dry_run' : op ? cls : repeat, info = INFO[pcls];
    /* each fault's clearest reading first, then the rest */
    const by = faults.map(f => Object.entries(st.open[f.cls].worst).sort((a, b) => Math.abs(b[1][3]) / (STEP[b[0]] || 10) - Math.abs(a[1][3]) / (STEP[a[0]] || 10))), picked = [];
    for (let i = 0; i < Math.max(0, ...by.map(r => r.length)); i++) by.forEach(r => { if (r[i] && !picked.some(e => e[0] === r[i][0])) picked.push(r[i]); });
    const ev = picked.slice(0, 4).map(([k, w]) => ({
      field: SIG[k][0], name: SIG[k][3], value: w[0], normal: w[1], unit: SIG[k][1],
      change: k === 'q' || k === 'p' || k === 'v' ? `${w[3] >= 0 ? '+' : '−'}${Math.abs(Math.round(w[3] * 100))} %` : `${w[3] >= 0 ? '+' : '−'}${Math.abs(w[3]).toFixed(1)} ${SIG[k][1]}` }));
    let pred = null;
    if (dry) pred = { cls: 'dry_run', label: 'Dry run', anomaly: 'No flow for 5 seconds while the pump ran: the board stopped it.', next: 'A pump that runs dry overheats its seal within a minute.', sev: 1, eta_s: 0, conf: 1, secs: 0 };
    else if (top) pred = top;
    else if (info && repeat) pred = { cls: pcls, label: info[0], anomaly: info[1], next: info[2], sev: 0, eta_s: null, conf: null, secs: 0, since: null, repeats: again[pcls] || 0, stage, practice: false };
    return { condition: cond, stage, health: learning ? null : Math.round(Math.max(0, Math.min(100, health))), learning: learning ? { seconds_done: st.learn_s, seconds_needed: M.LEARN_S } : null,
      problem: cond !== 'ok' && (info || dry) ? (dry ? 'pump' : info[3]) : null, prediction: pred, faults: faults.length ? faults : pred ? [pred] : [],
      problems: (l => (l.length ? l : cond !== 'ok' && (info || dry) ? [dry ? 'pump' : info[3]] : []))([...new Set(faults.filter(f => f.stage !== 'watch').map(f => INFO[f.cls][3]))]).map(fault => ({ fault })), practice: Object.keys(last.pr || {}).length ? last.pr : null, evidence: ev, normal: nm, last, note: note(stage, st, pred, ev, faults) };
  }
  const COUNT = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'];
  function note(stage, st, pred, ev, faults = []) {
    if (stage === 'learning') return `Learning this rig's normal: ${mins(st.learn_s)} of ${mins(M.LEARN_S)} of pumping done. It judges nothing until then.`;
    if (pred && pred.cls === 'dry_run') return 'The pump stopped itself: no flow for 5 seconds while it ran (dry run, or a blocked or unplugged flow line).';
    if (!pred) return "Working normally: every reading is within this rig's learned normal for its pump setting.";
    const what = ev.slice(0, 2).map(e => `${e.name} ${+e.value.toFixed(SIG.q[2])} ${e.unit} against ${+e.normal.toFixed(2)} normal`).join(', ') + (pred.practice || faults.some(f => f.practice) ? '; practised with the rig’s knob, not a real fault' : '');
    const soon = pred.eta_s === 0 ? 'It is at the failure level now.' : pred.eta_s ? `At this rate it reaches failure in about ${mins(pred.eta_s)} of running.` : 'It is holding steady, not growing.';
    if (faults.length > 1) {
      const names = faults.map(f => f.label.toLowerCase());
      const lead = stage !== 'watch' ? `Most urgent: ${names[0]}. ${pred.next}` : `Watching them: ${mins(pred.secs)} so far.`;
      return `${COUNT[Math.min(names.length, 6)]} faults at once: ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} (${what}). ${lead} ${soon}`;
    }
    if (stage === 'watch') return `Anomaly: ${pred.label.toLowerCase()} (${what}). Watching it: ${mins(pred.secs)} so far.`;
    if (pred.secs) return `${pred.label} for ${mins(pred.secs)}: ${what}. Might happen soon: ${pred.next} ${soon}`;
    return `${pred.label} has come back ${pred.repeats} times in 30 minutes. Might happen soon: ${pred.next}`;
  }
  /* A state that has already learned a normal, from a rig's normal readings (the live rig's, or the default rig's). */
  function learnedFrom(n) {
    const st = newState(), d = n.duty || 70, bk = band(d), sd = n.sd || {};
    st.base[bk] = { _d: [d], q: [n.q, (sd.q || 0.015) * n.q], t: [n.t, sd.t || 0.05], l: [n.l, sd.l || 0.8], u: [n.u || 0, sd.u || 0.3],
      k: [n.k, sd.k || 0.2], v: [n.v, (sd.v || 0.04) * n.v], p: [0, 0] };
    st.learned = true; st.learn_s = M.LEARN_S;
    return st;
  }
  root.RigModel = { P, Synth, SIG, INFO, FEATS, M, newState, values, normalAt, deviations, classify, split, severity, step, assess, learnedFrom, band };
})(window.HC = window.HC || {});
