"""Hicore synthetic fleet: a small hydraulic-circuit model per machine.

Plan step 3 ("physics generator, on your laptop"). Every reading moves only because a physical
cause moves it: ambient heat, duty, viscosity, leakage, clogging, dust, rain, altitude, faults.
Readings are produced only while the engine runs, like a real unit (ignition on).

Usage:  python3 hicore_sim.py FLEET_JSON OUT_DIR [--days 30] [--dt 60] [--seed 7]
"""
import argparse, csv, gzip, json, math, os, random

# ---------------------------------------------------------------- site physics
# amb_mean / amb_swing: daily mean and half-swing of air temperature (deg C), coldest at 05:00.
# p_atm: air pressure (bar abs) from altitude. dust: particle ingress relative to Chennai.
# wet: water ingress relative to Chennai. start: shift start hour. work_prob: chance a day is worked.
SITE_PHYS = {
    "chn": dict(amb_mean=31, amb_swing=4, dust=1.0, wet=1.0, start=7, work_prob=0.95),
    "jsm": dict(amb_mean=41, amb_swing=6, dust=1.35, wet=0.4, start=6, work_prob=0.95),
    "leh": dict(amb_mean=-4, amb_swing=10, dust=0.9, wet=0.5, start=8, work_prob=0.9),
    "mum": dict(amb_mean=31, amb_swing=3, dust=0.9, wet=1.2, start=8, work_prob=0.95),
    "kjr": dict(amb_mean=27, amb_swing=5, dust=1.45, wet=1.0, start=6, work_prob=0.97),
    "ghy": dict(amb_mean=26, amb_swing=3, dust=0.8, wet=1.45, start=8, work_prob=0.85),
    "pdp": dict(amb_mean=29, amb_swing=3, dust=0.8, wet=1.1, start=9, work_prob=0.6),
}

# Machine size: theoretical pump flow at rated speed (L/min) and a leakage/vibration scale.
SIZE = {"14 t excavator": dict(q=77.0, k=0.7), "20 t excavator": dict(q=110.0, k=1.0),
        "40 t mining excavator": dict(q=220.0, k=2.0)}

# Operating states: (engine rpm, pump pressure rise demand bar, heat load fraction, mean dwell minutes)
STATES = {"dig": (1850, 205, 1.0, 6), "travel": (1700, 120, 0.55, 2), "idle": (1000, 25, 0.15, 3)}
NEXT = {"dig": [("idle", .55), ("travel", .45)], "travel": [("dig", .8), ("idle", .2)],
        "idle": [("dig", .75), ("travel", .25)]}


def p_atm(alt_m):
    """Barometric formula, isothermal approximation: p = p0 * exp(-h / 8400 m)."""
    return 1.013 * math.exp(-(alt_m or 0) / 8400.0)


def viscosity_cst(t_c, factor=1.0):
    """ISO VG 46 oil, Walther equation log log(v + 0.7) = A - B log T, fitted to 46 cSt @ 40 C, 6.8 cSt @ 100 C."""
    T = max(t_c, -30) + 273.15
    y1, y2 = math.log10(math.log10(46.7)), math.log10(math.log10(7.5))
    B = (y1 - y2) / (math.log10(373.15) - math.log10(313.15))
    A = y1 + B * math.log10(313.15)
    return (10 ** (10 ** (A - B * math.log10(T))) - 0.7) * factor


def severity(day, fault, days):
    """Fault growth: 0 before onset, then ((d - onset) / (span)) ** ex, capped at s_end.
    s_end comes from how far the dashboard's health fell: (base - today) / 60."""
    if not fault or day < fault["onset"]:
        return 0.0
    span = max(1e-6, (days - 1) - fault["onset"])
    return fault["s_end"] * min(1.0, ((day - fault["onset"]) / span)) ** fault["ex"]


