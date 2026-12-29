/* The site log: what the site manager (the plant and machinery in-charge) writes down once a day.
   HICORE's sensors measure the oil and the pump. They can't see the ground, the dust, how hard the work was or what the
   operator heard, so a person on the site adds that, in a few taps:
     for the site, once a day     dust, ground
     for each machine, once a day work, how hard, checks before starting, oil added, hours broken down, what the operator noticed
   The choices below are the only ones there are: the page draws its buttons from them and the server (api/records.js)
   refuses anything else. */
(function () {
  'use strict';
  const HC = (window.HC = window.HC || {});
  const L = (HC.LOG = {
    DUST: [['low', 'Little'], ['some', 'Some'], ['high', 'Heavy']],
    GROUND: [['dry', 'Dry'], ['wet', 'Wet'], ['water', 'Standing water']],
    WORK: [['dig', 'Digging'], ['trench', 'Trenching'], ['load', 'Loading'], ['rock', 'Rock breaking'], ['level', 'Levelling'], ['park', 'Parked']],
    LOAD: [['light', 'Light'], ['normal', 'Normal'], ['hard', 'Hard']],
    CHECKS: [['oil', 'Oil level'], ['leak', 'No leaks'], ['hose', 'Hoses tight'], ['track', 'Tracks and bucket']],
    FEELS: [['noise', 'Strange noise'], ['weak', 'Slow or weak'], ['leak', 'Oil leak'], ['hot', 'Getting hot'], ['other', 'Other']]
  });
  const has = (list, k) => list.some(x => x[0] === k), num = (v, hi) => typeof v === 'number' && isFinite(v) && v >= 0 && v <= hi;
  L.name = (list, k) => (list.find(x => x[0] === k) || ['', ''])[1];

  /* Only known fields with possible values pass; anything else is left out. The same check runs in the page and on the server. */
  L.cleanLog = function (x) {
    const o = {};
    if (has(L.WORK, x.work)) o.work = x.work;
    if (has(L.LOAD, x.load)) o.load = x.load;
    if (Array.isArray(x.checks)) o.checks = L.CHECKS.map(c => c[0]).filter(k => x.checks.includes(k));
    if (num(x.oil, 500)) o.oil = Math.round(x.oil * 2) / 2;                 /* litres, to the half litre */
    if (num(x.down, 24)) o.down = Math.round(x.down * 2) / 2;               /* hours */
    if (num(x.eh, 2e5)) o.eh = Math.round(x.eh * 10) / 10;                  /* engine hours when it was written, from HICORE */
    if (x.none === true) o.none = true;                                     /* asked, and the operator noticed nothing */
    return o;
  };
  L.cleanDay = x => { const o = {}; if (has(L.DUST, x.dust)) o.dust = x.dust; if (has(L.GROUND, x.ground)) o.ground = x.ground; return o; };
  L.isFeel = k => has(L.FEELS, k);
  /* A machine's day counts as filled once the work and how hard it was are in; a parked machine needs nothing more. */
  L.filled = l => !!l && (l.work === 'park' || !!(l.work && l.load));

  /* ---------- sample machines: two weeks of log that fit the machine's site and what its page says ---------- */
  const rng = seed => { let s = seed >>> 0; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; };
  const JOB = [[/parked/i, 'park', 'light'], [/rock/i, 'rock', 'hard'], [/heavy digging|road cutting/i, 'dig', 'hard'], [/ore loading/i, 'load', 'hard'], [/load|container/i, 'load', 'normal'], [/trench/i, 'trench', 'normal'],
    [/level|embankment|snow/i, 'level', 'normal'], [/dig|excavat/i, 'dig', 'normal']];
  const SITE = { chn: ['some', 'dry'], jsm: ['high', 'dry'], leh: ['some', 'dry'], mum: ['some', 'wet'], kjr: ['high', 'dry'], ghy: ['low', 'water'], pdp: ['low', 'dry'] };
  const TOLD = { pump: ['weak', 'noise'], filter: ['weak'], heat: ['hot'], cav: ['noise'], water: [], oil: ['weak'], contam: [] };
  /* The log of one sample machine d days ago (1 to 13), with the site's day: { work, load, hrs, oil, said, dust, ground, checks }. */
  L.sample = function (m, d, day, hpd) {
    if (m.src !== 'sample' || !SITE[m.s] || d < 1 || d > 13 || /no data/i.test(m.today || '')) return null;
    const r = rng(Math.round(day.getTime() / 864e5) * 131 + Number(m.id.slice(4)) * 7919 + m.id.charCodeAt(1)), site = rng(Math.round(day.getTime() / 864e5) * 977 + m.s.charCodeAt(0) * 31);
    const j = JOB.find(x => x[0].test(m.today || '')) || JOB[7], parked = r() < (j[1] === 'park' ? 0.5 : d > 2 ? 0.06 : 0), a = r(), up = { light: 'normal', normal: 'hard', hard: 'hard' }, dn = { light: 'light', normal: 'light', hard: 'normal' };
    const sd = site(), sg = site(), dust = sd < 0.7 ? SITE[m.s][0] : 'some', ground = sg < 0.75 ? SITE[m.s][1] : SITE[m.s][1] === 'dry' ? 'dry' : 'wet';
    const o = { sample: true, dust, ground, checks: r() < 0.85 ? L.CHECKS.map(c => c[0]) : ['oil', 'leak'] };
    if (parked) return Object.assign(o, { work: 'park' });
    Object.assign(o, { work: j[1] === 'park' ? 'load' : j[1], load: a < 0.2 ? dn[j[2]] : a > 0.85 ? up[j[2]] : j[2], hrs: Math.round((hpd * (0.8 + 0.35 * r())) * 2) / 2 });
    const since = m.f && m.on != null ? 29 - m.on : 0, told = TOLD[m.f] || [];
    if (m.f && d < since * 0.6 && told.length && r() < 0.35) o.said = told[Math.floor(r() * told.length)];
    if (m.f === 'cav' && (d === 3 || d === 9)) o.oil = 5;
    if (m.f === 'pump' && d === 6) o.oil = 5;
    return o;
  };
})();
