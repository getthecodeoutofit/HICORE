"""Hicore health models (plan section 6). Pure numpy, so it runs in a plain Lambda with the AWS numpy layer.

Layer 1, each machine's own normal
  For every indicator, physics fixes the FORM of the relation (case drain grows with pressure rise and falls with
  oil viscosity, filter pressure drop grows with viscosity x flow, ...) and this machine's first 50 operating hours
  fix the NUMBERS (a least-squares fit). A reading's residual is how far it sits from what this machine should read
  right now, in units of this machine's own scatter. Residuals are averaged per hour (noise falls, drift stays),
  each component's health comes from how far its residuals have drifted, and all indicators together give one
  distance from normal (a Mahalanobis distance).

Layer 2, learning across the fleet
  Because residuals are relative to each machine's own normal, a fault looks the same on any machine.
  Each day a window of the last 7 days is summarised as features (level and slope of every residual).
  A softmax (multinomial logistic) regression trained on the labelled training fleet gives the probability of each
  fault type; a pattern library of early-stage signatures names the closest past cases ("learned from n ...").
"""
import math
import numpy as np

FIELDS = ["oil_temperature_c", "oil_flow_lpm", "oil_level_pct", "pump_vibration_rms_mm_s",
          "pump_case_drain_flow_lpm", "oil_particles_ge_4um_per_ml", "pump_inlet_pressure_bar_g",
          "pump_outlet_pressure_bar_g", "filter_inlet_pressure_bar_g", "filter_outlet_pressure_bar_g",
          "oil_water_saturation_pct", "oil_air_index", "engine_speed_rpm"]

# Indicator: (label on the dashboard, log model?, sign that means "worse")
IND = {
    "case":  ("Pump case drain flow (internal leakage)", True, +1),
    "flow":  ("Oil flow at this engine speed", True, -1),
    "vib":   ("Pump vibration", True, +1),
    "dp":    ("Filter pressure drop", True, +1),
    "pin":   ("Suction at the pump inlet", False, -1),
    "air":   ("Air in the oil", True, +1),
    "temp":  ("Oil temperature, against this site's other machines", False, +1),
    "part":  ("Particles in the oil", True, +1),
    "water": ("Water in the oil", True, +1),
    "level": ("Oil level", False, -1),
}
NAMES = list(IND)
FAULTS = ["none", "pump", "filter", "contam", "heat", "cav", "water", "oil"]
FAULT_NAME = {"pump": "Pump wear", "filter": "Return filter clogging", "contam": "Oil contamination",
              "heat": "Overheating", "cav": "Pump cavitation", "water": "Water ingress", "oil": "Oil ageing"}
# Which indicators make up each dashboard part (part_scores) and which way each one goes when that part degrades.
PARTS = {"pump": {"case": +1, "flow": -1, "vib": +1},
         "filter": {"dp": +1},
         "oil": {"part": +1, "water": +1, "case": -1},
         "heat": {"temp": +1},
         "cav": {"pin": -1, "air": +1, "level": -1}}
PART_OF = {"pump": "pump", "filter": "filter", "contam": "oil", "heat": "heat", "cav": "cav", "water": "oil", "oil": "oil"}
BASELINE_HOURS = 50.0      # learning period, the dashboard's learning bar
WINDOW_DAYS = 7


def viscosity_cst(t):
    """ISO VG 46 oil (Walther equation); the same physics the plan uses. t in deg C, numpy array."""
    T = np.maximum(t, -30.0) + 273.15
    y1, y2 = math.log10(math.log10(46.7)), math.log10(math.log10(7.5))
    B = (y1 - y2) / (math.log10(373.15) - math.log10(313.15))
    A = y1 + B * math.log10(313.15)
    return 10 ** (10 ** (A - B * np.log10(T))) - 0.7


# ------------------------------------------------------------------ sensor checks
VALID = {"oil_temperature_c": (-40, 150), "oil_flow_lpm": (0, 600), "oil_level_pct": (0, 100),
         "pump_vibration_rms_mm_s": (0, 50), "pump_case_drain_flow_lpm": (0, 60),
         "oil_particles_ge_4um_per_ml": (0, 1e6), "pump_inlet_pressure_bar_g": (-1, 5),
         "pump_outlet_pressure_bar_g": (-1, 450), "filter_inlet_pressure_bar_g": (-1, 20),
         "filter_outlet_pressure_bar_g": (-1, 20), "oil_water_saturation_pct": (0, 100),
         "oil_air_index": (0, 100), "engine_speed_rpm": (0, 3500)}