class Machine:
    def __init__(self, m, site, rnd):
        self.m, self.site, self.r = m, site, rnd
        self.ph = SITE_PHYS[m["site"]]
        self.size = SIZE[m["type"]]
        self.patm = p_atm(site["altitude_m"])
        # Manufacturing spread: every coefficient a few percent different, per machine.
        sp = lambda: rnd.gauss(1.0, 0.03)
        self.k_leak, self.k_suct, self.k_filt, self.k_vib, self.k_heat = sp(), sp(), sp(), sp(), sp()
        self.T = self.ph["amb_mean"] - self.ph["amb_swing"]  # oil starts at night ambient
        self.water = 25.0 * self.ph["wet"]
        self.clog = 1.0 + rnd.random() * 0.3   # filter part-way through its life
        self.state, self.dwell = "idle", 0.0
        self.op_hours = float(m["hours"])
        self.seq = 0
        f = m.get("fault")
        self.fault = None
        if f:
            self.fault = dict(kind=f["kind"], onset=f["onset_day"], ex=f["curve_exponent"],
                              s_end=max(0.1, min(1.0, (m["health_base"] - f["health_today"]) / 60.0)))

    def water_eq(self, s_water, warm):
        """Equilibrium water saturation (%): 25 % x site wetness, lower when the oil is warm, raised by a leak."""
        base = 25.0 * self.ph["wet"] * ((1 - 0.008 * max(0.0, self.T - 45)) if warm else 1.0)
        return min(100.0, base * (1 + 1.6 * s_water))

    def ambient(self, hour):
        return self.ph["amb_mean"] + self.ph["amb_swing"] * math.sin(2 * math.pi * (hour - 11) / 24)

    def step_state(self, dt_min):
        self.dwell -= dt_min
        if self.dwell <= 0:
            r, acc = self.r.random(), 0.0
            for nxt, p in NEXT[self.state]:
                acc += p
                if r <= acc:
                    self.state = nxt
                    break
            self.dwell = self.r.expovariate(1.0 / STATES[self.state][3])

    def step(self, t_hours, day, running, dt_s):
        """Advance the physics by dt_s seconds. Returns a frame dict if the engine is running."""
        hour = t_hours % 24
        amb = self.ambient(hour)
        s = severity(day, self.fault, self.days)
        kind = self.fault["kind"] if self.fault else None
        sev = lambda k: s if kind == k else 0.0

        if running:
            self.step_state(dt_s / 60)
            rpm0, rise0, load, _ = STATES[self.state]
        else:
            rpm0, rise0, load = 0, 0, 0.0

        # Oil temperature: C dT/dt = heat in - cooler(T) - tank losses. Cooler bypass shut below ~35 C (thermostat),
        # cooler fins packed with dust when overheating develops.
        cool_ok = 1.0 - 0.8 * sev("heat")
        thermo = min(1.0, max(0.05, (self.T - 35.0) / 10.0))
        ua_cool = (1.0 * thermo * cool_ok) if running else 0.08
        heat_in = 32.0 * load * self.k_heat * (1 + 0.15 * sev("pump"))
        dTdt = (heat_in - (ua_cool + 0.15) * (self.T - amb)) / 23.0   # per minute
        self.T += dTdt * dt_s / 60

        if not running:
            # Parked: the oil drifts slowly toward the air's moisture; nothing is reported.
            self.water += (self.water_eq(sev("water"), warm=False) - self.water) * dt_s / (48 * 3600)
            return None

        visc = viscosity_cst(self.T, 1.0 + 0.1 * sev("oil"))
        rpm = rpm0 * self.r.gauss(1.0, 0.01)
        wear = 1.0 + 0.9 * sev("pump")
        rise = rise0 * self.r.gauss(1.0, 0.05) * (1 - 0.12 * sev("pump"))

        # Pump: internal leakage is laminar, so it grows with pressure and falls with viscosity.
        case = 4.0 * self.size["k"] * self.k_leak * (rise / 205.0) * (30.0 / visc) * wear * (1 + 0.15 * sev("cav"))
        q_th = self.size["q"] * rpm / 1850.0
        flow = max(0.0, q_th - 2.5 * case)

        # Suction: laminar plus turbulent loss in the inlet hose; low oil level loses tank head.
        level = 75.0 * (1 + 0.0007 * (self.T - 40)) * (1 - 0.15 * sev("cav"))
        qn = flow / self.size["k"]
        pin = -(2.3e-5 * visc * qn + 8e-6 * qn * qn) * self.k_suct * (1 + 1.1 * sev("cav")) - (75 - level) * 0.004
        pin = max(pin, -(self.patm - 0.1))   # cannot pull below a near-vacuum: the oil cavitates instead
        p_abs = self.patm + pin

        # Air: dissolved air comes out of solution as inlet absolute pressure falls; a leaking suction hose draws it in.
        air = 1.5 + 0.5 * math.exp((0.75 - p_abs) / 0.2) + 6.0 * sev("cav")

        # Filter: laminar flow through the element, dP proportional to viscosity x flow x clogging; bypass opens at 3.5 bar.
        self.clog += 2e-5 * self.ph["dust"] * dt_s / 60
        clog = self.clog * (1 + 2.5 * sev("filter"))
        dp = min(3.5, 0.4 / 3000.0 * visc * qn * clog * self.k_filt)
        bypass = dp >= 3.49

        # Particles: ingress (dust, wear metal, water-driven corrosion) against removal by the filter.
        ingress = self.ph["dust"] * (1 + 1.8 * sev("contam") + 0.3 * sev("water") + 0.2 * sev("pump"))
        capture = 0.5 * (1 - 0.38 * sev("filter")) * (0.3 if bypass else 1.0)
        part = 180.0 * ingress * (0.5 / capture)

        # Water: the oil moves toward an equilibrium set by the air's moisture (breather) and by leaks
        # (worn seal, rain); warm oil holds that equilibrium lower. Time constant about 12 h.
        self.water += (self.water_eq(sev("water"), warm=True) - self.water) * dt_s / (12 * 3600)

        vib = (1.4 * self.k_vib * self.size["k"] ** 0.3 * (rpm / 1850) ** 1.5 * (0.6 + 0.4 * rise / 205)
               * (1 + 1.1 * sev("pump")) + 0.15 * max(0.0, air - 2.0))

        fin = 1.6 * (flow / self.size["q"]) + dp * 0.6
        self.op_hours += dt_s / 3600
        self.seq += 1
        n = self.r.gauss
        return {
            "state": self.state,
            "op_hours": round(self.op_hours, 3),
            "oil_temperature_c": round(self.T + n(0, 0.3), 1),
            "oil_flow_lpm": round(flow * n(1, 0.008), 1),
            "oil_level_pct": round(level + n(0, 0.3), 1),
            "pump_vibration_rms_mm_s": round(vib * n(1, 0.04), 2),
            "pump_case_drain_flow_lpm": round(case * n(1, 0.02), 2),
            "oil_particles_ge_4um_per_ml": round(part * n(1, 0.05)),
            "pump_inlet_pressure_bar_g": round(pin + n(0, 0.005), 3),
            "pump_outlet_pressure_bar_g": round(pin + rise + n(0, 0.5), 1),
            "filter_inlet_pressure_bar_g": round(fin + n(0, 0.01), 2),
            "filter_outlet_pressure_bar_g": round(fin - dp + n(0, 0.01), 2),
            "oil_water_saturation_pct": round(self.water + n(0, 0.5), 1),
            "oil_air_index": round(air * n(1, 0.03), 2),
            "engine_speed_rpm": round(rpm),
            "_label_fault": kind if s > 0 else "none",
            "_label_severity": round(s, 3),
        }


