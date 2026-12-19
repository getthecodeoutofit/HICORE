// The hydraulic-circuit model of one excavator, ported line by line from cloud/lambdas/sim/hicore_sim.py
// (class Machine) so the outside sender produces the same kind of readings as the cloud simulator.
// Every reading moves only because a physical cause moves it: ambient heat, duty, viscosity, leakage, clogging,
// dust, rain, altitude, and the planted fault. Keep the two files in step if either changes.

// amb_mean / amb_swing: daily mean and half-swing of air temperature (°C), coldest at 05:00.
// dust, wet: particle and water ingress relative to Chennai.
export const SITE_PHYS = {
  chn: { amb_mean: 31, amb_swing: 4, dust: 1.0, wet: 1.0 },
  jsm: { amb_mean: 41, amb_swing: 6, dust: 1.35, wet: 0.4 },
  leh: { amb_mean: -4, amb_swing: 10, dust: 0.9, wet: 0.5 },
  mum: { amb_mean: 31, amb_swing: 3, dust: 0.9, wet: 1.2 },
  kjr: { amb_mean: 27, amb_swing: 5, dust: 1.45, wet: 1.0 },
  ghy: { amb_mean: 26, amb_swing: 3, dust: 0.8, wet: 1.45 },
  pdp: { amb_mean: 29, amb_swing: 3, dust: 0.8, wet: 1.1 }
};
const SIZE = { '14 t excavator': { q: 77.0, k: 0.7 }, '20 t excavator': { q: 110.0, k: 1.0 }, '40 t mining excavator': { q: 220.0, k: 2.0 } };
// Operating states: [engine rpm, pump pressure rise demand (bar), heat load fraction, mean dwell (minutes)]
const STATES = { dig: [1850, 205, 1.0, 6], travel: [1700, 120, 0.55, 2], idle: [1000, 25, 0.15, 3] };
const NEXT = { dig: [['idle', 0.55], ['travel', 0.45]], travel: [['dig', 0.8], ['idle', 0.2]], idle: [['dig', 0.75], ['travel', 0.25]] };