LABEL = {"oil_temperature_c": "Oil temperature", "oil_flow_lpm": "Oil flow", "oil_level_pct": "Oil level",
         "pump_vibration_rms_mm_s": "Pump vibration", "pump_case_drain_flow_lpm": "Pump case drain flow",
         "oil_particles_ge_4um_per_ml": "Particles", "pump_inlet_pressure_bar_g": "Pump inlet pressure",
         "pump_outlet_pressure_bar_g": "Pump outlet pressure", "filter_inlet_pressure_bar_g": "Filter inlet pressure",
         "filter_outlet_pressure_bar_g": "Filter outlet pressure", "oil_water_saturation_pct": "Water in oil",
         "oil_air_index": "Air in oil", "engine_speed_rpm": "Engine speed"}


def sensor_faults(d, recent=30, rig=False):
    """Readings that cannot be physics: out of range (a disconnected probe reads -127 C) or frozen while the
    engine speed moves (a stuck sensor). Returns {field: (value, reason)} judged on the last `recent` rows."""
    out = {}
    n = len(d["engine_speed_rpm"])
    if n == 0:
        return out
    tail = slice(max(0, n - recent), n)
    rpm = d["engine_speed_rpm"][tail]
    for f, (lo, hi) in VALID.items():
        v = d[f][tail]
        if rig and f in ("pump_case_drain_flow_lpm", "oil_water_saturation_pct") and np.isnan(v).all():
            continue
        if rig and f in ("pump_inlet_pressure_bar_g", "filter_outlet_pressure_bar_g") and np.all(v == 0):
            continue
        bad = ~np.isfinite(v) | (v < lo) | (v > hi)
        if bad.mean() > 0.5:
            out[f] = (float(v[-1]), f"{v[-1]:g} is outside what this sensor can physically read, "
                                    "the usual sign of a disconnected or failed sensor")
            continue
        if len(v) >= 20 and f != "engine_speed_rpm" and np.ptp(v) == 0 and np.ptp(rpm) > 50:
            out[f] = (float(v[-1]), f"has read exactly {v[-1]:g} for the last {len(v)} minutes while the "
                                    "engine speed changed, the usual sign of a stuck sensor")
    return out