FIELDS = ["oil_temperature_c", "oil_flow_lpm", "oil_level_pct", "pump_vibration_rms_mm_s",
          "pump_case_drain_flow_lpm", "oil_particles_ge_4um_per_ml", "pump_inlet_pressure_bar_g",
          "pump_outlet_pressure_bar_g", "filter_inlet_pressure_bar_g", "filter_outlet_pressure_bar_g",
          "oil_water_saturation_pct", "oil_air_index", "engine_speed_rpm"]


def apply_sensor_problems(m, rows, end_h):
    """Non-hydraulic problems from the dashboard: disconnected, stuck, silent, still learning."""
    sp = m.get("sensor_problem")
    per_h = int(3600 / DT[0])
    if sp and sp["channel"] == "Oil temperature":       # disconnected: DS18B20-style -127 C for the last 5 operating hours
        for r in rows[-5 * per_h:]:
            r["oil_temperature_c"] = -127.0
    if sp and sp["channel"] == "Oil flow":              # stuck at 96 L/min for the last 6 operating hours
        for r in rows[-6 * per_h:]:
            r["oil_flow_lpm"] = 96.0
    if m.get("no_data_minutes"):                         # silent for the last N minutes
        rows = [r for r in rows if r["t_h"] <= end_h - m["no_data_minutes"] / 60]
    if m.get("learning_hours") is not None:             # fitted recently: keep only its last N operating hours
        keep = m["learning_hours"]
        rows = rows[-int(keep * 3600 / DT[0]):] if rows else rows
        for r in rows:
            r["op_hours"] = round(r["op_hours"] - rows[0]["op_hours"], 3)
    return rows


