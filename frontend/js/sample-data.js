/* HICORE sample fleet.
   Synthetic data used for demos and pitches: 22 machines on 7 sites, each site chosen to test
   different operating conditions. Every time below is relative to the moment the page opens,
   so "last data 1 min ago" stays true. Machines from the HICORE cloud are added by js/api.js. */
(function () {
  'use strict';
  const HC = (window.HC = window.HC || {});

  /* Problems, in the owner's words. ev = a reading divided by this machine's normal level (1 = normal). */
  HC.F = {
    pump: { partLeadDays: 5, pat: 'Pump wear', short: 'Pump wearing out', sent: 'The hydraulic pump is wearing out.', job: 'Inspect and overhaul the main pump',
      what: 'The pump is leaking internally, so it works harder for the same output. A worn pump sheds metal into the oil, which spreads the damage to valves and cylinders.',
      ev: [['Pump case drain flow (internal leakage)', 1.9], ['Pump vibration', 2.1], ['Pump pressure rise at the same speed', 0.88], ['Oil flow', 0.9]],
      todo: ['Book a pump inspection and overhaul.', 'Until then, keep it on lighter work and avoid long heavy digging.', 'Ask for an oil sample during the service to check for metal particles.'] },
    filter: { partLeadDays: 2, pat: 'Return filter clogging', short: 'Return filter clogging', sent: 'The return filter is clogging.', job: 'Replace the return filter',
      what: 'The return filter is filling with dirt. Once it blocks, its bypass opens and unfiltered oil goes round the system.',
      ev: [['Filter pressure drop', 3.5], ['Particles in the oil', 1.6], ['Oil flow', 0.95]],
      todo: ['Replace the return filter at the next stop.', 'Check the filter element for metal or rubber pieces and photograph it.', 'No change to work is needed before then.'] },
    contam: { partLeadDays: 3, pat: 'Oil contamination', short: 'Dirty hydraulic oil', sent: 'The hydraulic oil is getting dirty.', job: 'Take an oil sample, change the filter, flush if confirmed',
      what: 'Particles are building up in the oil. Dirty oil wears the pump and valves faster and blocks the filter.',
      ev: [['Particles in the oil', 2.8], ['Filter pressure drop', 1.4], ['Pump vibration', 1.05]],
      todo: ['Take an oil sample and send it for a particle count.', 'Change the return filter.', 'If the sample confirms contamination, change the oil and flush the system.'] },
    heat: { partLeadDays: 1, pat: 'Overheating', short: 'Oil running hot', sent: 'The hydraulic oil is running hot, even for this site.', job: 'Clean the oil cooler, check the fan belt',
      what: 'Hot oil thins out and ages faster, which raises leakage and wears seals.',
      ev: [['Oil temperature, against this site’s normal', 1.3], ['Oil thickness', 0.7], ['Pump pressure rise', 0.96]],
      todo: ['Clean the oil cooler fins; dust packs them quickly here.', 'Check the cooling fan and its belt.', 'Check the oil level.'] },
    cav: { partLeadDays: 2, pat: 'Pump cavitation', short: 'Air getting into the pump', sent: 'Air is getting into the pump.', job: 'Top up the oil, check the suction hose and clamps',
      what: 'Bubbles form at the pump inlet and collapse inside it, which erodes the pump. It is usually caused by low oil or a loose suction hose.',
      ev: [['Air in the oil', 3.0], ['Suction at the pump inlet', 2.1], ['Pump vibration', 1.5]],
      todo: ['Top up the hydraulic oil.', 'Check the suction hose and its clamps for leaks.', 'Watch the trend for a day after the fix.'] },
    water: { partLeadDays: 3, pat: 'Water ingress', short: 'Water in the oil', sent: 'Water is getting into the hydraulic oil.', job: 'Drain water from the tank, check the breather and seals, test the oil',
      what: 'Rainwater is entering through the tank breather or a worn seal. Water in oil causes rust and breaks down lubrication, which wears the pump.',
      ev: [['Water in the oil', 2.4], ['Particles in the oil', 1.3], ['Oil level', 1.0]],
      todo: ['Drain water from the bottom of the tank.', 'Check the tank breather and the cylinder rod seals.', 'Send an oil sample to confirm the water content.'] },
    oil: { partLeadDays: 4, pat: 'Oil degradation', short: 'Oil condition degrading', sent: 'The hydraulic oil is degrading.', job: 'Arrange a lab oil analysis; check water, oil grade and cooling',
      what: 'The oil’s viscosity, water content or acid number is drifting. Degraded oil lubricates poorly and wears the pump faster.',
      ev: [['Water in the oil', 1.4], ['Oil acid number', 1.3], ['Oil viscosity', 1.1]],
      todo: ['Send an oil sample for lab analysis.', 'Check for water getting in and confirm the oil grade.', 'Check the cooling system.'] }
  };

  /* The parts HICORE scores. Several problem types belong to one part. */
  HC.PARTS = [['pump', 'Pump'], ['filter', 'Return filter'], ['oil', 'Oil condition (cleanliness, water, ageing)'], ['heat', 'Oil temperature'], ['cav', 'Air in the pump']];
  HC.PART_OF = { pump: 'pump', filter: 'filter', contam: 'oil', water: 'oil', oil: 'oil', heat: 'heat', cav: 'cav' };
  /* Fleet learning (Layer 2). A pattern alert names the fault, how many machines of the same model the pattern was
     learned from, and the model:  "Pump wear pattern detected, learned from 4 20-tonne excavators that developed this issue".
     The sample fleet stores only each machine's size, so MODEL uses the size until maker and model names are chosen.
     LEARNED = how many machines of each type, across every customer, developed each fault in the fleet's history. */
  HC.MODEL = { '20 t excavator': '20-tonne', '14 t excavator': '14-tonne', '40 t mining excavator': '40-tonne mining' };
  HC.LEARNED = {
    pump: { '20 t excavator': 4, '14 t excavator': 2, '40 t mining excavator': 3 }, filter: { '20 t excavator': 7, '14 t excavator': 5, '40 t mining excavator': 4 },
    contam: { '20 t excavator': 5, '14 t excavator': 3, '40 t mining excavator': 6 }, heat: { '20 t excavator': 3, '14 t excavator': 2, '40 t mining excavator': 2 },
    cav: { '20 t excavator': 3, '14 t excavator': 2, '40 t mining excavator': 2 }, water: { '20 t excavator': 3, '14 t excavator': 2, '40 t mining excavator': 1 },
    oil: { '20 t excavator': 2, '14 t excavator': 2, '40 t mining excavator': 3 }
  };
  HC.patternMsg = (f, type) => {
    const n = (HC.LEARNED[f] || {})[type] || 2, model = HC.MODEL[type] || type;
    return `${HC.F[f].pat} pattern detected, learned from ${n} ${model} excavators that developed this issue`;
  };

  /* Customers. Every machine ID starts with its customer's code. HCL is HICORE's own lab (the test rig). */
  HC.CUSTOMERS = [
    { code: 'SEM', name: 'Sample Earthmovers' }, { code: 'SMN', name: 'Sample Mining' }, { code: 'SIP', name: 'Sample Infra' },
    { code: 'HCL', name: 'HICORE lab' }
  ];
  HC.CUST = Object.fromEntries(HC.CUSTOMERS.map(c => [c.code, c]));

  /* HICORE-certified mechanics. base = where they live and work from; covers = the sites they travel to. */
  /* Fictional demo numbers. Replace these with approved contacts before use. */
  HC.MECHS = [
    { id: 'M-01', phone: '+1 202 555 0101', name: 'Shyam Sundar', base: 'chn', covers: ['chn'] },
    { id: 'M-02', phone: '+1 202 555 0102', name: 'Karthik Subramanian', base: 'mum', covers: ['mum'] },
    { id: 'M-03', phone: '+1 202 555 0103', name: 'Arun Murugan', base: 'pdp', covers: ['pdp', 'kjr'] },
    { id: 'M-04', phone: '+1 202 555 0104', name: 'Ghanshyam', base: 'kjr', covers: ['kjr', 'pdp'] },
    { id: 'M-05', phone: '+1 202 555 0105', name: 'Divya Sinha', base: 'kjr', covers: ['kjr'] },
    { id: 'M-06', phone: '+1 202 555 0106', name: 'Shubham Gopal', base: 'jsm', covers: ['jsm'] },
    { id: 'M-07', phone: '+1 202 555 0107', name: 'Thomas Varghese', base: 'leh', covers: ['leh'] },
    { id: 'M-08', phone: '+1 202 555 0108', name: 'Ravi Mahar', base: 'ghy', covers: ['ghy'] }
  ];
  HC.MECH = Object.fromEntries(HC.MECHS.map(x => [x.id, x]));
  HC.CAL_DAYS = 30;
  /* Each mechanic's next 30 days before any HICORE booking: 'off' (Sundays and leave) or 'busy' (work for other
     companies), else free. Seeded, so it is the same on every visit. d = days from today, dow = day of the week (0 = Sunday). */
  HC.mechBase = function (mech, d, dow) {
    const k = HC.MECHS.indexOf(mech), r = rng(k * 7919 + d * 104729 + 17)();
    if (dow === 0) return 'off';
    if (r < 0.08) return 'off';
    if (r < 0.36) return 'busy';
    return 'free';
  };

  HC.HEV = [['Pump vibration', 1.02], ['Filter pressure drop', 0.98], ['Particles in the oil', 1.04], ['Oil temperature', 1.01], ['Pump pressure rise', 0.99]];

  /* Owner's rates: sample values, editable on the Savings page. */
  HC.R0 = { down: 18000, oil: 45000, filter: 4500, ovh: 110000, rep: 320000, cool: 3000, top: 2500 };
  HC.RL = [['down', 'Machine down, per day'], ['oil', 'Oil change and flush'], ['filter', 'Return filter'], ['ovh', 'Pump overhaul'], ['rep', 'New pump'], ['cool', 'Cooler cleaning'], ['top', 'Top-up and hose clamps']];
  HC.COST = {
    pump: { e: r => r.ovh + r.down, b: r => r.rep + r.oil + 5 * r.down, et: 'Pump overhaul + 1 day down', bt: 'New pump + oil change + 5 days down' },
    filter: { e: r => r.filter + 0.25 * r.down, b: r => r.oil + r.filter + 2 * r.down, et: 'New filter + 2 hours', bt: 'Filter bypasses: oil change + filter + 2 days down' },
    contam: { e: r => r.oil + r.filter + r.down, b: r => r.ovh + r.oil + r.filter + 3 * r.down, et: 'Oil change + filter + 1 day', bt: 'Pump overhaul + oil change + filter + 3 days down' },
    heat: { e: r => r.cool + 0.25 * r.down, b: r => r.oil + 2 * r.down, et: 'Cooler cleaning + 2 hours', bt: 'Oil change + 2 days down' },
    cav: { e: r => r.top + 0.5 * r.down, b: r => r.ovh + 3 * r.down, et: 'Top-up and clamps + half a day', bt: 'Pump overhaul + 3 days down' },
    water: { e: r => r.oil / 2 + r.filter + 0.5 * r.down, b: r => r.ovh + r.oil + 3 * r.down, et: 'Drain, part oil change, filter + half a day', bt: 'Pump overhaul + oil change + 3 days down' },
    oil: { e: r => r.oil + 0.5 * r.down, b: r => r.ovh + r.oil + 3 * r.down, et: 'Oil change + half a day', bt: 'Pump overhaul + oil change + 3 days down' }
  };

  /* Spares and repair prices over time: SAMPLE series until a real price feed is connected, labelled as such on
     every page that shows them. Each item drifts with its usual driver, with the noise and the one-off price
     revisions such prices show. Today's price is always the owner's own rate (Savings page), so the trend ends
     where their numbers are. Deterministic: the same series on every visit. */
  HC.PRICE_ITEMS = [
    { k: 'oil', name: 'Hydraulic oil change', why: 'Follows crude oil', drift: 0.00055, vol: 0.0055, jump: [-26, 0.045] },
    { k: 'rep', name: 'New pump', why: 'Imported: follows the rupee', drift: 0.0004, vol: 0.0035, jump: [-14, 0.03] },
    { k: 'ovh', name: 'Pump overhaul', why: 'Seal kits, steel and labour', drift: 0.0003, vol: 0.0025 },
    { k: 'filter', name: 'Return filter', why: 'Supplier price list', drift: 0.00008, vol: 0.0012, jump: [-41, 0.08] },
    { k: 'top', name: 'Top-up and clamps', why: 'Follows oil', drift: 0.0004, vol: 0.004, seed: 'oil' },
    { k: 'cool', name: 'Cooler cleaning', why: 'Labour', drift: 0.00006, vol: 0.0009 }
  ];
  HC.PRICE_W = { oil: 0.35, ovh: 0.25, rep: 0.2, filter: 0.1, top: 0.05, cool: 0.05 };   // share of a typical year's spend
  HC.priceSeries = function (k, today, days, ahead) {
    const it = HC.PRICE_ITEMS.find(x => x.k === k);
    let a = 0x9e3779b9 ^ (it.seed || k).split('').reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261);
    const rnd = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
    const lg = [0];                                          // log price, day -(days-1) .. 0, relative
    for (let d = 1; d < days; d++) {
      let step = it.drift + it.vol * gauss();
      if (it.jump && d === days - 1 + it.jump[0]) step += Math.log(1 + it.jump[1]);
      lg.push(lg[d - 1] + step);
    }
    const end = lg[days - 1], hist = lg.map((v, i) => ({ d: i - (days - 1), v: today * Math.exp(v - end) }));
    /* Forecast: the typical day-to-day change of the last 90 days (the median, so a one-off price revision is not
       mistaken for a trend), carried forward, with a band that widens like a random walk (90 % of outcomes). */
    const ch = hist.slice(-91).map((p, i, x) => i ? Math.log(p.v / x[i - 1].v) : null).slice(1).sort((x, y) => x - y);
    const med = q => q[Math.floor(q.length / 2)], b = med(ch), sd = 1.4826 * med(ch.map(x => Math.abs(x - b)).sort((x, y) => x - y));
    const fc = [];
    for (let h = 1; h <= ahead; h++) { const m = Math.log(today) + b * h, w = 1.64 * sd * Math.sqrt(h); fc.push({ d: h, v: Math.exp(m), lo: Math.exp(m - w), hi: Math.exp(m + w) }); }
    return { hist, fc, perDay: b };
  };

  /* Sites. lat/lon place them on the home globe; region is the globe's region filter.
     hpd = typical operating hours a day (turns operating hours into dates).
     n = this site's normal readings where they differ from the fleet default. */
  HC.SITES = [
    { id: 'chn', lead: { name: 'Priya Rajan', phone: '+1 202 555 0111' }, lat: 12.83, lon: 79.95, region: 'South', name: 'Oragadam quarry, Chennai', short: 'Chennai', amb: '31 °C, humid', alt: 40, env: 'Normal quarry work', sig: 'Good', hpd: 9, n: {} },
    { id: 'jsm', lead: { name: 'Manish Joshi', phone: '+1 202 555 0112' }, lat: 26.92, lon: 70.90, region: 'West', name: 'Solar-park earthworks, Jaisalmer', short: 'Jaisalmer', amb: '46 °C, dry, dusty', alt: 230, env: 'Long shifts in fine sand', sig: 'Fair', hpd: 10, n: { temp: 68, part: 240 } },
    { id: 'leh', lead: { name: 'Tsering Dolma', phone: '+1 202 555 0113' }, lat: 34.15, lon: 77.58, region: 'North', name: 'Highway project, Leh', short: 'Leh', amb: '−14 °C mornings', alt: 3500, env: 'Cold starts, thin air', sig: 'Patchy', hpd: 7, n: { temp: 41 } },
    { id: 'mum', lead: { name: 'Anita Patil', phone: '+1 202 555 0114' }, lat: 19.08, lon: 72.88, region: 'West', name: 'Metro construction, Mumbai', short: 'Mumbai', amb: '33 °C, humid', alt: 10, env: 'Rock breakers and piling nearby', sig: 'Good', hpd: 8, n: {} },
    { id: 'kjr', lead: { name: 'Sagar Das', phone: '+1 202 555 0115' }, lat: 21.63, lon: 85.58, region: 'East', name: 'Iron-ore mine, Keonjhar', short: 'Keonjhar', amb: '29 °C, dusty', alt: 480, env: 'Five machines on one face, heavy duty', sig: 'Good', hpd: 11, n: { part: 260 } },
    { id: 'ghy', lead: { name: 'Bina Deka', phone: '+1 202 555 0116' }, lat: 26.14, lon: 91.74, region: 'North-East', name: 'Flood-control works, Guwahati', short: 'Guwahati', amb: '27 °C, monsoon rain', alt: 55, env: 'Rain and standing water', sig: 'Fair', hpd: 7, n: { water: 35 } },
    { id: 'pdp', lead: { name: 'Neha Sahu', phone: '+1 202 555 0117' }, lat: 20.32, lon: 86.61, region: 'East', name: 'Port yard, Paradip', short: 'Paradip', amb: '30 °C, salt air', alt: 5, env: 'Light, irregular use', sig: 'Fair', hpd: 3, n: {} },
    { id: 'lab', lead: { name: 'Deepak Kumar', phone: '+1 202 555 0118' }, lat: 12.97, lon: 80.22, region: 'South', name: 'HICORE lab, Chennai', short: 'HICORE lab', amb: 'Indoors', alt: null, env: 'Test rig: real sensors on a water loop, simulated pressures', sig: 'Lab Wi-Fi', hpd: 8, n: {} }
  ];
  HC.SITE = Object.fromEntries(HC.SITES.map(s => [s.id, s]));

  /* Machine identity.
     Machine ID  = <customer code>-<4-digit number>, e.g. SEM-0007. The number is the next free one in that
                   customer's fleet, in the order HICORE is fitted. Never reused, never tied to site or type,
                   because machines move between sites and an ID must not change when they do.
     Unit serial = HCU (HICORE unit)-<YYMM, year and month built>-<build number>, e.g. HCU-2604-0089: the HICORE box
                   itself, and its identity in AWS IoT (Amazon Web Services Internet of Things) Core. If a unit is swapped, the machine keeps its ID and the record points to the new serial. */
  HC.unitSerial = n => `HCU-26${String(Math.min(11, 1 + Math.floor((n - 1) / 2))).padStart(2, '0')}-${String(40 + n * 7).padStart(4, '0')}`;

  /* Channels for the mechanic's readings table: [key, label, unit, decimals, field name the HICORE unit sends]. */
  HC.CH = [
    /* Measured by sensors on the machine. */
    ['temp', 'Oil temperature', '°C', 0, 'oil_temperature_c', 'm'], ['flow', 'Oil flow', 'L/min', 0, 'oil_flow_lpm', 'm'], ['level', 'Oil level', '%', 0, 'oil_level_pct', 'm'],
    ['vib', 'Pump vibration (RMS, root mean square)', 'mm/s', 1, 'pump_vibration_rms_mm_s', 'm'], ['case', 'Pump case drain flow', 'L/min', 1, 'pump_case_drain_flow_lpm', 'm'],
    ['part', 'Particles ≥ 4 µm', 'per mL', 0, 'oil_particles_ge_4um_per_ml', 'm'],
    ['pin', 'Pump inlet pressure', 'bar(g)', 2, 'pump_inlet_pressure_bar_g', 'm'], ['pout', 'Pump outlet pressure', 'bar(g)', 0, 'pump_outlet_pressure_bar_g', 'm'],
    ['fin', 'Filter inlet pressure', 'bar(g)', 2, 'filter_inlet_pressure_bar_g', 'm'], ['fout', 'Filter outlet pressure', 'bar(g)', 2, 'filter_outlet_pressure_bar_g', 'm'],
    ['water', 'Water in oil', '% saturation', 0, 'oil_water_saturation_pct', 'm'], ['air', 'Air in oil', 'index', 1, 'oil_air_index', 'm'],
    /* Worked out from the measured values. */
    ['dp', 'Filter pressure drop (inlet − outlet)', 'bar', 2, 'filter_delta_p_bar', 'w'], ['rise', 'Pump pressure rise (outlet − inlet)', 'bar', 0, 'pump_pressure_rise_bar', 'w'],
    ['rpm', 'Engine speed (from the vibration spectrum)', 'rpm', 0, 'engine_speed_rpm', 'w']
  ];
  /* bar(g) = bar gauge, pressure above the surrounding air. */
  HC.N0 = { temp: 52, flow: 100, level: 75, vib: 1.4, case: 4.0, part: 180, dp: 0.4, rise: 205, pin: -0.15, fin: 1.6, water: 25, air: 2, rpm: 1850 };
  HC.FM = { pump: { rise: 0.88, vib: 2.1, flow: 0.9, case: 1.9 }, filter: { dp: 3.5, part: 1.6, flow: 0.95 }, contam: { part: 2.8, dp: 1.4 }, heat: { temp: 1.3 }, cav: { pin: 2.1, vib: 1.5, level: 0.85, air: 3, case: 1.15 }, water: { water: 2.4, part: 1.3 } };

  /* Latest reading and normal level for every channel of a sample machine: { key: [now, normal] }.
     The worked-out values are calculated from the measured ones, so they always add up. */
  HC.sampleReadings = function (m) {
    const N = Object.assign({}, HC.N0, (HC.SITE[m.s] || {}).n), mul = (m.st === 'plan' || m.st === 'act') ? HC.FM[m.f] || {} : {};
    const v = k => N[k] * (mul[k] || 1), r = {};
    for (const k of ['temp', 'flow', 'level', 'vib', 'case', 'part', 'water', 'air', 'rpm']) r[k] = [v(k), N[k]];
    const dp = v('dp'), rise = v('rise'), pin = v('pin');
    const fin = N.fin + (dp - N.dp) * 0.6;
    r.pin = [pin, N.pin]; r.rise = [rise, N.rise]; r.pout = [pin + rise, N.pin + N.rise];
    r.dp = [dp, N.dp]; r.fin = [fin, N.fin]; r.fout = [fin - dp, N.fin - N.dp];
    return r;
  };

  /* The three components shown on a machine page, the parts scored for each, and the readings that matter most. */
  HC.COMP = [
    { key: 'pump', name: 'Hydraulic pump', parts: ['pump', 'cav'], ch: ['case', 'vib', 'rise', 'pin'] },
    { key: 'filter', name: 'Return filter', parts: ['filter'], ch: ['dp', 'fin', 'part'] },
    { key: 'oil', name: 'Hydraulic oil', parts: ['oil', 'heat'], ch: ['temp', 'water', 'part', 'level'] }
  ];
  HC.HORIZONS = [10, 25, 50, 100];
  /* Sample risk curve: the chance that a component reaches its service point within t operating hours.
     With a service window [lo, hi] hours, treated as a 90 % range of a normal distribution; otherwise a small
     background rate that grows with the part's problem score. */
  HC.sampleRisk = function (score, win) {
    const phi = x => 0.5 * (1 + Math.tanh(0.7978845608 * (x + 0.044715 * x * x * x)));
    return HC.HORIZONS.map(t => {
      if (win && win.now) return 1;
      if (win) { const mu = (win.lo + win.hi) / 2, sd = Math.max(1, (win.hi - win.lo) / 3.29); return phi((t - mu) / sd); }
      return 1 - Math.exp(-t * 0.3 * Math.max(score || 0, 0.01) / 100);
    });
  };

  /* Where health is heading. Least-squares slope of the last 7 daily values, with +/-25 % on the slope
     for the likely range. Used for sample machines and for cloud machines that have a daily health history.
     Sets m.pr (the projection) and, unless a service window is already known, m.svc in days. */
  HC.project = function (m) {
    const a = m.hi || [], n = Math.min(7, a.length);
    m.pr = null;
    if (n < 3 || (m.st !== 'act' && m.st !== 'plan')) return;
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (let i = a.length - n; i < a.length; i++) { const x = i - (a.length - 1), y = a[i]; sx += x; sy += y; sxx += x * x; sxy += x * y; }
    const sl = -(n * sxy - sx * sy) / (n * sxx - sx * sx), tg = m.h > 40 ? 40 : 20;
    if (!(sl > 0.3)) return;
    m.pr = { s: sl, v: m.h, tg, dF: (m.h - tg) / (sl * 1.25), dM: (m.h - tg) / sl, dS: (m.h - tg) / (sl * 0.8) };
    if (!m.svc) { m.lo = Math.max(1, Math.floor(m.pr.dF)); m.hiD = Math.max(m.lo + 1, Math.ceil(m.pr.dS)); m.svc = { kind: 'days', lo: m.lo, hi: m.hiD }; }
  };

  /* The 22 sample machines, shared by three customers. fit = order HICORE units were fitted (gives the unit serial).
     fin = health today; on = day the decline started (0..29, 29 = today);
     dips = past problems that were fixed; last = minutes since last data. */
  const T20 = '20 t excavator', T14 = '14 t excavator', T40 = '40 t mining excavator';
  const RAW = [
    { id: 'SEM-0003', fit: 1, s: 'chn', type: T20, hrs: 6420, f: 'pump', base: 95, on: 14, fin: 34, ex: 1.4, last: 1, today: '9.5 h, heavy digging' },
    { id: 'SEM-0001', fit: 2, s: 'chn', type: T20, hrs: 4180, base: 93, last: 2, today: '8 h, loading trucks' },
    { id: 'SEM-0006', fit: 3, s: 'chn', type: T20, hrs: 5120, base: 91, last: 1, today: '9 h, rock breaking', dips: [[17, 67]] },
    { id: 'SEM-0008', fit: 4, s: 'chn', type: T14, hrs: 2250, base: 96, last: 4, today: 'Parked' },
    { id: 'SIP-0003', fit: 5, s: 'jsm', type: T20, hrs: 3890, f: 'heat', base: 94, on: 12, fin: 61, ex: 1.1, last: 2, today: '10 h, trenching', why: 'Oil is at 88 °C. At this site 68 °C is normal in this weather, so this is the machine, not the heat.' },
    { id: 'SIP-0004', fit: 6, s: 'jsm', type: T20, hrs: 3510, base: 92, last: 3, today: '10 h, levelling' },
    { id: 'SIP-0007', fit: 7, s: 'jsm', type: T14, hrs: 2960, base: 89, last: 1, today: '9 h, trenching' },
    { id: 'SIP-0001', fit: 8, s: 'leh', type: T20, hrs: 4410, f: 'cav', base: 95, on: 15, fin: 63, ex: 1.2, last: 5, today: '7 h, road cutting' },
    { id: 'SIP-0005', fit: 9, s: 'leh', type: T20, hrs: 3020, base: 94, last: 4, today: '6.5 h, road cutting' },
    { id: 'SIP-0008', fit: 10, s: 'leh', type: T14, hrs: 1980, base: 90, last: 2, today: '6 h, clearing snow', q: 840, sensor: 'Oil temperature', sensorVal: 'No valid reading (−127 °C)', sensorWhy: 'It has read −127 °C for five hours, which means the sensor or its cable is disconnected.' },
    { id: 'SEM-0002', fit: 11, s: 'mum', type: T20, hrs: 5230, base: 93, last: 1, today: '8 h, excavation' },
    { id: 'SEM-0005', fit: 12, s: 'mum', type: T14, hrs: 4760, f: 'filter', base: 94, on: 8, fin: 57, ex: 1, last: 1, today: '8 h, excavation' },
    { id: 'SEM-0007', fit: 13, s: 'mum', type: T20, hrs: 1460, base: 95, last: 6, today: '6 h, loading' },
    { id: 'SMN-0001', fit: 14, s: 'kjr', type: T40, hrs: 9120, base: 89, last: 1, today: '11 h, ore loading' },
    { id: 'SMN-0002', fit: 15, s: 'kjr', type: T40, hrs: 8890, base: 92, last: 3, today: '11 h, ore loading', dips: [[24, 66]] },
    { id: 'SMN-0003', fit: 16, s: 'kjr', type: T40, hrs: 9650, f: 'pump', base: 93, on: 10, fin: 55, ex: 1.1, last: 2, today: '11 h, ore loading', why: 'It is the only one of the five machines on this face that has drifted from the site median, so the problem is this machine, not the site.' },
    { id: 'SMN-0004', fit: 17, s: 'kjr', type: T40, hrs: 7310, base: 90, last: 1, today: '10.5 h, ore loading' },
    { id: 'SMN-0005', fit: 18, s: 'kjr', type: T40, hrs: 6880, base: 91, last: 2, today: '11 h, ore loading', sensor: 'Oil flow', sensorVal: 'Stuck at 96 L/min for 6 h', sensorWhy: 'The reading has not changed for 6 hours while the pump was working, so the sensor is probably stuck.' },
    { id: 'SIP-0002', fit: 19, s: 'ghy', type: T20, hrs: 3340, f: 'water', base: 95, on: 11, fin: 62, ex: 1, last: 3, today: '7 h, embankment work', why: 'The water reading started rising after three days of heavy rain.' },
    { id: 'SIP-0006', fit: 20, s: 'ghy', type: T14, hrs: 2870, base: 93, last: 2, today: '7 h, embankment work' },
    { id: 'SEM-0004', fit: 21, s: 'pdp', type: T20, hrs: 7730, base: 86, last: 4320, today: 'No data', q: 1950 },
    { id: 'SEM-0009', fit: 22, s: 'pdp', type: T14, hrs: 38, base: 94, last: 9, today: '2 h, moving containers', note: 'It is still learning its normal levels: 38 of 50 operating hours recorded. Alerts are held until then.' }
  ];

  /* A small seeded random generator, so the sample fleet looks the same on every visit. */
  const rng = seed => { let s = seed >>> 0; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; };

  /* over = { 'SEM-0001': { ...changed fields } } lets the demo replay change one machine as it plays. */
  HC.sampleMachines = function (over) {
    return RAW.map((raw, k) => {
      const m = Object.assign({}, raw, over && over[raw.id]), S = HC.SITE[m.s];
      m.src = 'sample'; m.key = m.id.toLowerCase(); m.site = S.name; m.sig = S.sig; m.unit = HC.unitSerial(m.fit); m.cu = m.id.slice(0, 3); m.q = m.q || 0;
      const r = rng(k * 977 + 31), a = [];
      for (let d = 0; d < 30; d++) {
        let v = m.base;
        if (m.fin != null && d >= m.on) v = m.base - (m.base - m.fin) * Math.pow((d - m.on) / (29 - m.on), m.ex);
        (m.dips || []).forEach(([c, lo]) => { if (d === c) v = lo; else if (Math.abs(d - c) === 1) v = (lo + v) / 2; });
        v += (r() - 0.5) * 2.6;
        if (d === 29 && m.fin != null) v = m.fin;
        a.push(Math.max(0, Math.min(100, Math.round(v))));
      }
      m.hi = a; m.h = a[29];
      m.st = m.last > 15 ? 'nd' : m.h < 40 ? 'act' : m.h < 70 ? 'plan' : 'ok';
      /* Part scores: health = 100 x (1 - the worst part score). */
      const top = 1 - m.h / 100; m.sc = {}; m.scKind = 'score';
      HC.PARTS.forEach(([p]) => { m.sc[p] = Math.min(top, 0.02 + r() * 0.1); });
      m.sc[m.f ? HC.PART_OF[m.f] : HC.PARTS[Math.floor(r() * HC.PARTS.length)][0]] = top;
      HC.project(m);
      return m;
    });
  };

  /* Sample alerts and jobs. ago = minutes before the page opened. */
  HC.A0 = [
    { id: 'AL-233', ago: 310, m: 'SIP-0008', st: 'sc', msg: 'Oil temperature sensor gives no valid reading', s: 'new' },
    { id: 'AL-231', ago: 440, m: 'SEM-0003', st: 'act', f: 'pump', msg: 'Became urgent: health below 40, pump wearing out', s: 'job', job: 'JB-104' },
    { id: 'AL-232', ago: 600, m: 'SMN-0005', st: 'sc', msg: 'Oil flow sensor stuck at one value for 6 hours', s: 'new' },
    { id: 'AL-230', ago: 685, m: 'SMN-0003', st: 'plan', f: 'pump', pat: 1, s: 'new' },
    { id: 'AL-229', ago: 1450, m: 'SEM-0005', st: 'plan', f: 'filter', pat: 1, s: 'new' },
    { id: 'AL-228', ago: 1910, m: 'SIP-0003', st: 'plan', f: 'heat', pat: 1, s: 'job', job: 'JB-105' },
    { id: 'AL-227', ago: 2770, m: 'SIP-0002', st: 'plan', f: 'water', pat: 1, s: 'seen' },
    { id: 'AL-226', ago: 3515, m: 'SIP-0001', st: 'plan', f: 'cav', pat: 1, s: 'new' },
    { id: 'AL-225', ago: 4305, m: 'SEM-0004', st: 'nd', msg: 'The unit has stopped sending data', s: 'new' },
    { id: 'AL-224', ago: 4370, m: 'SEM-0003', st: 'plan', f: 'pump', pat: 1, s: 'job', job: 'JB-104' },
    { id: 'AL-209', ago: 7468, m: 'SMN-0002', st: 'plan', f: 'filter', pat: 1, s: 'closed', job: 'JB-103' },
    { id: 'AL-201', ago: 17263, m: 'SEM-0006', st: 'plan', f: 'cav', pat: 1, s: 'closed', job: 'JB-101' }
  ];
  /* due / done are whole days from today (negative = in the past). */
  HC.J0 = [
    { id: 'JB-105', m: 'SIP-0003', f: 'heat', task: HC.F.heat.job, dueIn: 3, bookedAgo: 540, mech: 'M-06', who: 'Shubham Gopal', cert: true, conf: false, s: 'sched' },
    { id: 'JB-104', m: 'SEM-0003', f: 'pump', task: HC.F.pump.job, dueIn: 6, bookedAgo: 180, mech: 'M-01', who: 'Shyam Sundar', cert: true, conf: false, note: 'Pump wear alert. Please check the case drain and vibration.', s: 'sched' },
    { id: 'JB-103', m: 'SMN-0002', f: 'filter', task: HC.F.filter.job, dueIn: -4, doneIn: -4, mech: 'M-04', who: 'Ghanshyam', cert: true, rep: { found: 'Return filter element loaded with fine dust; bypass valve not yet open.', did: 'Replaced the return filter, checked the breather.', parts: 'Return filter element', fault: 'filter' }, s: 'done' },
    { id: 'JB-101', m: 'SEM-0006', f: 'cav', task: HC.F.cav.job, dueIn: -11, doneIn: -11, mech: 'M-01', who: 'Shyam Sundar', cert: true, rep: { found: 'Suction hose clamp loose; oil level 12 mm below the mark.', did: 'Tightened the clamp, topped up the oil.', parts: 'Hose clamp', fault: 'cav' }, s: 'done' }
  ];
  HC.pumpReplay = [
    [285,0.91984,0.00011,0.01067,[0.92428,0.9503,0.97632],[0.92057,0.94745,0.97432],[0.92718,0.95476,0.98233],[0.94677,0.96961,0.99245]],
    [286,0.94906,0.00013,0.00493,[0.92567,0.95169,0.97771],[0.92038,0.94726,0.97414],[0.92685,0.95442,0.982],[0.94726,0.9701,0.99293]],
    [287,0.92603,8e-05,0.01126,[0.92513,0.95116,0.97718],[0.92038,0.94726,0.97414],[0.92685,0.95442,0.982],[0.94537,0.96821,0.99105]],
    [288,0.9406,0.00034,0.02262,[0.92041,0.94643,0.97245],[0.91662,0.94349,0.97037],[0.92696,0.95453,0.98211],[0.94769,0.97053,0.99337]],
    [289,0.93183,0.00013,0.02127,[0.92274,0.94876,0.97478],[0.91772,0.9446,0.97147],[0.92696,0.95453,0.98211],[0.9459,0.96874,0.99158]],
    [290,0.98325,0.00029,0.0234,[0.92,0.94603,0.97205],[0.91594,0.94282,0.9697],[0.92721,0.95478,0.98236],[0.94706,0.9699,0.99274]],
    [291,0.90781,0.00022,0.06976,[0.91658,0.9426,0.96862],[0.91544,0.94232,0.96919],[0.92721,0.95478,0.98236],[0.94586,0.96869,0.99153]],
    [292,0.93906,0.00016,0.02268,[0.91885,0.94487,0.97089],[0.91539,0.94227,0.96914],[0.92721,0.95478,0.98236],[0.94709,0.96993,0.99277]],
    [293,0.96523,5e-05,0.00524,[0.92034,0.94636,0.97238],[0.91549,0.94237,0.96924],[0.92697,0.95454,0.98212],[0.94557,0.96841,0.99125]],
    [294,0.94462,0.00019,0.05183,[0.9204,0.94642,0.97244],[0.91506,0.94194,0.96881],[0.92697,0.95454,0.98212],[0.94618,0.96902,0.99186]],
    [295,0.94474,0.00027,0.10648,[0.9185,0.94452,0.97055],[0.9159,0.94278,0.96965],[0.92635,0.95392,0.9815],[0.94761,0.97045,0.99329]],
    [296,0.93974,0.00013,0.02631,[0.92067,0.94669,0.97271],[0.91542,0.94229,0.96917],[0.9261,0.95367,0.98125],[0.94507,0.96791,0.99075]],
    [297,0.99164,0.00015,0.01922,[0.92035,0.94637,0.9724],[0.91481,0.94168,0.96856],[0.92635,0.95392,0.9815],[0.94686,0.9697,0.99254]],
    [298,0.92384,4e-05,0.00306,[0.92011,0.94613,0.97215],[0.9166,0.94347,0.97035],[0.92661,0.95418,0.98176],[0.94433,0.96717,0.99001]],
    [299,0.94016,5e-05,0.00325,[0.91993,0.94595,0.97198],[0.91638,0.94326,0.97014],[0.92536,0.95294,0.98052],[0.9464,0.96924,0.99208]],
    [300,0.94906,5e-05,0.00411,[0.92134,0.94736,0.97338],[0.91648,0.94336,0.97024],[0.9257,0.95328,0.98085],[0.9465,0.96934,0.99217]],
    [301,0.91896,6e-05,0.00529,[0.91916,0.94519,0.97121],[0.91669,0.94356,0.97044],[0.92536,0.95294,0.98052],[0.94423,0.96707,0.98991]],
    [302,0.93148,7e-05,0.00447,[0.91962,0.94564,0.97167],[0.9166,0.94348,0.97035],[0.92536,0.95294,0.98052],[0.94409,0.96692,0.98976]],
    [303,0.94474,8e-05,0.00541,[0.91982,0.94584,0.97186],[0.9143,0.94118,0.96805],[0.92288,0.95045,0.97803],[0.94606,0.96889,0.99173]],
    [304,0.96551,4e-05,0.00117,[0.9203,0.94633,0.97235],[0.91542,0.9423,0.96918],[0.92457,0.95215,0.97973],[0.94566,0.9685,0.99134]],
    [305,0.94961,3e-05,0.00097,[0.92149,0.94751,0.97354],[0.91782,0.94469,0.97157],[0.92367,0.95124,0.97882],[0.94376,0.96659,0.98943]],
    [306,0.96933,0.00011,0.01118,[0.92142,0.94745,0.97347],[0.9164,0.94327,0.97015],[0.92536,0.95294,0.98052],[0.94615,0.96899,0.99183]],
    [307,0.94554,8e-05,0.00616,[0.92252,0.94854,0.97456],[0.91768,0.94456,0.97144],[0.92508,0.95266,0.98023],[0.94505,0.96789,0.99073]],
    [308,0.95942,4e-05,0.00114,[0.92286,0.94888,0.9749],[0.91923,0.94611,0.97299],[0.92508,0.95266,0.98023],[0.94616,0.969,0.99184]],
    [309,0.93059,4e-05,0.00209,[0.92239,0.94842,0.97444],[0.91904,0.94591,0.97279],[0.92508,0.95266,0.98023],[0.94422,0.96706,0.9899]],
    [310,0.9635,0.00013,0.01497,[0.92216,0.94818,0.9742],[0.91858,0.94546,0.97234],[0.92508,0.95266,0.98023],[0.94701,0.96985,0.99269]],
    [311,0.95156,7e-05,0.00298,[0.92232,0.94834,0.97437],[0.92131,0.94819,0.97506],[0.9217,0.94927,0.97685],[0.94639,0.96922,0.99206]],
    [312,0.90733,7e-05,0.00652,[0.92155,0.94758,0.9736],[0.91676,0.94364,0.97052],[0.92188,0.94946,0.97703],[0.94562,0.96846,0.9913]],
    [313,0.95078,0.00013,0.02794,[0.92072,0.94674,0.97276],[0.91634,0.94322,0.9701],[0.92364,0.95122,0.9788],[0.94716,0.97,0.99284]],
    [314,0.91029,4e-05,0.00333,[0.92144,0.94746,0.97349],[0.91797,0.94484,0.97172],[0.92407,0.95164,0.97922],[0.94477,0.96761,0.99044]],
    [315,0.93635,7e-05,0.00846,[0.922,0.94803,0.97405],[0.91673,0.94361,0.97049],[0.92088,0.94846,0.97603],[0.94541,0.96825,0.99109]],
    [316,0.94709,9e-05,0.01479,[0.92044,0.94646,0.97248],[0.9147,0.94158,0.96846],[0.91944,0.94701,0.97459],[0.94677,0.96961,0.99245]],
    [317,0.95423,0.00011,0.04487,[0.92094,0.94696,0.97298],[0.91407,0.94094,0.96782],[0.91944,0.94701,0.97459],[0.94674,0.96958,0.99242]],
    [318,0.96051,9e-05,0.0145,[0.92126,0.94728,0.9733],[0.91489,0.94177,0.96864],[0.91944,0.94701,0.97459],[0.94625,0.96909,0.99193]],
    [319,0.95994,0.00011,0.02724,[0.92049,0.94651,0.97253],[0.91384,0.94071,0.96759],[0.91944,0.94701,0.97459],[0.94605,0.96889,0.99173]],
    [320,0.9832,0.00014,0.02594,[0.92064,0.94666,0.97268],[0.91384,0.94071,0.96759],[0.91822,0.9458,0.97337],[0.94673,0.96957,0.9924]],
    [321,0.99052,0.00011,0.02621,[0.92144,0.94746,0.97348],[0.91621,0.94308,0.96996],[0.91846,0.94604,0.97361],[0.94689,0.96973,0.99257]],
    [322,0.94327,0.00012,0.03125,[0.92063,0.94665,0.97267],[0.91564,0.94252,0.9694],[0.91895,0.94652,0.9741],[0.94614,0.96898,0.99182]],
    [323,0.92068,0.0001,0.02549,[0.92071,0.94673,0.97275],[0.9152,0.94208,0.96895],[0.91846,0.94604,0.97361],[0.94605,0.96889,0.99173]],
    [324,0.91231,0.00011,0.02599,[0.92066,0.94668,0.9727],[0.91473,0.9416,0.96848],[0.91797,0.94555,0.97312],[0.94492,0.96776,0.9906]],
    [325,0.92761,0.0001,0.01588,[0.92055,0.94657,0.97259],[0.91261,0.93949,0.96636],[0.91645,0.94402,0.9716],[0.94629,0.96913,0.99197]],
    [326,0.93477,0.00026,0.08348,[0.91963,0.94565,0.97167],[0.91192,0.93879,0.96567],[0.91855,0.94613,0.9737],[0.94681,0.96965,0.99249]],
    [327,0.96836,0.00045,0.15607,[0.91703,0.94305,0.96907],[0.91145,0.93833,0.9652],[0.91855,0.94613,0.9737],[0.94782,0.97066,0.9935]],
    [328,0.93143,5e-05,0.01784,[0.9168,0.94282,0.96885],[0.91145,0.93833,0.9652],[0.91738,0.94496,0.97253],[0.94729,0.97013,0.99296]],
    [329,0.92454,0.0004,0.18077,[0.91602,0.94204,0.96806],[0.91436,0.94123,0.96811],[0.91796,0.94554,0.97311],[0.94604,0.96888,0.99172]],
    [330,0.9351,0.00031,0.13546,[0.91431,0.94033,0.96635],[0.91035,0.93722,0.9641],[0.91738,0.94496,0.97253],[0.94638,0.96922,0.99206]],
    [331,0.93417,0.00019,0.05502,[0.91471,0.94073,0.96675],[0.9081,0.93498,0.96185],[0.91867,0.94625,0.97383],[0.94596,0.9688,0.99164]],
    [332,0.93977,0.00022,0.0865,[0.91309,0.93911,0.96513],[0.9081,0.93498,0.96185],[0.92003,0.9476,0.97518],[0.94758,0.97042,0.99326]],
    [333,0.94058,0.00018,0.07054,[0.91354,0.93956,0.96558],[0.90794,0.93481,0.96169],[0.91783,0.94541,0.97298],[0.94635,0.96919,0.99203]],
    [334,0.9184,0.00027,0.16601,[0.91428,0.9403,0.96633],[0.90945,0.93633,0.9632],[0.92062,0.94819,0.97577],[0.94642,0.96925,0.99209]],
    [335,0.95398,0.0003,0.11725,[0.91393,0.93995,0.96597],[0.90872,0.9356,0.96248],[0.91783,0.94541,0.97298],[0.94642,0.96926,0.9921]],
    [336,0.96035,0.00032,0.16891,[0.9132,0.93923,0.96525],[0.9081,0.93498,0.96185],[0.91931,0.94689,0.97446],[0.94722,0.97006,0.9929]],
    [337,0.92912,0.00098,0.56239,[0.91198,0.938,0.96402],[0.91305,0.93992,0.9668],[0.91841,0.94598,0.97356],[0.94582,0.96866,0.9915]],
    [338,0.93932,0.00035,0.23714,[0.91347,0.93949,0.96551],[0.90861,0.93548,0.96236],[0.91947,0.94705,0.97463],[0.94723,0.97006,0.9929]],
    [339,0.9564,0.00042,0.24112,[0.91511,0.94113,0.96715],[0.90924,0.93611,0.96299],[0.91817,0.94574,0.97332],[0.94568,0.96851,0.99135]],
    [340,0.90479,0.00076,0.54791,[0.91358,0.9396,0.96562],[0.90954,0.93641,0.96329],[0.9211,0.94867,0.97625],[0.94552,0.96836,0.9912]],
    [341,0.9759,0.00113,0.67745,[0.9135,0.93952,0.96554],[0.90861,0.93548,0.96236],[0.92093,0.9485,0.97608],[0.94681,0.96965,0.99249]],
    [342,0.9241,0.00126,0.70799,[0.91281,0.93883,0.96485],[0.90861,0.93548,0.96236],[0.92206,0.94963,0.97721],[0.94612,0.96896,0.9918]],
    [343,0.92622,0.00129,0.74714,[0.91268,0.9387,0.96472],[0.90997,0.93684,0.96372],[0.92627,0.95385,0.98143],[0.94574,0.96858,0.99142]],
    [344,0.95015,0.00147,0.76839,[0.9126,0.93862,0.96464],[0.91072,0.9376,0.96447],[0.92853,0.95611,0.98368],[0.94676,0.9696,0.99244]],
    [345,0.90711,0.00037,0.31899,[0.91255,0.93857,0.96459],[0.90916,0.93603,0.96291],[0.92413,0.95171,0.97928],[0.94566,0.9685,0.99134]],
    [346,0.9224,0.00129,0.72652,[0.9127,0.93872,0.96474],[0.91045,0.93733,0.96421],[0.92365,0.95122,0.9788],[0.94576,0.9686,0.99144]],
    [347,0.93331,0.00256,0.91691,[0.91162,0.93764,0.96366],[0.91392,0.9408,0.96768],[0.93107,0.95865,0.98622],[0.94601,0.96885,0.99169]],
    [348,0.95111,0.00234,0.8895,[0.91114,0.93716,0.96318],[0.91435,0.94122,0.9681],[0.9337,0.96128,0.98885],[0.9466,0.96944,0.99228]],
    [349,0.9157,0.00145,0.776,[0.90984,0.93586,0.96188],[0.91398,0.94085,0.96773],[0.94041,0.96799,0.99557],[0.94588,0.96872,0.99156]],
    [350,0.90263,0.00115,0.70825,[0.90968,0.9357,0.96172],[0.90977,0.93665,0.96352],[0.93852,0.9661,0.99367],[0.94591,0.96875,0.99159]],
    [351,0.94699,0.00833,0.92234,[0.89934,0.92536,0.95138],[0.91609,0.94297,0.96984],[0.94319,0.97076,0.99834],[0.94688,0.96972,0.99256]],
    [352,0.94238,0.00235,0.87519,[0.9056,0.93162,0.95764],[0.92292,0.94979,0.97667],[0.93641,0.96399,0.99156],[0.94756,0.9704,0.99324]],
    [353,0.92461,0.00309,0.87193,[0.89785,0.92387,0.94989],[0.92653,0.95341,0.98028],[0.93702,0.9646,0.99217],[0.94769,0.97053,0.99337]],
    [354,0.93008,0.0037,0.90334,[0.90295,0.92898,0.955],[0.92674,0.95361,0.98049],[0.9343,0.96188,0.98946],[0.94826,0.9711,0.99394]],
    [355,0.94014,0.00219,0.79627,[0.90526,0.93128,0.95731],[0.92618,0.95305,0.97993],[0.93304,0.96062,0.98819],[0.94877,0.97161,0.99445]],
    [356,0.88672,0.00134,0.80791,[0.90128,0.9273,0.95333],[0.92425,0.95112,0.978],[0.93376,0.96133,0.98891],[0.9481,0.97094,0.99378]],
    [357,0.92449,0.00333,0.87117,[0.89829,0.92431,0.95033],[0.92852,0.9554,0.98228],[0.93394,0.96151,0.98909],[0.94895,0.97179,0.99463]],
    [358,0.94605,0.00754,0.97892,[0.90044,0.92646,0.95249],[0.93647,0.96335,0.99023],[0.93494,0.96252,0.99009],[0.9489,0.97174,0.99458]],
    [359,0.89402,0.0029,0.94994,[0.89903,0.92505,0.95107],[0.93881,0.96569,0.99257],[0.93413,0.96171,0.98929],[0.94802,0.97086,0.9937]],
    [360,0.8993,0.00383,0.96317,[0.89889,0.92491,0.95094],[0.93927,0.96614,0.99302],[0.93413,0.96171,0.98929],[0.94842,0.97126,0.9941]],
    [361,0.91488,0.01039,0.98885,[0.89589,0.92192,0.94794],[0.94096,0.96784,0.99471],[0.93413,0.96171,0.98929],[0.94834,0.97118,0.99402]],
    [362,0.87187,0.01023,0.98841,[0.88919,0.91521,0.94123],[0.94082,0.96769,0.99457],[0.93461,0.96219,0.98977],[0.94809,0.97093,0.99376]],
    [363,0.93085,0.02476,0.99364,[0.88689,0.91291,0.93893],[0.94058,0.96745,0.99433],[0.94565,0.97322,1.0008],[0.9485,0.97133,0.99417]],
    [364,0.87027,0.0525,0.99554,[0.88039,0.90641,0.93243],[0.94212,0.969,0.99587],[0.94576,0.97333,1.00091],[0.94779,0.97063,0.99347]],
    [365,0.92405,0.0463,0.99635,[0.8809,0.90692,0.93294],[0.94219,0.96906,0.99594],[0.94568,0.97325,1.00083],[0.94893,0.97177,0.99461]],
    [366,0.92308,0.29665,0.99662,[0.88529,0.91131,0.93733],[0.94215,0.96903,0.9959],[0.94549,0.97306,1.00064],[0.94911,0.97195,0.99479]],
    [367,0.91242,0.17163,0.99743,[0.87572,0.90174,0.92776],[0.94219,0.96906,0.99594],[0.94459,0.97216,0.99974],[0.94864,0.97148,0.99431]],
    [368,0.88784,0.31951,0.99738,[0.87033,0.89635,0.92237],[0.94171,0.96859,0.99546],[0.94459,0.97216,0.99974],[0.94847,0.97131,0.99415]],
    [369,0.84408,0.54696,0.99742,[0.86598,0.892,0.91802],[0.94383,0.97071,0.99759],[0.94459,0.97216,0.99974],[0.94822,0.97106,0.9939]],
    [370,0.90859,0.63437,0.99773,[0.88876,0.91478,0.94081],[0.94481,0.97169,0.99857],[0.9445,0.97208,0.99965],[0.94878,0.97162,0.99446]],
    [371,0.88054,0.78953,0.9979,[0.91645,0.94247,0.96849],[0.94503,0.97191,0.99879],[0.94462,0.9722,0.99977],[0.94902,0.97186,0.9947]],
    [372,0.96153,0.83556,0.99765,[0.91744,0.94346,0.96948],[0.94505,0.97193,0.9988],[0.9447,0.97228,0.99985],[0.948,0.97084,0.99368]],
    [373,0.86501,0.95197,0.99796,[0.94093,0.96695,0.99297],[0.94505,0.97192,0.9988],[0.94458,0.97216,0.99974],[0.94814,0.97098,0.99382]],
    [374,0.84224,0.95691,0.99801,[0.93801,0.96403,0.99005],[0.94484,0.97171,0.99859],[0.94458,0.97216,0.99974],[0.94841,0.97125,0.99408]],
    [375,0.7727,0.97267,0.99801,[0.94478,0.9708,0.99682],[0.94484,0.97171,0.99859],[0.94443,0.97201,0.99959],[0.94718,0.97002,0.99286]]
  ];
})();