// Seeded random numbers: the same seed gives the same sequence, so a retried minute repeats exactly.
export function rng(seedText) {
  let h = 1779033703 ^ seedText.length;
  for (let i = 0; i < seedText.length; i++) { h = Math.imul(h ^ seedText.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  const random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  let spare = null;
  const gauss = (mu, sigma) => {             // Box-Muller
    if (spare !== null) { const z = spare; spare = null; return mu + sigma * z; }
    let u = 0; while (u === 0) u = random();
    const v = random(), r = Math.sqrt(-2 * Math.log(u));
    spare = r * Math.sin(2 * Math.PI * v);
    return mu + sigma * r * Math.cos(2 * Math.PI * v);
  };
  const expovariate = lambd => -Math.log(1 - random()) / lambd;
  return { random, gauss, expovariate };
}

const pAtm = alt => 1.013 * Math.exp(-(alt || 0) / 8400);       // barometric formula, isothermal approximation

// ISO VG 46 oil, Walther equation log log(v + 0.7) = A − B log T, fitted to 46 cSt @ 40 °C and 6.8 cSt @ 100 °C.
export function viscosity(tC, factor = 1) {
  const T = Math.max(tC, -30) + 273.15;
  const y1 = Math.log10(Math.log10(46.7)), y2 = Math.log10(Math.log10(7.5));
  const B = (y1 - y2) / (Math.log10(373.15) - Math.log10(313.15)), A = y1 + B * Math.log10(313.15);
  return (10 ** (10 ** (A - B * Math.log10(T))) - 0.7) * factor;
}

function severity(day, fault, days) {          // 0 before onset, then growing to s_end on the last day
  if (!fault || day < fault.onset) return 0;
  const span = Math.max(1e-6, (days - 1) - fault.onset);
  return fault.s_end * Math.min(1, (day - fault.onset) / span) ** fault.ex;
}

export class Machine {
  constructor(m, alt) {
    this.m = m;
    this.ph = SITE_PHYS[m.site];
    this.size = SIZE[m.type];
    this.patm = pAtm(alt);
    [this.k_leak, this.k_suct, this.k_filt, this.k_vib, this.k_heat] = m.k;
    this.T = this.ph.amb_mean - this.ph.amb_swing;
    this.water = 25 * this.ph.wet;
    this.clog = m.k[5];
    this.state = 'idle'; this.dwell = 0;
    this.op_hours = m.hours; this.seq = 0;
    this.days = 30;
    const f = m.fault;
    this.fault = f ? { kind: f.kind, onset: f.onset_day, ex: f.curve_exponent,
      s_end: Math.max(0.1, Math.min(1, (m.health_base - f.health_today) / 60)) } : null;
  }
  waterEq(sWater, warm) {
    const base = 25 * this.ph.wet * (warm ? 1 - 0.008 * Math.max(0, this.T - 45) : 1);
    return Math.min(100, base * (1 + 1.6 * sWater));
  }
  ambient(hour) { return this.ph.amb_mean + this.ph.amb_swing * Math.sin(2 * Math.PI * (hour - 11) / 24); }
  stepState(dtMin, r) {
    this.dwell -= dtMin;
    if (this.dwell <= 0) {
      const x = r.random(); let acc = 0;
      for (const [nxt, p] of NEXT[this.state]) { acc += p; if (x <= acc) { this.state = nxt; break; } }
      this.dwell = r.expovariate(1 / STATES[this.state][3]);
    }
  }
  // Advance the physics by dtS seconds with the engine running; returns one frame of readings.
  step(tHours, day, dtS, r) {
    const hour = ((tHours % 24) + 24) % 24, amb = this.ambient(hour);
    const s = severity(day, this.fault, this.days), kind = this.fault ? this.fault.kind : null;
    const sev = k => (kind === k ? s : 0);
    this.stepState(dtS / 60, r);
    const [rpm0, rise0, load] = STATES[this.state];

    // Oil temperature: C dT/dt = heat in − cooler(T) − tank losses; thermostat shuts the cooler below ~35 °C.
    const coolOk = 1 - 0.8 * sev('heat'), thermo = Math.min(1, Math.max(0.05, (this.T - 35) / 10));
    const uaCool = thermo * coolOk, heatIn = 32 * load * this.k_heat * (1 + 0.15 * sev('pump'));
    this.T += ((heatIn - (uaCool + 0.15) * (this.T - amb)) / 23) * dtS / 60;

    const visc = viscosity(this.T, 1 + 0.1 * sev('oil'));
    const rpm = rpm0 * r.gauss(1, 0.01), wear = 1 + 0.9 * sev('pump');
    const rise = rise0 * r.gauss(1, 0.05) * (1 - 0.12 * sev('pump'));
    // Pump: internal leakage is laminar, so it grows with pressure and falls with viscosity.
    const kSize = this.size.k;
    const caseFlow = 4 * kSize * this.k_leak * (rise / 205) * (30 / visc) * wear * (1 + 0.15 * sev('cav'));
    const flow = Math.max(0, this.size.q * rpm / 1850 - 2.5 * caseFlow);
    // Suction: laminar plus turbulent loss in the inlet hose; low oil level loses tank head.
    const level = 75 * (1 + 0.0007 * (this.T - 40)) * (1 - 0.15 * sev('cav'));
    const qn = flow / kSize;
    let pin = -(2.3e-5 * visc * qn + 8e-6 * qn * qn) * this.k_suct * (1 + 1.1 * sev('cav')) - (75 - level) * 0.004;
    pin = Math.max(pin, -(this.patm - 0.1));
    const pAbs = this.patm + pin;
    const air = 1.5 + 0.5 * Math.exp((0.75 - pAbs) / 0.2) + 6 * sev('cav');
    // Filter: dP ∝ viscosity × flow × clogging; the bypass opens at 3.5 bar.
    this.clog += 2e-5 * this.ph.dust * dtS / 60;
    const clog = this.clog * (1 + 2.5 * sev('filter'));
    const dp = Math.min(3.5, 0.4 / 3000 * visc * qn * clog * this.k_filt), bypass = dp >= 3.49;
    // Particles: ingress against removal by the filter.
    const ingress = this.ph.dust * (1 + 1.8 * sev('contam') + 0.3 * sev('water') + 0.2 * sev('pump'));
    const capture = 0.5 * (1 - 0.38 * sev('filter')) * (bypass ? 0.3 : 1);
    const part = 180 * ingress * (0.5 / capture);
    // Water moves toward an equilibrium set by the breather and leaks; time constant about 12 h.
    this.water += (this.waterEq(sev('water'), true) - this.water) * dtS / (12 * 3600);
    const vib = 1.4 * this.k_vib * kSize ** 0.3 * (rpm / 1850) ** 1.5 * (0.6 + 0.4 * rise / 205)
      * (1 + 1.1 * sev('pump')) + 0.15 * Math.max(0, air - 2);
    const fin = 1.6 * (flow / this.size.q) + dp * 0.6;
    this.op_hours += dtS / 3600;
    this.seq += 1;
    const g = r.gauss, rd = (v, n) => Math.round(v * 10 ** n) / 10 ** n;
    return {
      state: this.state, op_hours: rd(this.op_hours, 3),
      oil_temperature_c: rd(this.T + g(0, 0.3), 1), oil_flow_lpm: rd(flow * g(1, 0.008), 1),
      oil_level_pct: rd(level + g(0, 0.3), 1), pump_vibration_rms_mm_s: rd(vib * g(1, 0.04), 2),
      pump_case_drain_flow_lpm: rd(caseFlow * g(1, 0.02), 2), oil_particles_ge_4um_per_ml: Math.round(part * g(1, 0.05)),
      pump_inlet_pressure_bar_g: rd(pin + g(0, 0.005), 3), pump_outlet_pressure_bar_g: rd(pin + rise + g(0, 0.5), 1),
      filter_inlet_pressure_bar_g: rd(fin + g(0, 0.01), 2), filter_outlet_pressure_bar_g: rd(fin - dp + g(0, 0.01), 2),
      oil_water_saturation_pct: rd(this.water + g(0, 0.5), 1), oil_air_index: rd(air * g(1, 0.03), 2),
      engine_speed_rpm: Math.round(rpm)
    };
  }
}