DT = [60]


def simulate(fleet, days, dt_s, seed):
    DT[0] = dt_s
    sites = {s["id"]: s for s in fleet["sites"]}
    out = {}
    for i, m in enumerate(fleet["machines"]):
        rnd = random.Random(seed * 1000 + i)
        mc = Machine(m, sites[m["site"]], rnd)
        mc.days = days
        hpd = sites[m["site"]]["hours_per_day"]
        rows, steps = [], int(days * 86400 / dt_s)
        day_plan = {}
        for k in range(steps):
            t_h = k * dt_s / 3600
            day = int(t_h // 24)
            if day not in day_plan:   # this day's shift: worked or not, start and length
                worked = rnd.random() < mc.ph["work_prob"]
                start = mc.ph["start"] + rnd.uniform(-0.5, 0.5)
                length = max(1.0, hpd * rnd.uniform(0.85, 1.1))
                day_plan[day] = (worked, start, start + length)
            worked, a, b = day_plan[day]
            running = worked and a <= (t_h % 24) < b
            fr = mc.step(t_h, day, running, dt_s)
            if fr:
                fr["t_h"] = round(t_h, 4)
                fr["day"] = day
                rows.append(fr)
        out[m["id"]] = apply_sensor_problems(m, rows, days * 24)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("fleet")
    ap.add_argument("out")
    ap.add_argument("--days", type=int, default=30)
    ap.add_argument("--dt", type=int, default=60)
    ap.add_argument("--seed", type=int, default=7)
    a = ap.parse_args()
    fleet = json.load(open(a.fleet))
    data = simulate(fleet, a.days, a.dt, a.seed)
    os.makedirs(a.out, exist_ok=True)
    cols = ["t_h", "day", "state", "op_hours"] + FIELDS + ["_label_fault", "_label_severity"]
    labels = {}
    for mid, rows in data.items():
        with gzip.open(os.path.join(a.out, f"{mid}.csv.gz"), "wt", newline="") as fh:
            w = csv.DictWriter(fh, fieldnames=cols)
            w.writeheader()
            for r in rows:
                w.writerow({c: r[c] for c in cols})
        m = next(x for x in fleet["machines"] if x["id"] == mid)
        labels[mid] = {"site": m["site"], "type": m["type"], "rows": len(rows),
                       "fault": m.get("fault"), "sensor_problem": m.get("sensor_problem"),
                       "no_data_minutes": m.get("no_data_minutes"), "learning_hours": m.get("learning_hours")}
    json.dump({"days": a.days, "dt_s": a.dt, "seed": a.seed, "machines": labels},
              open(os.path.join(a.out, "labels.json"), "w"), indent=1)
    print("wrote", len(data), "machines,", sum(len(r) for r in data.values()), "rows")


if __name__ == "__main__":
    main()
