/* HICORE spares and repair prices, built from the markets they follow.
   Each price is a mix of a few market drivers, by its share of the cost (design values, shown on the Costs page):
     brent  Brent crude oil (US$ a barrel)      hydraulic oil, filter media, rubber. Prices in the shops follow crude
                                                 about a month late, so items use its 30-day average; the card shows
                                                 the daily price
     inr    rupees per US dollar                 anything imported or priced in dollars
     ore    iron ore (US$ a tonne)               steel parts of pumps
     lab    labour and local costs               5 % a year (design value: India's consumer prices on FRED stopped
                                                 in March 2025, so they can't be followed live)
   Oil priced in rupees moves with brent x inr, so an item's exposures are its cost shares put on the base drivers:
     ln price = sum over drivers of exposure x ln driver
   Today's price of an item = its typical Indian price (BASE, design values), moved by the costs recorded on jobs:
   each recorded cost is compared with what the market model said on that day, and the item's price is moved part of
   the way towards it (one job: halfway; more jobs and newer ones: closer), see anchor().
   Market data comes from /api/market (FRED, the St. Louis Fed). Without it, a seeded sample market stands in and
   every page says "Sample prices". Pure functions plus one fetch; days are whole days since 1 Jan 1970 (UTC). */
(function () {
  'use strict';
  const HC = (typeof window !== 'undefined' ? (window.HC = window.HC || {}) : (globalThis.HC = globalThis.HC || {}));
  const MK = (HC.market = {});
  const DAY = 864e5, LN = Math.log;

  MK.DRIVERS = [
    { k: 'brent', name: 'Crude oil', sub: 'Brent, in rupees a barrel', inr: true },
    { k: 'inr', name: 'Rupee', sub: 'rupees per US dollar' },
    { k: 'ore', name: 'Iron ore', sub: 'in rupees a tonne', inr: true },
    { k: 'lab', name: 'Labour and local costs', sub: '5 % a year (design value)' }
  ];
  MK.LAB_RATE = 0.05;
  /* Rupees for one unit of each currency money can be shown in, from the same market data; before that has loaded, the
     rates of 24 December 2026. The dirham is fixed to the US dollar. */
  MK.fx = function () {
    const last = k => { const p = M && M.src !== 'sample' && M.series && M.series[k] && M.series[k].points; return p && p.length ? p[p.length - 1] : null; };
    const u = last('inr'), e = last('eur'), g = last('gbp'), usd = u ? u[1] : 92.86;
    return { INR: 1, USD: usd, EUR: usd * (e ? e[1] : 1.071), GBP: usd * (g ? g[1] : 1.2804), AED: usd / 3.6725, on: u ? u[0] : '2026-12-24' };
  };
  /* Cost shares (what each price is made of) and the typical Indian price today for a 20-tonne excavator, ₹.
     Pump and oil are set from Indian supplier listings (Dec 2026): aftermarket K3V112DTP main pumps for 20-tonne
     machines about ₹1,10,000; ISO VG 68 hydraulic oil about ₹100–180 a litre in 210-litre barrels. The rest are
     sample prices. Other machine sizes scale from these (HC.CLS). */
  MK.ITEMS = [
    { k: 'oil', name: 'Hydraulic oil change', base: 30000, src: 'listing', mix: { oil: 0.45, lab: 0.55 }, why: 'Base oil is refined from crude, bought in rupees; the rest is blending, packing, delivery and labour' },
    { k: 'rep', name: 'New pump, fitted', base: 145000, src: 'listing', mix: { imp: 0.6, steel: 0.2, lab: 0.2 }, why: 'Imported, priced in dollars' },
    { k: 'ovh', name: 'Pump overhaul', base: 60000, mix: { steel: 0.25, imp: 0.25, lab: 0.5 }, why: 'Steel parts, imported seals and bearings, labour' },
    { k: 'filter', name: 'Return filter', base: 3500, mix: { oil: 0.25, imp: 0.25, lab: 0.5 }, why: 'Filter media and resin, partly imported' },
    { k: 'top', name: 'Top-up and clamps', base: 2500, mix: { oil: 0.5, lab: 0.5 }, why: 'Oil, clamps and a fitter’s time' },
    { k: 'cool', name: 'Cooler cleaning', base: 3000, mix: { lab: 0.9, oil: 0.1 }, why: 'Labour' }
  ];
  MK.ITEM = Object.fromEntries(MK.ITEMS.map(i => [i.k, i]));
  MK.SHARE = { oil: 'Crude oil, in rupees', imp: 'Imported (rupee per dollar)', steel: 'Steel (iron ore, in rupees)', lab: 'Labour and local costs' };
  /* Cost shares on the base drivers: oil in rupees = brent + inr; steel in rupees = ore + inr; imported = inr. */
  const exposure = mix => {
    const x = { brent: 0, inr: 0, ore: 0, lab: 0 };
    for (const [s, w] of Object.entries(mix)) {
      if (s === 'oil') { x.brent += w; x.inr += w; } else if (s === 'steel') { x.ore += w; x.inr += w; } else if (s === 'imp') x.inr += w; else x.lab += w;
    }
    return x;
  };
  MK.ITEMS.forEach(i => { i.x = exposure(i.mix); });
  /* Share of a typical year's spend, for the spares index on the home page. */
  MK.WEIGHT = { oil: 0.35, ovh: 0.25, rep: 0.2, filter: 0.1, top: 0.05, cool: 0.05 };
  /* What a job on each problem buys, in items (the early-fix work in HC.COST, without the downtime). */
  MK.JOB_ITEMS = { pump: [['ovh', 1]], filter: [['filter', 1]], contam: [['oil', 1], ['filter', 1]], heat: [['cool', 1]],
    cav: [['top', 1]], water: [['oil', 0.5], ['filter', 1]], oil: [['oil', 1]] };

  const ymdDay = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / DAY;
  MK.dayOf = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY;      // a local date as a day number
  MK.dateOf = n => { const t = new Date(n * DAY); return new Date(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()); };

  /* ---------- the market: one value a day for each driver ---------- */
  let M = null;                         // { from, end, today, ln: { brent: Float64Array, inr, ore }, trend: {...}, src }
  MK.status = 'loading';
  MK.info = null;                       // what the page says about the data: source, how far it reaches

  const median = a => { const s = a.slice().sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0; };
  /* Daily log values from [[date, value]]: daily series carried forward over weekends and holidays; monthly averages
     placed mid-month and joined by straight lines. */
  function daily(points, freq, from, end) {
    const out = new Float64Array(end - from + 1);
    const pts = points.map(([d, v]) => [ymdDay(d) + (freq === 'monthly' ? 14 : 0), LN(v)]).sort((a, b) => a[0] - b[0]);
    let j = 0;
    for (let n = from; n <= end; n++) {
      while (j + 1 < pts.length && pts[j + 1][0] <= n) j++;
      const a = pts[j], b = pts[j + 1];
      if (n <= pts[0][0]) out[n - from] = pts[0][1];
      else if (freq === 'monthly' && b) out[n - from] = a[1] + (b[1] - a[1]) * (n - a[0]) / (b[0] - a[0]);
      else out[n - from] = a[1];
    }
    return out;
  }
  /* Trend and spread over the last 90 days of data: slope by Theil-Sen (the median of the slopes between pairs of
     days at least 20 days apart, so a single jump can't tilt it), spread by the median absolute day-to-day change. */
  function trend(ln, last, freq) {
    const n = 90, a = Math.max(0, last - n), sl = [];
    for (let i = a; i <= last; i += 3) for (let k = i + 20; k <= last; k += 3) sl.push((ln[k] - ln[i]) / (k - i));
    const s = median(sl);
    const step = freq === 'monthly' ? 30 : 1, ch = [];
    for (let i = a + step; i <= last; i += step) ch.push(ln[i] - ln[i - step]);
    const m = median(ch), sd = 1.4826 * median(ch.map(c => Math.abs(c - m))) / Math.sqrt(step);
    return { s, sd: Math.max(sd, freq === 'monthly' ? 0.004 : 0.002) };
  }
  const TAU = 90;                       // a trend fades over about 90 days: prices don't climb in a straight line for ever
  function build(series, todayN, src) {
    const ends = ['brent', 'inr'].map(k => ymdDay(series[k].points[series[k].points.length - 1][0]));
    const end = Math.max(...ends), from = end - 400;
    const ln = {}, tr = {}, last = {}, raw = {};
    for (const k of ['brent', 'inr', 'ore']) {
      const s = series[k];
      ln[k] = raw[k] = daily(s.points, s.freq, from, end);
      last[k] = Math.min(end, ymdDay(s.points[s.points.length - 1][0]) + (s.freq === 'monthly' ? 14 : 0)) - from;
    }
    /* Crude reaches the shops about a month late: items follow its 30-day average (in log terms). */
    const sm = new Float64Array(raw.brent.length);
    for (let i = 0, acc = 0; i < sm.length; i++) { acc += raw.brent[i] - (i >= 30 ? raw.brent[i - 30] : 0); sm[i] = acc / Math.min(i + 1, 30); }
    ln.brent = sm;
    for (const k of ['brent', 'inr', 'ore']) tr[k] = trend(ln[k], last[k], series[k].freq);
    tr.lab = { s: LN(1 + MK.LAB_RATE) / 365, sd: 0 };
    M = { from, end, today: Math.max(todayN, end), ln, raw, tr, last, src, series };
  }
  /* ln value of a base driver on day n: data up to its last value, then its trend carried forward (fading). */
  function lnD(k, n) {
    if (k === 'lab') return MK_LAB(n);
    const i = Math.max(0, Math.min(n - M.from, M.last[k]));
    const base = M.ln[k][i], h = n - M.from - M.last[k];
    return h <= 0 ? base : base + M.tr[k].s * TAU * (1 - Math.exp(-h / TAU));
  }
  const MK_LAB = n => LN(1 + MK.LAB_RATE) * (n - M.today) / 365;
  const sdD = (k, n) => k === 'lab' ? 0 : M.tr[k].sd * Math.sqrt(Math.max(0, n - M.from - M.last[k]));
  /* An item's ln index on day n (unscaled) and the spread of its forecast. */
  const lnI = (it, n) => it.x.brent * lnD('brent', n) + it.x.inr * lnD('inr', n) + it.x.ore * lnD('ore', n) + it.x.lab * lnD('lab', n);
  const sdI = (it, n) => Math.sqrt(['brent', 'inr', 'ore'].reduce((t, k) => t + Math.pow(it.x[k] * sdD(k, n), 2), 0));
  /* The market's own estimate of an item's price on day n, before any recorded costs. */
  const marketPrice = (it, n) => it.base * Math.exp(lnI(it, n) - lnI(it, M.today));

  /* ---------- recorded costs move the prices ---------- */
  /* Each done job with a cost: its expected cost on that day from the market (sum of its items) against what it really
     cost gives a ratio. An item's ratio is the weighted mean of the ratios (log terms) of the jobs that used it,
     weighted by the item's share of that job and by age (half the weight every 180 days), shrunk towards 1 as if the
     market were one more job: one job moves the price halfway, three recent ones about three quarters of the way. */
  const memo = { key: '', val: null };
  function anchor(jobs) {
    const done = (jobs || []).filter(j => j && j.s === 'done' && j.cost > 0 && MK.JOB_ITEMS[j.f] && j.done);
    const key = M ? M.today + '|' + M.src + '|' + done.map(j => `${j.id}:${j.cost}:${j.done}:${j.f}`).join(',') : '';
    if (key === memo.key && memo.val) return memo.val;
    const out = {};
    MK.ITEMS.forEach(it => { out[it.k] = { sum: 0, w: 0, jobs: [] }; });
    for (const j of done) {
      const n = Math.min(M.today, ymdDay(j.done)), items = MK.JOB_ITEMS[j.f];
      const parts = items.map(([k, q]) => [k, q * marketPrice(MK.ITEM[k], n)]), exp = parts.reduce((t, p) => t + p[1], 0);
      const r = Math.max(0.25, Math.min(4, j.cost / exp)), age = Math.max(0, M.today - n), wAge = Math.pow(0.5, age / 180);
      for (const [k, v] of parts) {
        const share = v / exp;
        out[k].sum += wAge * share * LN(r); out[k].w += wAge * share;
        out[k].jobs.push({ id: j.id, m: j.m, n, cost: j.cost, part: j.cost * share, ratio: r, expect: v });
      }
    }
    for (const k in out) { const o = out[k]; o.ratio = Math.exp(o.sum / (o.w + 1)); o.n = o.jobs.length; }
    memo.key = key; memo.val = out;
    return out;
  }

  /* ---------- what the pages use ---------- */
  MK.ready = () => !!M;
  /* Today's price of every item plus the owner's downtime cost: the rates HC.COST works with. */
  MK.rates = function (down, jobs) {
    const r = { down };
    if (!M) { MK.ITEMS.forEach(it => { r[it.k] = it.base; }); return r; }
    const a = anchor(jobs);
    MK.ITEMS.forEach(it => { r[it.k] = it.base * a[it.k].ratio; });
    return r;
  };
  MK.anchor = jobs => (M ? anchor(jobs) : {});
  /* One item's price: days of history (to the last market data, then estimated to today), and a forecast ahead with
     a band holding 9 in 10 outcomes. Recorded costs on it come back as dots. */
  MK.series = function (k, days, ahead, jobs) {
    const it = MK.ITEM[k], a = anchor(jobs)[k], scale = it.base * a.ratio, L0 = lnI(it, M.today);
    const p = n => scale * Math.exp(lnI(it, n) - L0);
    const hist = [], fc = [];
    for (let n = M.today - days + 1; n <= M.today; n++) {
      const pt = { d: n - M.today, v: p(n), est: n > M.end };
      if (pt.est) { const w = 1.645 * sdI(it, n); pt.lo = pt.v * Math.exp(-w); pt.hi = pt.v * Math.exp(w); }
      hist.push(pt);
    }
    for (let h = 1; h <= ahead; h++) { const n = M.today + h, m = p(n), w = 1.645 * sdI(it, n); fc.push({ d: h, v: m, lo: m * Math.exp(-w), hi: m * Math.exp(w) }); }
    const dots = a.jobs.filter(j => j.n > M.today - days).map(j => ({ d: j.n - M.today, v: j.part, id: j.id, m: j.m, cost: j.cost, ratio: j.ratio }));
    return { hist, fc, dots, anchor: a, market: it.base * Math.exp(lnI(it, M.today) - L0) };
  };
  /* A driver for its card: rupee values a day (crude and ore converted), days of history to the last data. */
  MK.driver = function (k, days) {
    if (k === 'lab') return null;
    const conv = MK.DRIVERS.find(d => d.k === k).inr, lastN = M.from + M.last[k], out = [];
    const rawAt = (kk, n) => M.raw[kk][Math.max(0, Math.min(n - M.from, M.last[kk]))];
    for (let n = lastN - days + 1; n <= lastN; n++) out.push(Math.exp(rawAt(k, n) + (conv ? rawAt('inr', n) : 0)));
    return { pts: out, last: MK.dateOf(lastN), lastN, perDay: M.tr[k].s };
  };
  /* The spares index: each item against its own price at the start, weighted by a typical year's spend, = 100 at the start. */
  MK.index = function (days, ahead, jobs) {
    const ser = MK.ITEMS.map(it => ({ w: MK.WEIGHT[it.k], s: MK.series(it.k, days, ahead, jobs) }));
    const at = f => ser.reduce((t, o) => t + o.w * f(o.s), 0);
    const base = at(s => s.hist[0].v / s.hist[s.hist.length - 1].v);
    return { hist: Array.from({ length: days }, (_, i) => 100 * at(s => s.hist[i].v / s.hist[s.hist.length - 1].v) / base),
      fc: Array.from({ length: ahead }, (_, i) => 100 * at(s => s.fc[i].v / s.hist[s.hist.length - 1].v) / base) };
  };
  MK.today = () => M && M.today;
  MK.end = () => M && M.end;

  /* ---------- a sample market, when the real one can't be reached ---------- */
  function sampleSeries(todayN) {
    const rnd = (seed => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; })(20261218);
    const gauss = () => Math.sqrt(-2 * LN(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
    const mk = (v0, vol, drift, step) => { const out = []; let v = LN(v0); for (let n = todayN - 420; n <= todayN - 7; n += step) { v += drift * step + vol * Math.sqrt(step) * gauss(); out.push([new Date(n * DAY).toISOString().slice(0, 10), +Math.exp(v).toFixed(3)]); } return out; };
    return { brent: { freq: 'daily', points: mk(78, 0.016, 0.0002, 1) }, inr: { freq: 'daily', points: mk(86, 0.0025, 0.00012, 1) }, ore: { freq: 'monthly', points: mk(104, 0.012, 0, 30) } };
  }

  /* Ask the dashboard's server for the market. onReady runs once with the model built (real or sample). */
  MK.load = async function (todayN, onReady) {
    let d = null;
    try {
      const opt = { cache: 'no-store' };
      if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) opt.signal = AbortSignal.timeout(15000);
      const r = await fetch('/api/market', opt);
      if (r.ok) d = await r.json();
    } catch (e) { d = null; }
    const ok = d && d.series && ['brent', 'inr', 'ore'].every(k => d.series[k] && d.series[k].points && d.series[k].points.length > 3);
    if (ok) {
      build(d.series, todayN, d.live ? 'live' : 'saved');
      MK.status = d.live ? 'live' : 'saved';
      MK.info = { source: d.source, fetched: d.fetched_at, last: Object.fromEntries(Object.entries(d.series).map(([k, s]) => [k, s.last])),
        saved: Object.values(d.series).find(s => s.saved) && Object.values(d.series).find(s => s.saved).saved };
    } else {
      build(sampleSeries(todayN), todayN, 'sample');
      MK.status = 'sample';
      MK.info = { source: 'sample market (live prices unavailable)' };
    }
    if (onReady) onReady();
  };
  /* For tests: build from series given directly. */
  MK._build = (series, todayN, src) => { build(series, todayN, src || 'test'); MK.status = src || 'test'; };
})();