# ------------------------------------------------------------------ layer 1: design of each normal model
def _terms(d, bad):
    """Physics inputs for every indicator. bad = set of fields judged faulty (left out of the fits)."""
    T = d["oil_temperature_c"].astype(float)
    rpm = np.maximum(d["engine_speed_rpm"].astype(float), 1.0)
    pin = d["pump_inlet_pressure_bar_g"]
    rise = np.maximum(d["pump_outlet_pressure_bar_g"] - pin, 1.0)
    flow = np.maximum(d["oil_flow_lpm"], 0.5)
    dp = np.maximum(d["filter_inlet_pressure_bar_g"] - d["filter_outlet_pressure_bar_g"], 0.01)
    visc = viscosity_cst(T)
    lv, lr, lrpm, lf = np.log(visc), np.log(rise), np.log(rpm), np.log(flow)
    one = np.ones_like(T)
    st = d["state"]
    dig, trav = (st == "dig").astype(float), (st == "travel").astype(float)
    hr = d["hour_of_day"]
    sh, ch = np.sin(2 * np.pi * hr / 24), np.cos(2 * np.pi * hr / 24)
    steady = d["run_min"] >= 45          # oil temperature has settled after a start
    terms = {
        # y, X, rows usable, fields it depends on
        "case":  (np.log(np.maximum(d["pump_case_drain_flow_lpm"], 1e-3)), [one, lr, lv], dig > 0,
                  {"pump_case_drain_flow_lpm", "oil_temperature_c", "pump_outlet_pressure_bar_g"}),
        "flow":  (lf, [one, lrpm, lr, lv], (dig + trav) > 0, {"oil_flow_lpm", "engine_speed_rpm", "oil_temperature_c"}),
        "vib":   (np.log(np.maximum(d["pump_vibration_rms_mm_s"], 1e-3)), [one, lrpm, rise / 205.0], one > 0,
                  {"pump_vibration_rms_mm_s", "engine_speed_rpm", "pump_outlet_pressure_bar_g"}),
        "dp":    (np.log(dp), [one, lv, lf], (dp < 3.45) & (dig > 0),
                  {"filter_inlet_pressure_bar_g", "filter_outlet_pressure_bar_g", "oil_temperature_c", "oil_flow_lpm"}),
        "pin":   (pin, [one, visc * flow / 100.0, (flow / 100.0) ** 2], (dig + trav) > 0,
                  {"pump_inlet_pressure_bar_g", "oil_temperature_c", "oil_flow_lpm"}),
        "air":   (np.log(np.maximum(d["oil_air_index"], 1e-3)), [one, pin, pin ** 2], one > 0,
                  {"oil_air_index", "pump_inlet_pressure_bar_g"}),
        # Oil temperature against the other machines on the same site at the same time (the plan's "machine or
        # site?" check): weather and time of day cancel, a failing cooler on this machine does not.
        "temp":  (T - d.get("site_T", np.full_like(T, np.nan)), [one, dig, trav], steady, {"oil_temperature_c"}),
        "part":  (np.log(np.maximum(d["oil_particles_ge_4um_per_ml"], 1.0)), [one], one > 0,
                  {"oil_particles_ge_4um_per_ml"}),
        "water": (np.log(np.maximum(d["oil_water_saturation_pct"], 0.1)), [one, T / 50.0], one > 0,
                  {"oil_water_saturation_pct", "oil_temperature_c"}),
        "level": (d["oil_level_pct"], [one, T / 50.0], one > 0, {"oil_level_pct", "oil_temperature_c"}),
    }
    out = {}
    for k, (y, X, use, needs) in terms.items():
        ok = use & np.isfinite(y)
        if needs & bad:
            ok = ok & False
        out[k] = (y, np.column_stack(X), ok)
    return out


def fit_normal(d, bad=frozenset()):
    """Fit this machine's own normal on its first BASELINE_HOURS of operation.
    Returns {indicator: {beta, sigma, hour_sd}} plus the covariance of hourly residuals."""
    base = (d["op_hours"] - d["op_hours"][0]) <= BASELINE_HOURS
    terms = _terms(d, set(bad))
    model = {"ind": {}, "baseline_hours": float(min(BASELINE_HOURS, d["op_hours"][-1] - d["op_hours"][0]))}
    for k, (y, X, ok) in terms.items():
        m = ok & base
        if m.sum() < 60:
            continue
        beta, *_ = np.linalg.lstsq(X[m], y[m], rcond=None)
        res = y[m] - X[m] @ beta
        sigma = float(np.std(res)) or 1e-6
        model["ind"][k] = {"beta": beta.tolist(), "sigma": sigma}
    # Scatter of hourly means in the baseline: what one normal hour looks like.
    z = residuals(model, d, bad)
    hz = hourly(d, z)
    hb = [h for h in hz if h["op_hours"] - d["op_hours"][0] <= BASELINE_HOURS]
    for k in model["ind"]:
        v = np.array([h["z"][k] for h in hb if h["z"].get(k) is not None])
        model["ind"][k]["hour_sd"] = float(max(np.std(v), 0.15)) if len(v) > 5 else 0.5
    return model


def residuals(model, d, bad=frozenset()):
    """Residual of every reading in units of this machine's scatter: z = (reading - expected) / sigma."""
    terms = _terms(d, set(bad))
    z = {}
    for k, p in model["ind"].items():
        y, X, ok = terms[k]
        e = X @ np.array(p["beta"])
        zz = (y - e) / p["sigma"]
        zz[~ok] = np.nan
        z[k] = zz
    return z


def expected_values(model, d, bad=frozenset()):
    """Latest reading divided by what this machine should read now (the dashboard's evidence ratio)."""
    terms = _terms(d, set(bad))
    out = {}
    for k, p in model["ind"].items():
        y, X, ok = terms[k]
        idx = np.where(ok)[0]
        if len(idx) == 0:
            continue
        i = idx[-10:]
        e = X[i] @ np.array(p["beta"])
        if IND[k][1]:
            ratio = float(np.exp(np.mean(y[i] - e)))
        else:
            ratio = float(np.mean(y[i]) / np.mean(e)) if abs(np.mean(e)) > 1e-6 else 1.0
        out[k] = ratio
    return out


