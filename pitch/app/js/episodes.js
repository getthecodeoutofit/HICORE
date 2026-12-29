/* HICORE unusual episodes: short spells when a reading leaves a machine's normal and comes back.
   A failing part rarely fails at once. Its readings go abnormal for a few operating minutes, return to normal, and
   the spells come back more often and last longer until they merge into a constant fault. HICORE watches how often
   they come back, not one bad reading. This file:
     1. gives each sample machine an episode history that fits its condition (HC.ep.history),
     2. runs the 10-day demo: a pump that fails on day 10, flagged about a week ahead (HC.ep.demo),
     3. judges an episode history the way the cloud's rig model does (HC.ep.assess),
     4. says it in one plain sentence (HC.ep.plain) and draws the dots on a machine page (HC.ep.dots).
   Days are operating days relative to today (0 = today, -1 = yesterday). An episode is
   { d: day, h0: start hour into that day's work, min: minutes, peak: worst reading against normal (1.8 = 80 % above),
     sig: [the readings that were off] }. Pure functions, no page access, so tests can run them in Node. */
(function () {
  'use strict';
  const HC = (typeof window !== 'undefined' ? (window.HC = window.HC || {}) : (globalThis.HC = globalThis.HC || {}));
  const EP = (HC.ep = {});

  const rng = seed => { let s = seed >>> 0; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; };
  const hash = str => String(str).split('').reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);

  /* What goes off for each problem, in the owner's words. */
  EP.SIG = {
    pump: ['Pump vibration', 'Pump case drain flow'], filter: ['Filter pressure drop'], contam: ['Particles in the oil'],
    heat: ['Oil temperature'], cav: ['Air in the oil', 'Suction at the pump inlet'], water: ['Water in the oil'], oil: ['Oil condition']
  };
  /* A day counts as "unusual most of the time" when half its operating minutes are inside episodes. */
  EP.MERGE = 0.5;

  /* Place n episodes in one working day without overlaps. */
  function place(r, d, hpd, durs, peak0, peak1, sig) {
    const out = [], span = hpd * 60;
    let free = span - durs.reduce((a, b) => a + b, 0);
    if (free < 0) free = 0;
    const gaps = durs.map(() => r()), gsum = gaps.reduce((a, b) => a + b, 0) + r() + 1e-9;
    let t = gaps.length ? 0 : 0;
    durs.forEach((m, i) => {
      t += free * gaps[i] / gsum;
      out.push({ d, h0: +(t / 60).toFixed(2), min: Math.round(m), peak: +(peak0 + (peak1 - peak0) * r()).toFixed(2), sig });
      t += m;
    });
    return out;
  }

  /* ---------- 1. Sample machines: a history that fits what the dashboard says about them ---------- */
  /* m: a sample machine (id, st, f, on = day its decline began on the 30-day chart, last = minutes since data, hpd).
     Healthy machines get one or two isolated spells in two weeks (normal life: a cold start, a heavy lift).
     A machine with a problem gets spells that start when its decline started and come back more and more often. */
  EP.history = function (m, hpd) {
    const r = rng(hash(m.id) ^ 0x51ed27), out = [];
    const days = 14, sig0 = ['Pump vibration'];
    if (m.st === 'ok' && m.watch) {                                         // short spells that keep turning up: watched, not yet planned for
      [-9, -6, -4, -1, 0].forEach((d, i) => out.push(...place(r, d, hpd, [6 + 1.6 * i + r() * 3], 1.25, 1.45, EP.SIG[m.watch])));
      return out;
    }
    if (m.st === 'ok' || !m.f || m.st === 'nd') {
      const n = m.st === 'nd' ? 0 : r() < 0.45 ? 1 : r() < 0.6 ? 2 : 0;
      for (let i = 0; i < n; i++) {
        const d = -1 - Math.floor(r() * (days - 2));
        out.push(...place(r, d, hpd, [6 + r() * 8], 1.25, 1.45, r() < 0.5 ? sig0 : ['Oil temperature']));
      }
      return out.sort((a, b) => a.d - b.d || a.h0 - b.h0);
    }
    const sig = EP.SIG[m.f] || sig0;
    const start = Math.max(-(days - 1), (m.on == null ? 15 : m.on) - 29);   // the chart's decline start, as a day from today
    const span = -start, endRate = m.st === 'act' ? 5 : 3;                 // spells a day by today
    for (let d = start; d <= 0; d++) {
      const k = span ? (d - start) / span : 1;
      const rate = 0.6 * Math.pow(endRate / 0.6, k);                        // grows by a steady factor each day
      const n = Math.max(0, Math.round(rate + (r() - 0.5) * 0.8)) - (d === start ? 0 : 0);
      if (!n) continue;
      const dur = Array.from({ length: n }, () => (9 + 25 * k) * (0.7 + 0.6 * r()));
      out.push(...place(r, d, hpd, dur, 1.35 + 0.4 * k, 1.6 + 0.9 * k, sig));
    }
    return out;
  };

  /* ---------- 2. Judging an episode history (the same rules as the cloud's rig model, per operating day) ---------- */
  /* Time runs in working days: day d covers [d, d + 1), today is day 0, so a spell starts at d + h0 / hpd.
     now: how far the work has got, 1 = the end of today (0.4 = 40 % through today). Windows slide with now, so a new
     day starting never makes the count drop. Returns the verdict and the numbers behind it:
       last3 / prev3  spells that started in the last 3 working days / the 3 before
       growth         how fast the unusual minutes a day grow (log per day, fitted over the last 5 days)
       uNow           unusual minutes a day now (fitted); uDay = actually in the last 24 working hours
       proj           [earliest, latest] working days until half the work day is unusual (the spells have merged) */
  EP.assess = function (eps, hpd, now) {
    now = now == null ? 1 : now;
    const dayMin = hpd * 60, t0 = e => e.d + e.h0 / hpd, t1 = e => t0(e) + e.min / dayMin;
    const seen = eps.filter(e => t0(e) <= now + 1e-9);
    const minsIn = (a, b) => seen.reduce((s, e) => s + Math.max(0, Math.min(b, t1(e), now) - Math.max(a, t0(e))) * dayMin, 0);
    const startsIn = (a, b) => seen.filter(e => t0(e) > a && t0(e) <= b).length;
    const last3 = startsIn(now - 3, now), prev3 = startsIn(now - 6, now - 3);
    const xs = [], ys = [];
    for (let i = 0; i < 5; i++) { xs.push(-i); ys.push(Math.log(minsIn(now - i - 1, now - i) + 5)); }
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
    let sxy = 0, sxx = 0; xs.forEach((x, i) => { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) * (x - mx); });
    const g = sxx ? sxy / sxx : 0, fitNow = my + g * (0 - mx), uNow = Math.max(0, Math.exp(fitNow) - 5);
    const target = Math.log(EP.MERGE * dayMin + 5), uDay = minsIn(now - 1, now);
    let proj = null;
    if (g > 0.12 && last3 >= 3) {
      const T = Math.max(0, (target - fitNow) / g);
      proj = [Math.max(0.5, +(0.75 * T).toFixed(1)), +(1.35 * T + 0.5).toFixed(1)];
    }
    const merged = uDay >= EP.MERGE * dayMin;
    const rising = last3 >= 3 && last3 > prev3;
    let cond = 'ok';
    if (merged || (proj && proj[1] <= 3.2)) cond = 'act';
    else if (rising || (proj && proj[1] <= 12)) cond = 'plan';
    const watch = cond === 'ok' && startsIn(now - 3, now) > 0;
    return { cond, watch, merged, last3, prev3, growth: +g.toFixed(3), uNow: Math.round(uNow), uDay: Math.round(uDay), proj, seen };
  };

  /* ---------- 3. The 10-day demo: a pump that fails on day 10 ---------- */
  /* Day 1 is normal. A first short spell on day 2 is only watched. From day 4 the spells repeat and grow, so HICORE
     plans a service about six days before the failure; by day 7 or 8 they last long enough to act on; on day 10 the
     pump runs unusual all the time (failed). Spell lengths in minutes, per day: */
  const PLAN = [[], [12], [14], [15, 19], [18, 21, 24], [20, 24, 27], [24, 28, 31, 35], [30, 34, 38, 41, 46, 50],
    [38, 42, 46, 50, 55, 60, 64, 70, 76], 'fail'];
  EP.DEMO_DAYS = PLAN.length;
  /* All of the demo's spells, day 1 = 9 days before the demo's "today" (day 10). */
  EP.demoEpisodes = function (hpd, seed) {
    const r = rng(seed || 77), out = [], n = PLAN.length;
    PLAN.forEach((p, i) => {
      const d = i - (n - 1);
      if (p === 'fail') { out.push({ d, h0: 1.4, min: Math.round((hpd - 1.4) * 60), peak: 2.9, sig: EP.SIG.pump, fail: true }); return; }
      const k = i / (n - 1);
      out.push(...place(r, d, hpd, p, 1.45 + 0.6 * k, 1.75 + 1.0 * k, EP.SIG.pump));
    });
    return out;
  };
  /* The demo at progress p (0 to 1): which day it is, the spells seen so far and HICORE's verdict.
     Days are shifted so the demo's current day is always "today" (day 0) on the charts. */
  EP.demo = function (p, hpd, seed) {
    const n = PLAN.length, all = EP.demoEpisodes(hpd, seed);
    const t = Math.max(0, Math.min(1, p)) * n;                      // working days played, 0..10
    const dayNo = Math.min(n, Math.floor(t) + 1);                   // 1..10
    const now = t - (dayNo - 1);                                    // how far through the current day, 0..1
    const shift = n - dayNo;                                        // the demo's current day becomes today (day 0)
    const eps = all.map(e => Object.assign({}, e, { d: e.d + shift })).filter(e => e.d <= 0 && e.d + e.h0 / hpd <= now + 1e-9);
    const a = EP.assess(eps, hpd, now);
    const fail = eps.find(e => e.fail);
    const failed = !!fail && now >= fail.h0 / hpd + 0.5 / hpd;      // half an hour into the constant fault
    return { day: dayNo, t, now, eps, a, failed };
  };

  /* When the demo first watches, plans and acts, and when the pump fails, as demo days: the same on every run. */
  const MS = {};
  EP.milestones = function (hpd, seed) {
    const key = hpd + '|' + seed; if (MS[key]) return MS[key];
    const out = {};
    for (let i = 0; i <= 600; i++) {
      const r = EP.demo(i / 600, hpd, seed), a = r.a;
      if (a.watch && !out.watch) out.watch = r.day;
      if ((a.cond === 'plan' || a.cond === 'act') && !out.plan) out.plan = r.day;
      if (a.cond === 'act' && !out.act) out.act = r.day;
      if (r.failed && !out.fail) out.fail = r.day;
    }
    return (MS[key] = out);
  };

  /* Health from the episodes: 96 when quiet, falling as unusual minutes grow, held inside its condition's band
     (healthy 70+, plan 40 to 69, act below 40) so the number and the words never disagree. */
  EP.health = function (a, hpd, top) {
    top = top || 96;                                                  // the machine's own health when nothing is wrong
    const share = Math.min(1, (a.uNow || 0) / (EP.MERGE * hpd * 60));
    let h = top - 44 * Math.sqrt(share) - 2.2 * Math.min(10, a.last3);
    if (a.merged) h = 12;
    const band = { ok: [70, Math.max(70, top)], plan: [40, 69], act: [5, 39] }[a.cond];
    return Math.round(Math.max(band[0], Math.min(band[1], h)));
  };

  const fmtDays = pr => { const lo = Math.floor(pr[0]), hi = Math.max(1, Math.ceil(pr[1])); return lo < 1 ? `${hi === 1 ? 'a day' : 'the next ' + hi + ' days'}` : lo === hi ? `${lo} days` : `${lo} to ${hi} days`; };
  EP.fmtDays = fmtDays;

  /* One plain sentence for the owner under the dots. a: EP.assess()'s verdict, or the cloud's own count. */
  EP.plain = function (a, ctx) {
    if (a.merged) return `The rough spells have joined up: it runs rough most of the time now.${ctx && ctx.failed ? ' The pump has failed.' : a.cond === 'act' ? ' Stop it and have it inspected.' : ''}`;
    if (!a.seen.length) return 'None in the last two weeks.';
    if (a.cond === 'ok') return a.watch ? 'One short spell, then back to normal. HICORE is watching whether it comes back.' : 'Earlier spells did not come back.';
    return `${a.last3} in the last 3 days, ${a.prev3} in the 3 before: they keep coming back${a.last3 > a.prev3 ? ', and last longer' : ''}.`;
  };

  const mins = n => (n < 90 ? `${n} minutes` : `${Math.floor(n / 60)} h ${String(Math.round(n % 60)).padStart(2, '0')} min`);
  /* Each dot is one rough spell, stacked on the day it happened; a bigger dot lasted longer, and one of more than an
     hour is drawn as tall as the hours it lasted (up to 6). The picture to read is the pile growing.
     Under the pile, if the site log has the day: a bar for how hard the work was (low, middle, high), amber when the
     operator noticed something, so a spell on a day of hard work can be told from one that wear explains.
     o: { eps, W, H, days, date(d) -> label, work(d) -> { l: 0..3, said, t } or null } */
  EP.dots = function (o) {
    const u = e => Math.max(1, Math.min(6, (e.min || 0) / 60)), days = o.days || 14, W = o.W, H = o.H, WK = o.work ? 27 : 0, B = 24 + WK, T = 6, x0 = -(days - 1), cw = W / days, esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const by = {}; o.eps.forEach(e => { if (e.d >= x0 && e.d <= 0) (by[e.d] = by[e.d] || []).push(e); });
    const most = Math.max(1, ...Object.values(by).map(a => a.reduce((t, e) => t + u(e), 0))), step = Math.min((H - T - B) / Math.max(most, 5), cw * 0.9, 30), rMax = step * 0.46;
    const r = e => rMax * (0.55 + 0.45 * Math.min(1, Math.sqrt((e.fail ? 90 : e.min) / 60))), sev = e => (e.fail || e.peak >= 2.2 ? 'act' : e.peak >= 1.5 ? 'plan' : 'nd');
    let s = `<line x1="0" x2="${W}" y1="${H - B + 0.5}" y2="${H - B + 0.5}" stroke="var(--line)"/>`;
    for (let d = x0; d <= 0; d++) {
      const x = (d - x0 + 0.5) * cw;
      let y = H - B - 1;                                            // where the pile has got to
      (by[d] || []).forEach(e => {
        const h = step * u(e), t = `<title>${esc(o.date(d))}: ${mins(e.min)}${e.fail ? ', failed' : ''}</title>`;
        s += u(e) > 1 ? `<rect class="epd ${sev(e)}" x="${(x - rMax).toFixed(1)}" y="${(y - h + step * 0.04).toFixed(1)}" width="${(2 * rMax).toFixed(1)}" height="${(h - step * 0.08).toFixed(1)}" rx="${rMax.toFixed(1)}">${t}</rect>`
          : `<circle class="epd ${sev(e)}" cx="${x.toFixed(1)}" cy="${(y - h / 2).toFixed(1)}" r="${r(e).toFixed(1)}">${t}</circle>`;
        y -= h;
      });
      const w = o.work && o.work(d);
      if (w) { const bw = Math.min(cw * 0.5, 15), bh = [2, 7, 13, 20][w.l]; s += `<rect class="epw${w.said ? ' said' : ''}" x="${(x - bw / 2).toFixed(1)}" y="${(H - 26 - bh).toFixed(1)}" width="${bw.toFixed(1)}" height="${bh}" rx="2"><title>${esc(o.date(d) || 'That day')}: ${esc(w.t)}</title></rect>`; }
      if (o.date(d) && (d === 0 || (d - x0) % (cw < 34 ? 4 : 3) === 0 && d < -1)) s += `<text class="ax" x="${d === 0 ? W - 2 : d === x0 ? 1 : x.toFixed(1)}" y="${H - 6}" text-anchor="${d === 0 ? 'end' : d === x0 ? 'start' : 'middle'}"${d === 0 ? ' font-weight="700"' : ''}>${esc(o.date(d))}</text>`;
    }
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="${esc(o.label || 'Rough spells')}">${s}</svg>`;
  };
})();
