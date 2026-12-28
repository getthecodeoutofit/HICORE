/* HICORE sample fleet.
   Synthetic data used for demos and pitches: 22 machines on 7 sites, each site chosen to test
   different operating conditions. Every time below is relative to the moment the page opens,
   so "last data 1 min ago" stays true. Machines from the HICORE cloud are added by js/api.js. */
(function () {
  'use strict';
  const HC = (window.HC = window.HC || {});

  /* Problems, in the owner's words. ev = a reading divided by this machine's normal level (1 = normal). */
  HC.F = {
    pump: { pat: 'Pump wear', short: 'Pump wearing out', sent: 'The hydraulic pump is wearing out.', job: 'Inspect and overhaul the main pump',
      what: 'The pump is leaking internally, so it works harder for the same output. A worn pump sheds metal into the oil, which spreads the damage to valves and cylinders.',
      ev: [['Pump case drain flow (internal leakage)', 1.9], ['Pump vibration', 2.1], ['Pump pressure rise at the same speed', 0.88], ['Oil flow', 0.9]],
      todo: ['Book a pump inspection and overhaul.', 'Until then, keep it on lighter work and avoid long heavy digging.', 'Ask for an oil sample during the service to check for metal particles.'] },
    filter: { pat: 'Return filter clogging', short: 'Return filter clogging', sent: 'The return filter is clogging.', job: 'Replace the return filter',
      what: 'The return filter is filling with dirt. Once it blocks, its bypass opens and unfiltered oil goes round the system.',
      ev: [['Filter pressure drop', 3.5], ['Particles in the oil', 1.6], ['Oil flow', 0.95]],
      todo: ['Replace the return filter at the next stop.', 'Check the filter element for metal or rubber pieces and photograph it.', 'No change to work is needed before then.'] },
    contam: { pat: 'Oil contamination', short: 'Dirty hydraulic oil', sent: 'The hydraulic oil is getting dirty.', job: 'Take an oil sample, change the filter, flush if confirmed',
      what: 'Particles are building up in the oil. Dirty oil wears the pump and valves faster and blocks the filter.',
      ev: [['Particles in the oil', 2.8], ['Filter pressure drop', 1.4], ['Pump vibration', 1.05]],
      todo: ['Take an oil sample and send it for a particle count.', 'Change the return filter.', 'If the sample confirms contamination, change the oil and flush the system.'] },
    heat: { pat: 'Overheating', short: 'Oil running hot', sent: 'The hydraulic oil is running hot, even for this site.', job: 'Clean the oil cooler, check the fan belt',
      what: 'Hot oil thins out and ages faster, which raises leakage and wears seals.',
      ev: [['Oil temperature, against this site’s normal', 1.3], ['Oil thickness', 0.7], ['Pump pressure rise', 0.96]],
      todo: ['Clean the oil cooler fins; dust packs them quickly here.', 'Check the cooling fan and its belt.', 'Check the oil level.'] },
    cav: { pat: 'Pump cavitation', short: 'Air getting into the pump', sent: 'Air is getting into the pump.', job: 'Top up the oil, check the suction hose and clamps',
      what: 'Bubbles form at the pump inlet and collapse inside it, which erodes the pump. It is usually caused by low oil or a loose suction hose.',
      ev: [['Air in the oil', 3.0], ['Suction at the pump inlet', 2.1], ['Pump vibration', 1.5]],
      todo: ['Top up the hydraulic oil.', 'Check the suction hose and its clamps for leaks.', 'Watch the trend for a day after the fix.'] },
    water: { pat: 'Water ingress', short: 'Water in the oil', sent: 'Water is getting into the hydraulic oil.', job: 'Drain water from the tank, check the breather and seals, test the oil',
      what: 'Rainwater is entering through the tank breather or a worn seal. Water in oil causes rust and breaks down lubrication, which wears the pump.',
      ev: [['Water in the oil', 2.4], ['Particles in the oil', 1.3], ['Oil level', 1.0]],
      todo: ['Drain water from the bottom of the tank.', 'Check the tank breather and the cylinder rod seals.', 'Send an oil sample to confirm the water content.'] },
    oil: { pat: 'Oil degradation', short: 'Oil condition degrading', sent: 'The hydraulic oil is degrading.', job: 'Arrange a lab oil analysis; check water, oil grade and cooling',
      what: 'The oil’s viscosity, water content or acid number is drifting. Degraded oil lubricates poorly and wears the pump faster.',
      ev: [['Water in the oil', 1.4], ['Oil acid number', 1.3], ['Oil viscosity', 1.1]],
      todo: ['Send an oil sample for lab analysis.', 'Check for water getting in and confirm the oil grade.', 'Check the cooling system.'] }
  };

  /* The parts HICORE scores. Several problem types belong to one part. */
  HC.PARTS = [['pump', 'Pump'], ['filter', 'Return filter'], ['oil', 'Oil condition (cleanliness, water, ageing)'], ['heat', 'Oil temperature'], ['cav', 'Air in the pump']];
  HC.PART_OF = { pump: 'pump', filter: 'filter', contam: 'oil', water: 'oil', oil: 'oil', heat: 'heat', cav: 'cav' };
  /* Fleet learning (Layer 2). A pattern alert names the fault, how many machines of the same model the pattern was
     learned from, and the model:  "Pump wear pattern, seen before in four 20-tonne excavators".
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
    const word = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][n] || n;
    return `${HC.F[f].pat} pattern, seen before in ${word} ${model} excavator${n === 1 ? '' : 's'}`;
  };

  /* Customers. Every machine ID starts with its customer's code. HCL is HICORE's own lab (the test rig). */
  HC.CUSTOMERS = [
    { code: 'SEM', name: 'Sample Earthmovers' }, { code: 'SMN', name: 'Sample Mining' }, { code: 'SIP', name: 'Sample Infra' },
    { code: 'HCL', name: 'HICORE lab' }
  ];
  HC.CUST = Object.fromEntries(HC.CUSTOMERS.map(c => [c.code, c]));

  /* HICORE-certified mechanics. base = where they live and work from; covers = the sites they travel to. */
  HC.MECHS = [
    { id: 'M-01', phone: '+1 202 555 0101', name: 'Shyam Sundar', base: 'chn', covers: ['chn', 'lab'] },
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

  /* What each problem costs: fixed early (e) against left to break (b), from today's prices r (HC.market.rates: the
     market-driven price of each item, moved by the costs recorded on jobs, plus the owner's downtime cost r.down).
     downE = days the machine is down for the early fix (so a recorded job cost, which covers parts and labour, can be
     compared like for like). */
  HC.COST = {
    pump: { e: r => r.ovh + r.down, b: r => r.rep + r.oil + 5 * r.down, downE: 1, et: 'Pump overhaul + 1 day down', bt: 'New pump + oil change + 5 days down' },
    filter: { e: r => r.filter + 0.25 * r.down, b: r => r.oil + r.filter + 2 * r.down, downE: 0.25, et: 'New filter + 2 hours', bt: 'Filter bypasses: oil change + filter + 2 days down' },
    contam: { e: r => r.oil + r.filter + r.down, b: r => r.ovh + r.oil + r.filter + 3 * r.down, downE: 1, et: 'Oil change + filter + 1 day', bt: 'Pump overhaul + oil change + filter + 3 days down' },
    heat: { e: r => r.cool + 0.25 * r.down, b: r => r.oil + 2 * r.down, downE: 0.25, et: 'Cooler cleaning + 2 hours', bt: 'Oil change + 2 days down' },
    cav: { e: r => r.top + 0.5 * r.down, b: r => r.ovh + 3 * r.down, downE: 0.5, et: 'Top-up and clamps + half a day', bt: 'Pump overhaul + 3 days down' },
    water: { e: r => r.oil / 2 + r.filter + 0.5 * r.down, b: r => r.ovh + r.oil + 3 * r.down, downE: 0.5, et: 'Drain, part oil change, filter + half a day', bt: 'Pump overhaul + oil change + 3 days down' },
    oil: { e: r => r.oil + 0.5 * r.down, b: r => r.ovh + r.oil + 3 * r.down, downE: 0.5, et: 'Oil change + half a day', bt: 'Pump overhaul + oil change + 3 days down' }
  };
  /* A day with the machine down: the owner's own figure (Settings), a sample value until they set it. */
  HC.DOWN0 = 18000;
  /* Machine sizes. Prices scale from the 20-tonne class by pump size and oil volume (estimates until jobs are recorded). */
  HC.CLS = {
    '14 t excavator': { name: '14-tonne excavators', ex: 'Tata Hitachi EX130 class', f: { oil: 0.7, rep: 0.85, ovh: 0.8, filter: 0.85, top: 0.9, cool: 0.9 } },
    '20 t excavator': { name: '20-tonne excavators', ex: 'Tata Hitachi EX200, JCB JS200–JS220 class', f: { oil: 1, rep: 1, ovh: 1, filter: 1, top: 1, cool: 1 } },
    '40 t mining excavator': { name: '40-tonne mining excavators', ex: 'large mining class', f: { oil: 1.8, rep: 2.4, ovh: 2, filter: 1.6, top: 1.3, cool: 1.3 } }
  };
  HC.clsOf = type => HC.CLS[type] || HC.CLS['20 t excavator'];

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
    { id: 'lab', lead: { name: 'Deepak Kumar', phone: '+1 202 555 0118' }, lat: 12.97, lon: 80.22, region: 'South', name: 'Chennai operations centre', short: 'Chennai', amb: 'Indoors', alt: null, env: 'Hydraulic monitoring', sig: 'Wi-Fi', hpd: 8, n: {} }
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
  HC.R0 = { down: 18000, oil: 45000, filter: 4500, ovh: 110000, rep: 320000, cool: 3000, top: 2500 };
  HC.machineName = id => String(id).replace(/^hicore-node-([1-5])$/, 'Excavator $1');

  // Display order, label, unit, precision, demo field and matching cloud field.
  // The ISO estimate and particle count are different measures of contamination.
  const channels = [
    ['flow', 'Oil flow', 'L/min', 1, 'oil_flow_lpm', 'flow_lpm'],
    ['temp', 'Oil temperature', '°C', 1, 'oil_temperature_c', 'oil_temp_c'],
    ['dp', 'Filter pressure differential', 'bar', 2, 'filter_delta_p_bar', 'filter_dp_bar'],
    ['rise', 'Pump pressure differential', 'bar', 2, 'pump_pressure_rise_bar', 'pump_dp_bar'],
    ['level', 'Hydraulic oil level', '%', 1, 'oil_level_pct', 'oil_level_pct'],
    ['vib', 'Pump vibration', 'mm/s', 2, 'pump_vibration_rms_mm_s', 'vibration_rms_mms'],
    ['part', 'Oil contamination', 'particles/mL', 0, 'oil_particles_ge_4um_per_ml', 'oil_cleanliness_iso4um']
  ];
  HC.rigChannels = channels.map(([key, label, unit, precision, , field]) =>
    [key, label, key === 'part' ? 'ISO (est.)' : unit, key === 'part' ? 1 : precision, field]);
  HC.demoChannels = channels.map(c => c[0] === 'part' ? HC.rigChannels.find(x => x[0] === 'part') : c);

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
    const more = m.st === 'plan' || m.st === 'act' ? m.also || [] : [];                            /* each further fault adds its own pattern, as far as its part's health has fallen */
    const sev = m.k == null ? 1 : m.k, v = k => more.reduce((a, x) => a * (1 + (((HC.FM[x.f] || {})[k] || 1) - 1) * Math.min(1, (100 - (x.h == null ? 60 : x.h)) / 60)), N[k] * (1 + ((mul[k] || 1) - 1) * sev)), r = {};   /* m.k: how far the problem has got, 1 = the full pattern */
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
    { id: 'SEM-0007', fit: 13, s: 'mum', type: T20, hrs: 1460, watch: 'filter', base: 90, last: 6, today: '6 h, loading' },
    { id: 'SMN-0001', fit: 14, s: 'kjr', type: T40, hrs: 9120, base: 89, last: 1, today: '11 h, ore loading' },
    { id: 'SMN-0002', fit: 15, s: 'kjr', type: T40, hrs: 8890, base: 92, last: 3, today: '11 h, ore loading', dips: [[24, 66]] },
    { id: 'SMN-0003', fit: 16, s: 'kjr', type: T40, hrs: 9650, f: 'pump', also: [{ f: 'contam', h: 64 }], base: 93, on: 10, fin: 55, ex: 1.1, last: 2, today: '11 h, ore loading', why: 'It is the only one of the five machines on this face that has drifted from the site median, so the problem is this machine, not the site.' },
    { id: 'SMN-0004', fit: 17, s: 'kjr', type: T40, hrs: 7310, base: 90, last: 1, today: '10.5 h, ore loading' },
    { id: 'SMN-0005', fit: 18, s: 'kjr', type: T40, hrs: 6880, base: 91, last: 2, today: '11 h, ore loading', sensor: 'Oil flow', sensorVal: 'Stuck at 96 L/min for 6 h', sensorWhy: 'The reading has not changed for 6 hours while the pump was working, so the sensor is probably stuck.' },
    { id: 'SIP-0002', fit: 19, s: 'ghy', type: T20, hrs: 3340, f: 'water', base: 95, on: 11, fin: 62, ex: 1, last: 3, today: '7 h, embankment work', why: 'The water reading started rising after three days of heavy rain.' },
    { id: 'SIP-0006', fit: 20, s: 'ghy', type: T14, hrs: 2870, watch: 'cav', base: 89, last: 2, today: '7 h, embankment work' },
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
      /* A fixed state (the demo replay) replaces the worked-out history, condition and service window. */
      if (m.fix) { m.hi = m.fix.hi; m.h = m.fix.h; }
      /* Part scores: health = 100 x (1 - the worst part score). */
      const top = 1 - m.h / 100; m.sc = {}; m.scKind = 'score';
      HC.PARTS.forEach(([p]) => { m.sc[p] = Math.min(top, 0.02 + r() * 0.1); });
      m.sc[m.f ? HC.PART_OF[m.f] : HC.PARTS[Math.floor(r() * HC.PARTS.length)][0]] = top;
      (m.also || []).forEach(x => { m.sc[HC.PART_OF[x.f]] = Math.max(m.sc[HC.PART_OF[x.f]], 1 - x.h / 100); });
      if (m.fix) {
        m.st = m.fix.st; m.svc = m.fix.svc || null; m.why = m.fix.why || null; m.pr = null;
        if (m.svc && m.svc.kind === 'days') {
          /* The chart's projection: health reaches the breakdown line within the service window. */
          const tg = 20, mid = (m.svc.lo + m.svc.hi) / 2;
          m.lo = m.svc.lo; m.hiD = m.svc.hi;
          m.pr = { s: (m.h - tg) / Math.max(0.5, mid), v: m.h, tg, dF: m.svc.lo, dM: mid, dS: m.svc.hi };
        }
      } else HC.project(m);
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
    { id: 'AL-228', ago: 1910, m: 'SIP-0003', st: 'plan', f: 'heat', pat: 1, s: 'seen' },
    { id: 'AL-227', ago: 2770, m: 'SIP-0002', st: 'plan', f: 'water', pat: 1, s: 'seen' },
    { id: 'AL-226', ago: 3515, m: 'SIP-0001', st: 'plan', f: 'cav', pat: 1, s: 'new' },
    { id: 'AL-225', ago: 4305, m: 'SEM-0004', st: 'nd', msg: 'No data for 15 minutes; the unit has been silent since', s: 'new' },
    { id: 'AL-224', ago: 4370, m: 'SEM-0003', st: 'plan', f: 'pump', pat: 1, s: 'job', job: 'JB-104' },
    { id: 'AL-209', ago: 7468, m: 'SMN-0002', st: 'plan', f: 'filter', pat: 1, s: 'closed', job: 'JB-103' },
    { id: 'AL-201', ago: 17263, m: 'SEM-0006', st: 'plan', f: 'cav', pat: 1, s: 'closed', job: 'JB-101' }
  ];
  /* due / done are whole days from today (negative = in the past). */
  HC.J0 = [
    { id: 'JB-104', m: 'SEM-0003', f: 'pump', task: HC.F.pump.job, dueIn: 1, mech: 'M-01', who: 'Shyam Sundar', cert: true, conf: true, note: 'Pump wear alert. Please check the case drain and vibration.', s: 'sched' },
    { id: 'JB-103', m: 'SMN-0002', f: 'filter', task: HC.F.filter.job, dueIn: -4, doneIn: -4, mech: 'M-04', who: 'Ghanshyam', cert: true, rep: { found: 'Return filter element loaded with fine dust; bypass valve not yet open.', did: 'Replaced the return filter, checked the breather.', parts: 'Return filter element', fault: 'filter' }, cost: 5200, s: 'done' },
    { id: 'JB-101', m: 'SEM-0006', f: 'cav', task: HC.F.cav.job, dueIn: -11, doneIn: -11, mech: 'M-01', who: 'Shyam Sundar', cert: true, rep: { found: 'Suction hose clamp loose; oil level 12 mm below the mark.', did: 'Tightened the clamp, topped up the oil.', parts: 'Hose clamp', fault: 'cav' }, cost: 2200, s: 'done' }
  ];
})();