def hourly(d, z):
    """Average residuals per operating hour: noise falls by about sqrt(60), a drift stays."""
    key = np.floor(d["t_h"]).astype(int)
    hours = []
    for h in np.unique(key):
        m = key == h
        if m.sum() < 15:
            continue
        zz = {}
        for k, v in z.items():
            w = v[m]
            w = w[np.isfinite(w)]
            zz[k] = float(w.mean()) if len(w) >= 10 else None
        hours.append({"h": int(h), "op_hours": float(d["op_hours"][m][-1]), "z": zz})
    return hours


# ------------------------------------------------------------------ layer 1: health
def part_drift(hz_window, model):
    """For each part: how far its indicators have moved in the 'worse' direction, in units of one normal hour,
    averaged over the window. 0 = normal."""
    out = {}
    for part, inds in PARTS.items():
        vals = []
        for k, sgn in inds.items():
            if k not in model["ind"]:
                continue
            v = [h["z"][k] for h in hz_window if h["z"].get(k) is not None]
            if not v:
                continue
            vals.append(max(0.0, sgn * float(np.mean(v)) / model["ind"][k]["hour_sd"]))
        out[part] = max(vals) if vals else 0.0
    return out


def health_from_drift(drift, cal):
    """Health 0-100 per part from drift; cal[part] = (d0, k) learned on the training fleet."""
    h = {}
    for p, dv in drift.items():
        d0, k = cal.get(p, (2.0, 8.0))
        h[p] = float(100.0 * math.exp(-max(0.0, dv - d0) / k))
    return h


def mahalanobis(hz_window, model, cov):
    """One distance from normal for all indicators together. Indicators that normally move together count once."""
    ks = [k for k in NAMES if k in model["ind"] and k in cov["keys"]]
    v = []
    for k in ks:
        vals = [h["z"][k] for h in hz_window if h["z"].get(k) is not None]
        v.append(float(np.mean(vals)) / model["ind"][k]["hour_sd"] if vals else 0.0)
    idx = [cov["keys"].index(k) for k in ks]
    C = np.array(cov["C"])[np.ix_(idx, idx)]
    x = np.array(v)
    return float(np.sqrt(max(0.0, x @ np.linalg.solve(C, x))))


# ------------------------------------------------------------------ layer 2: window features
def features(hz, model, end_h, days=WINDOW_DAYS):
    """Summary of the last `days` days of hourly residuals: level (last 2 days) and slope (per day) of each
    indicator, in units of one normal hour. Indicators this machine can't measure are 0 (no evidence)."""
    w = [h for h in hz if end_h - 24 * days < h["h"] <= end_h]
    recent = [h for h in w if h["h"] > end_h - 48]
    f = []
    for k in NAMES:
        sd = model["ind"].get(k, {}).get("hour_sd")
        pts = [(h["h"], h["z"][k]) for h in w if sd and h["z"].get(k) is not None]
        lv = [h["z"][k] for h in recent if sd and h["z"].get(k) is not None]
        level = float(np.mean(lv)) / sd if lv else 0.0
        if len(pts) >= 6:
            t = np.array([p[0] for p in pts]) / 24.0
            y = np.array([p[1] for p in pts]) / sd
            slope = float(np.polyfit(t - t.mean(), y, 1)[0])
        else:
            slope = 0.0
        f += [level, slope]
    return np.array(f)


FEATURE_NAMES = [f"{k}_{s}" for k in NAMES for s in ("level", "slope")]


def _squash(X):
    """Signed log: keeps the sign of a drift but stops one huge value from dominating."""
    return np.sign(X) * np.log1p(np.abs(X))


def train_softmax(X, y, n_classes, l2=1e-2, iters=3000, lr=0.5, weights=None):
    """Multinomial logistic regression by full-batch gradient descent. Returns (W, b, mean, sd)."""
    Xs = _squash(X)
    mu, sd = Xs.mean(0), Xs.std(0) + 1e-6
    Z = (Xs - mu) / sd
    n, p = Z.shape
    W, b = np.zeros((p, n_classes)), np.zeros(n_classes)
    Y = np.eye(n_classes)[y]
    w = np.ones(n) if weights is None else weights
    w = w / w.mean()
    for _ in range(iters):
        L = Z @ W + b
        L -= L.max(1, keepdims=True)
        P = np.exp(L)
        P /= P.sum(1, keepdims=True)
        G = (P - Y) * w[:, None] / n
        W -= lr * (Z.T @ G + l2 * W)
        b -= lr * G.sum(0)
    return W, b, mu, sd


