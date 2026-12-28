/* HICORE reading history: one value a day for every reading of a machine over the last 30 days, its small chart, and a
   CSV (comma-separated values) file that opens in Excel.
   Sample machines: worked out from the same facts the rest of the page shows. A reading sits at its normal, with a
   little day-to-day wander, until the machine's problem starts (raw.on), then moves to today's value along the same
   curve as the machine's health. So the last day always equals the value on the page. It is marked "Sample" there.
   Cloud machines: the cloud keeps each day's average while digging (cloud/lambdas/ml/assess.py) and sends it with the
   machine's status. Pure functions, no page access. */
(function () {
  'use strict';
  const HC = (window.HC = window.HC || {}), RD = (HC.readings = {});
  RD.DAYS = 30;
  const rng = seed => { let s = seed >>> 0; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; };
  const hash = str => String(str).split('').reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
  /* How far the problem has got on each day, 0 = none, 1 = today's level: read off the health line, so the two agree. */
  function progress(m) {
    const hi = m.hi || [], n = RD.DAYS, a = hi.slice(-n), top = Math.max(...a.slice(0, 5), 1), now = a[a.length - 1];
    if (!m.f || !(m.st === 'act' || m.st === 'plan') || top - now < 3) return Array(n).fill(0);
    let p = 0; const out = a.map(v => { p = Math.max(p, Math.min(1, Math.max(0, (top - v) / (top - now) - 0.04) / 0.96)); return p; });
    out[out.length - 1] = 1; return out;
  }
  /* A cloud machine's days, lined up so that the last value is today (today = 'YYYY-MM-DD'); a silent day is null. */
  function cloudDays(m, now, today) {
    const d = m.rdDays, late = Math.round((Date.parse(today) - Date.parse(d.to)) / 864e5), out = {};
    if (!(late >= 0 && late < RD.DAYS)) return null;
    const of = f => { const a = d.v[f]; return a && Array.from({ length: RD.DAYS }, (_, i) => { const v = a[a.length - RD.DAYS + i + late]; return v == null ? null : v; }); };
    const minus = (a, b) => a && b && a.map((v, i) => (v == null || b[i] == null ? null : v - b[i]));
    for (const [k, , , , f] of HC.CH) {
      const a = k === 'dp' ? minus(of('filter_inlet_pressure_bar_g'), of('filter_outlet_pressure_bar_g')) : k === 'rise' ? minus(of('pump_outlet_pressure_bar_g'), of('pump_inlet_pressure_bar_g')) : of(f);
      if (a && now[k] && typeof now[k][1] === 'number' && a.some(v => v != null)) out[k] = a;
    }
    return Object.keys(out).length ? out : null;
  }
  /* { key: [30 daily values], ... } for the readings in now = { key: [value now, normal] }; null when there are none. */
  RD.history = function (m, now, today) {
    if (m.src !== 'sample') return m.rdDays ? cloudDays(m, now, today) : null;
    if (!m.hi) return null;
    const pr = progress(m), out = {};
    for (const k of Object.keys(now)) {
      const [v, n] = now[k]; if (typeof v !== 'number' || typeof n !== 'number') continue;
      const r = rng(hash(m.id + k)), wob = Math.max(Math.abs(n) * 0.022, 0.004);
      out[k] = pr.map((p, i) => (i === pr.length - 1 ? v : n + (v - n) * p + (r() + r() - 1) * wob));
    }
    if (m.st === 'nd' && m.last != null) { const cut = Math.min(RD.DAYS, Math.floor(m.last / 1440)); for (const k in out) for (let i = RD.DAYS - cut; i < RD.DAYS; i++) out[k][i] = null; }
    return out;
  };
  /* One reading's 30 days, with its normal as a dashed line. */
  RD.chart = function (o) {
    const { vals, normal, W, H, unit, dp, dates, st } = o, L = 46, R = 12, T = 12, B = 24, ok = vals.filter(v => v != null);
    if (!ok.length) return '';
    const reference = Number.isFinite(normal); if (reference) ok.push(normal);
    let lo = Math.min(...ok), hi = Math.max(...ok); const pad = Math.max((hi - lo) * 0.18, reference ? Math.abs(normal) * 0.04 : Math.abs(hi) * 0.01, 0.02); lo -= pad; hi += pad;
    const n = vals.length, X = i => L + i / (n - 1) * (W - L - R), Y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B), f = v => v.toLocaleString('en-IN', { minimumFractionDigits: dp, maximumFractionDigits: dp });
    let d = '', pen = false; vals.forEach((v, i) => { if (v == null) { pen = false; return; } d += (pen ? 'L' : 'M') + X(i).toFixed(1) + ',' + Y(v).toFixed(1); pen = true; });
    const last = vals.reduce((a, v, i) => (v == null ? a : i), 0), ty = [lo + (hi - lo) * 0.08, hi - (hi - lo) * 0.08];
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="${o.label}">
      ${ty.map(v => `<text class="ax" x="${L - 7}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${f(v)}</text>`).join('')}
      ${reference ? `<line x1="${L}" x2="${W - R}" y1="${Y(normal).toFixed(1)}" y2="${Y(normal).toFixed(1)}" stroke="var(--ok)" stroke-dasharray="6 4" stroke-width="1.6"/>
      <text class="ax" x="${W - R}" y="${(Y(normal) + (vals[last] >= normal ? 14 : -7)).toFixed(1)}" text-anchor="end" fill="var(--okt)">normal ${f(normal)}</text>
      ` : ''}
      <path d="${d}" fill="none" stroke="var(--lk)" stroke-width="2.2" stroke-linejoin="round"/>
      <circle cx="${X(last).toFixed(1)}" cy="${Y(vals[last]).toFixed(1)}" r="4.5" fill="var(--${st || 'lk'})" stroke="var(--sf)" stroke-width="2"/>
      ${[0, Math.floor(n / 2), n - 1].map((i, j) => `<text class="ax" x="${(j === 0 ? L : j === 2 ? W - R : X(i)).toFixed(1)}" y="${H - 6}" text-anchor="${['start', 'middle', 'end'][j]}">${dates[i]}</text>`).join('')}</svg>`;
  };
  /* The file: one row a day, one column a reading with its unit. A BOM (byte order mark) makes Excel read ° and ₹. */
  RD.csv = function (o) {
    const q = v => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v), ks = o.ch.filter(c => o.hist[c[0]]);
    const rows = [['Date', ...ks.map(c => `${c[1]} (${c[2]})`)], ...o.days.map((d, i) => [d, ...ks.map(c => { const v = o.hist[c[0]][i]; return v == null ? '' : v.toFixed(c[3] + 1); })])];
    return '\ufeff' + rows.map(r => r.map(q).join(',')).join('\r\n') + '\r\n';
  };
})();