def predict_softmax(clf, x):
    z = (_squash(x) - np.array(clf["mu"])) / np.array(clf["sd"])
    L = z @ np.array(clf["W"]) + np.array(clf["b"])
    L -= L.max()
    P = np.exp(L)
    return P / P.sum()


def match_patterns(lib, x, kind=None):
    """Nearest signatures by cosine similarity of the squashed feature vectors."""
    if not lib:
        return []
    v = _squash(x)
    nv = np.linalg.norm(v) + 1e-9
    out = []
    for s in lib:
        if kind and s["kind"] != kind:
            continue
        u = _squash(np.array(s["x"]))
        out.append((float(v @ u / (nv * (np.linalg.norm(u) + 1e-9))), s))
    out.sort(key=lambda t: -t[0])
    return out


# ------------------------------------------------------------------ table helpers
def columns_from_rows(rows, t_h_key=None):
    """rows: list of dicts (CSV rows or stored readings). Adds hour_of_day, run_min (minutes since the engine
    started), and t_h (hours on a common clock)."""
    d = {f: np.array([float(r[f]) if r.get(f) not in (None, "") else np.nan for r in rows]) for f in FIELDS}
    # A reading that can't be physics (out of range) or a sensor frozen at one value for 20+ minutes while the
    # engine speed moves is not evidence about the machine: blank it so no model learns from it.
    rpm = d["engine_speed_rpm"]
    for f, (lo, hi) in VALID.items():
        v = d[f]
        v[(v < lo) | (v > hi)] = np.nan
        if f == "engine_speed_rpm" or len(v) < 20:
            continue
        same = np.concatenate([[False], v[1:] == v[:-1]])
        run = np.zeros(len(v), int)
        for i in range(1, len(v)):
            run[i] = run[i - 1] + 1 if same[i] else 0
        stuck = run >= 19
        for i in np.where(stuck)[0]:
            j0 = i - run[i]
            if np.ptp(rpm[j0:i + 1]) > 50:
                v[j0:i + 1] = np.nan
    d["state"] = np.array([r.get("state", "dig") for r in rows])
    d["op_hours"] = np.array([float(r["op_hours"]) for r in rows])
    d["t_h"] = np.array([float(r[t_h_key]) for r in rows]) if t_h_key else d["op_hours"].copy()
    d["hour_of_day"] = np.array([float(r.get("hour_of_day", float(r[t_h_key]) % 24 if t_h_key else 12)) for r in rows])
    gap = np.diff(d["t_h"], prepend=-1.0) * 60 > 5
    run = np.zeros(len(rows))
    for i in range(len(rows)):
        run[i] = 0 if gap[i] else run[i - 1] + 1
    d["run_min"] = run
    if rows and "_label_fault" in rows[0]:
        d["_lab"], d["_sev"] = labels_from_rows(rows)
    return d


def add_site_temp(ds, site_of):
    """For each machine, the median settled oil temperature of the OTHER machines on its site, per 10 minutes."""
    by_site = {}
    for mid, d in ds.items():
        b = np.floor(d["t_h"] * 6).astype(int)
        ok = np.isfinite(d["oil_temperature_c"]) & (d["run_min"] >= 45)
        by_site.setdefault(site_of[mid], []).append((mid, b, d["oil_temperature_c"], ok))
    for site, lst in by_site.items():
        for mid, b, T, ok in lst:
            pool = {}
            for mid2, b2, T2, ok2 in lst:
                if mid2 == mid:
                    continue
                for k, t in zip(b2[ok2], T2[ok2]):
                    pool.setdefault(int(k), []).append(float(t))
            med = {k: float(np.median(v)) for k, v in pool.items()}
            ds[mid]["site_T"] = np.array([med.get(int(k), np.nan) for k in b])
    return ds


def labels_from_rows(rows):
    return np.array([r.get("_label_fault", "none") for r in rows]), \
        np.array([float(r.get("_label_severity", 0) or 0) for r in rows])
