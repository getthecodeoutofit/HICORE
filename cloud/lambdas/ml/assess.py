"""Live assessment (plan step 7): turns each machine's newest readings into the status the dashboard reads.

Runs every minute. Nothing here touches AWS: the Lambda handler (hicore-assess) loads the state and the new
readings, calls step(), and stores what comes back. The same code builds the starting state from history.

Per machine the state keeps
  model     its own normal (layer 1), fitted once from its first 50 operating hours
  hz        hourly mean residuals for the last 8 days (what both layers read)
  cur       running sums for the hour in progress
  tail      the last 30 readings (one a minute), for the stuck-sensor check
  hist      overall and per-part health after each finished hour (for the trend and the service window)
  daily     health at the end of each day (the dashboard's 30-day chart)
"""
import datetime as dt, math
import numpy as np
import hicore_ml as M

IST = dt.timezone(dt.timedelta(hours=5, minutes=30))
T0 = dt.datetime(2026, 11, 15, tzinfo=IST)          # the clock the history and the simulator share
KEEP_HOURS = 8 * 24
TAIL = 30
NODATA_MIN = 15
MODEL_NAME = {"20 t excavator": "20-tonne", "14 t excavator": "14-tonne", "40 t mining excavator": "40-tonne mining"}
SVC_PARTS = ("pump", "filter", "oil")
SHOW = ["oil_temperature_c", "oil_flow_lpm", "oil_level_pct", "pump_vibration_rms_mm_s", "pump_case_drain_flow_lpm",
        "oil_particles_ge_4um_per_ml", "pump_inlet_pressure_bar_g", "pump_outlet_pressure_bar_g",
        "filter_inlet_pressure_bar_g", "filter_outlet_pressure_bar_g", "oil_water_saturation_pct", "oil_air_index",
        "engine_speed_rpm"]
UNIT = {"oil_temperature_c": "°C", "oil_flow_lpm": "L/min"}


def t_h_of(ts):
    t = dt.datetime.fromisoformat(ts.replace("Z", "+00:00"))
    return (t - T0).total_seconds() / 3600


def iso(t_h):
    t = T0 + dt.timedelta(seconds=round(t_h * 3600))
    return t.astimezone(dt.timezone.utc).isoformat().replace("+00:00", "Z")


def _r(x, n=3):
    return None if x is None or not math.isfinite(x) else round(float(x), n)


# ------------------------------------------------------------------ hourly bookkeeping
def _add_rows(ms, d, idx, z, keep=KEEP_HOURS):
    """Fold rows idx (already scored) into the hour in progress; close hours as the clock passes them.
    Returns the hours closed."""
    closed = []
    for i in idx:
        h = int(math.floor(d["t_h"][i]))
        cur = ms.get("cur")
        if cur and h != cur["h"]:
            hz = _close(cur)
            if hz:
                ms["hz"].append(hz)
                closed.append(hz)
            cur = None
        if not cur:
            cur = {"h": h, "n": 0, "s": {}, "c": {}, "op": 0.0}
        cur["n"] += 1
        cur["op"] = float(d["op_hours"][i])
        # Operating hours this unit has seen (one kept reading = one running minute). The machine's own hour
        # meter can be reset or re-entered; this clock only goes forward.
        ms["hours_seen"] = ms.get("hours_seen", 0.0) + 1 / 60
        cur["seen"] = ms["hours_seen"]
        for k, v in z.items():
            if math.isfinite(v[i]):
                cur["s"][k] = cur["s"].get(k, 0.0) + float(v[i])
                cur["c"][k] = cur["c"].get(k, 0) + 1
        ms["cur"] = cur
    if closed:
        last = ms["hz"][-1]["h"]
        ms["hz"] = [h for h in ms["hz"] if h["h"] > last - keep]
    return closed


def _close(cur):
    """Same rule as hicore_ml.hourly(): an hour needs 15 readings, an indicator 10 valid ones."""
    if cur["n"] < 15:
        return None
    return {"h": cur["h"], "op_hours": cur["op"], "seen": cur.get("seen"),
            "z": {k: (cur["s"][k] / cur["c"][k] if cur["c"].get(k, 0) >= 10 else None) for k in M.NAMES}}


# ------------------------------------------------------------------ the assessment at the end of an hour
def _assess_hour(ms, bundle, end_h):
    """Both layers on the hourly residuals up to end_h. Writes ms['a'] (latest) and appends to ms['hist']."""
    model = ms["model"]
    hz = ms["hz"]
    win = [h for h in hz if end_h - 48 < h["h"] <= end_h]
    drift = M.part_drift(win, model)
    parts = M.health_from_drift(drift, bundle["cal"])
    overall = min(parts.values())
    x = M.features(hz, model, end_h)
    P = M.predict_softmax(bundle["clf"], x)
    top = M.FAULTS[int(P.argmax())]
    op = win[-1].get("seen") if win else (hz[-1].get("seen") if hz else None)
    ms["a"] = {"h": end_h, "health": overall, "parts": parts, "drift": drift, "top": top, "p": float(P.max()),
               "x": [round(v, 4) for v in x.tolist()]}
    if op is not None:
        ms.setdefault("hist", []).append({"op": op, "h": end_h, "health": round(overall, 2),
                                          "parts": {p: round(v, 2) for p, v in parts.items()}})
        ms["hist"] = [e for e in ms["hist"] if e["h"] > end_h - KEEP_HOURS]
    day = int(math.floor((end_h - 1) / 24))         # the hour that ended at end_h belongs to this day
    ms.setdefault("daily", {})[str(day)] = round(overall, 1)
    if len(ms["daily"]) > 40:
        for k in sorted(ms["daily"], key=int)[:-40]:
            del ms["daily"][k]


def _hours_to(hist, part, now_health, target):
    """Operating hours until health reaches target, from the trend of the last 3 days. None if not falling."""
    pts = [(e["op"], e["health"] if part is None else e["parts"].get(part)) for e in hist[-72:]]
    pts = [(o, v) for o, v in pts if v is not None]
    if len(pts) < 12 or now_health <= target:
        return None
    o = np.array([p[0] for p in pts]); v = np.array([p[1] for p in pts])
    if np.ptp(o) < 4:
        return None
    slope = float(np.polyfit(o - o.mean(), v, 1)[0])      # health per operating hour
    if slope > -0.02:
        return None
    return (now_health - target) / -slope


def _risk(T):
    """Chance of needing service within 10, 25, 50, 100 operating hours if about T hours remain."""
    if T is None:
        return [0.005, 0.01, 0.02, 0.04]
    if T <= 0:
        return [0.9, 0.95, 0.98, 0.99]
    s = 0.5                                               # spread of the estimate (log scale)
    return [round(min(0.99, max(0.005, 0.5 * (1 + math.erf((math.log(h) - math.log(T)) / (s * math.sqrt(2)))))), 3)
            for h in (10, 25, 50, 100)]


# ------------------------------------------------------------------ the status the dashboard reads
def status(mid, ms, bundle, meta, now_t_h):
    a = ms.get("a") or {}
    last = ms.get("last_t_h")
    learning = None
    if ms.get("hours_seen") is not None:
        done = ms["hours_seen"]
        if done < M.BASELINE_HOURS:
            learning = {"hours_done": round(done, 1), "hours_needed": M.BASELINE_HOURS}
    health = a.get("health")
    parts = a.get("parts") or {}
    silent = last is None or (now_t_h - last) * 60 > NODATA_MIN
    problem = None
    if a and not learning and a["top"] != "none" and a["p"] >= 0.5:
        problem = a["top"]
    if silent:
        cond = "nodata"
    elif learning or health is None:
        cond = "ok"
    else:
        cond = "act" if health < 40 else "plan" if health < 70 else "ok"
    item = {"machine_id": mid, "assessed_at": iso(now_t_h), "last_reading_at": iso(last) if last is not None else None,
            "condition": cond, "health": _r(health, 1) if not learning else None,
            "problem": problem, "placeholder": False, "model_version": bundle.get("version", "v1")}
    # 30-day chart: one value per day, a day with no readings carries the day before.
    daily = ms.get("daily") or {}
    if daily and not learning:
        days = sorted(int(k) for k in daily)
        series, prev = [], None
        for dday in range(days[-1] - 29, days[-1] + 1):
            v = daily.get(str(dday), prev)
            if v is not None:
                series.append(v)
            prev = v
        item["health_daily"] = series
    item["part_scores"] = {p: _r(1 - parts[p] / 100, 3) for p in M.PARTS if p in parts} if parts else None
    hist = ms.get("hist") or []
    item["inspect_now"] = bool(health is not None and not learning and not silent and health < 25)
    item["service_hours"] = None
    if health is not None and not learning and not item["inspect_now"] and cond in ("act", "plan"):
        T = _hours_to(hist, None, health, 40 if health >= 40 else 20)
        if T is not None:
            item["service_hours"] = [max(1, round(0.7 * T)), max(2, round(1.4 * T))]
    if parts and not learning:
        item["component_risk"] = {p: _risk(0 if parts[p] <= 40 else _hours_to(hist, p, parts[p], 40)) for p in SVC_PARTS}
    # Evidence: the indicators that moved most in the 'worse' direction, as now / normal.
    ev = []
    ratios = ms.get("ratios") or {}
    drift_by_ind = ms.get("ind_drift") or {}
    if health is not None and health < 85 and not learning:
        focus = M.PARTS[M.PART_OF[problem]] if problem else {k: M.IND[k][2] for k in M.NAMES}
        cand = sorted(((drift_by_ind.get(k, 0.0), k) for k in focus), reverse=True)
        for dv, k in cand[:3]:
            if dv >= 1.0 and k in ratios:
                ev.append([M.IND[k][0], round(ratios[k], 2)])
    item["evidence"] = ev
    sf = ms.get("sensor_fault")
    item["sensor_fault"] = sf
    item["learning"] = learning
    item["readings"] = ms.get("readings")
    item["normal"] = ms.get("normal")
    item["engine_hours"] = _r(ms.get("last_op"), 1)
    item["queued_readings"] = 0
    # Fleet pattern (layer 2): the past cases this machine's last week most resembles.
    if problem:
        lib = [s for s in bundle["patterns"] if s["kind"] == problem]
        same = [s for s in lib if s["size"] == meta["type"]]
        use, model = (same, MODEL_NAME.get(meta["type"], meta["type"])) if len(same) >= 2 else (lib, None)
        sims = M.match_patterns(use, np.array(a["x"]))
        n = len(use)
        msg = (f"{M.FAULT_NAME[problem]} pattern detected, learned from {n} "
               f"{model + ' ' if model else ''}excavators that developed this issue")
        item["pattern"] = {"fault": problem, "learned_from": n, "model": model, "message": msg,
                           "probability": round(a["p"], 2),
                           "closest": [{"machine": s["machine"], "similarity": round(c, 2)} for c, s in sims[:3]]}
        item["note"] = msg + "."
    else:
        item["pattern"] = None
        item["note"] = None
    if sf and not learning:
        extra = f"Health is judged from the other sensors until the {sf['sensor'].lower()} sensor is fixed."
        item["note"] = (item["note"] + " " + extra) if item["note"] else extra
    return item


# ------------------------------------------------------------------ one run
def _rows_from_frames(frames):
    out = []
    for f in frames:
        r = {k: f.get(k) for k in M.FIELDS}
        r["state"] = f.get("state") or "dig"
        r["op_hours"] = f.get("op_hours")
        r["t_h"] = t_h_of(f["ts"])
        out.append(r)
    return out


def one_per_minute(frames, after_t_h=None):
    """A Hicore unit sends a reading every 10 s; the models were built on one a minute. Keep the first of each minute."""
    keep, seen = [], set()
    last_min = int(math.floor(after_t_h * 60 + 1e-6)) if after_t_h is not None else None
    for f in sorted(frames, key=lambda f: f["ts"]):
        if f.get("op_hours") is None:
            continue
        t = t_h_of(f["ts"])
        m = int(math.floor(t * 60 + 1e-6))
        if m in seen or (last_min is not None and m <= last_min):
            continue
        seen.add(m)
        keep.append(f)
    return keep


def _sensor_fault(raw, rig=False):
    """Raw (not blanked) readings: the dashboard names the sensor, shows the value and says why."""
    sf = M.sensor_faults(raw, rig=rig)
    sf.pop("engine_speed_rpm", None)
    if not sf:
        return None
    f, (v, why) = next(iter(sf.items()))
    unit = UNIT.get(f, "")
    if "outside" in why:
        value = f"No valid reading ({v:g}{' ' + unit if unit else ''})"
        reason = f"It reads {v:g}{' ' + unit if unit else ''}, which this sensor cannot physically read, so the sensor or its cable is probably disconnected."
    else:
        value = f"Stuck at {v:g}{' ' + unit if unit else ''}"
        reason = "The reading has not changed while the engine speed did, so the sensor is probably stuck."
    return {"sensor": M.LABEL[f], "value": value, "reason": reason}


def step(state, bundle, metas, new_frames, now_t_h):
    """new_frames: {machine: [frames newer than its cursor]}. Updates state in place, returns the status items."""
    prep = {}
    for mid, ms in state["machines"].items():
        frames = one_per_minute(new_frames.get(mid) or [], ms.get("last_t_h"))
        rows = ms.get("tail", []) + _rows_from_frames(frames)
        if not rows:
            continue
        d = M.columns_from_rows(rows, "t_h")
        # Minutes since the engine started, carried across runs.
        rs = ms.get("run_start")
        prev = None
        for i, t in enumerate(d["t_h"]):
            if rs is None or (prev is not None and (t - prev) * 60 > 5):
                rs = t
            d["run_min"][i] = (t - rs) * 60
            prev = t
        ms["run_start"] = rs
        raw = {f: np.array([float(r[f]) if r.get(f) is not None else np.nan for r in rows]) for f in M.FIELDS}
        prep[mid] = (d, raw, len(frames), rows)
    M.add_site_temp({m: p[0] for m, p in prep.items()}, {m: metas[m]["site"] for m in prep})
    items = []
    for mid, ms in state["machines"].items():
        if mid in prep:
            d, raw, n_new, rows = prep[mid]
            if n_new:
                z = M.residuals(ms["model"], d)
                idx = range(len(rows) - n_new, len(rows))
                closed = _add_rows(ms, d, idx, z)
                for hz in closed:
                    _assess_hour(ms, bundle, hz["h"] + 1)
                if closed:
                    ms["ind_drift"] = {k: max(0.0, M.IND[k][2] * float(np.mean([h["z"][k] for h in ms["hz"][-48:] if h["z"].get(k) is not None] or [0])) / ms["model"]["ind"][k]["hour_sd"])
                                       for k in ms["model"]["ind"]}
                ms["last_t_h"] = float(d["t_h"][-1])
                ms["last_op"] = float(d["op_hours"][-1])
                ms["readings"] = _latest(raw)
                ms["ratios"] = _ratios(ms["model"], d)
                ms["sensor_fault"] = _sensor_fault(raw, any(f.get("source") == "rig" for f in new_frames[mid]))
            ms["tail"] = rows[-TAIL:]
        item = status(mid, ms, bundle, metas[mid], now_t_h)
        if bundle.get("prognosis"):
            import prognosis
            prognosis.update(ms.setdefault("phm", {}), one_per_minute(new_frames.get(mid) or []), bundle["prognosis"], item)
        items.append(item)
    return items


def _latest(raw):
    out = {}
    for f in SHOW:
        v = raw[f][-1]
        out[f] = _r(v, 3)
    fi, fo = raw["filter_inlet_pressure_bar_g"][-1], raw["filter_outlet_pressure_bar_g"][-1]
    pi, po = raw["pump_inlet_pressure_bar_g"][-1], raw["pump_outlet_pressure_bar_g"][-1]
    out["filter_delta_p_bar"] = _r(fi - fo, 3)
    out["pump_pressure_rise_bar"] = _r(po - pi, 2)
    return out


def _ratios(model, d):
    r = M.expected_values(model, d)
    if "temp" in model["ind"] and np.isfinite(d.get("site_T", np.array([np.nan]))[-1]):
        # temp is modelled as (T - site); show T against what this machine should read at this site now.
        terms = M._terms(d, set())
        y, X, ok = terms["temp"]
        i = np.where(ok)[0][-10:]
        if len(i):
            e = X[i] @ np.array(model["ind"]["temp"]["beta"])
            site = d["site_T"][i]
            r["temp"] = float(np.mean(y[i] + site) / np.mean(e + site))
    elif "temp" in r:
        del r["temp"]
    return r


# ------------------------------------------------------------------ starting state from history
def normal_levels(d):
    """Median of each field over the first 50 operating hours while digging: the 'normal' column."""
    base = ((d["op_hours"] - d["op_hours"][0]) <= M.BASELINE_HOURS) & (d["state"] == "dig")
    out = {}
    for f in SHOW:
        v = d[f][base]
        v = v[np.isfinite(v)]
        out[f] = _r(float(np.median(v)), 3) if len(v) else None
    if out.get("filter_inlet_pressure_bar_g") is not None and out.get("filter_outlet_pressure_bar_g") is not None:
        out["filter_delta_p_bar"] = _r(out["filter_inlet_pressure_bar_g"] - out["filter_outlet_pressure_bar_g"], 3)
    if out.get("pump_outlet_pressure_bar_g") is not None and out.get("pump_inlet_pressure_bar_g") is not None:
        out["pump_pressure_rise_bar"] = _r(out["pump_outlet_pressure_bar_g"] - out["pump_inlet_pressure_bar_g"], 2)
    return out


def init_machine(d, rows, bundle):
    """Fit this machine's normal from its history and replay the history hour by hour, as the live run would."""
    model = M.fit_normal(d)
    ms = {"model": model, "normal": normal_levels(d), "hz": [], "hist": [], "daily": {},
          "first_op": float(d["op_hours"][0])}
    z = M.residuals(model, d)
    _add_rows(ms, d, range(len(d["t_h"])), z, keep=10 ** 6)
    hz_full = ms["hz"] + ([_close(ms["cur"])] if ms.get("cur") and _close(ms["cur"]) else [])
    # Replaying every closed hour costs one assessment per hour; the chart only needs day ends and the last 3 days.
    last_h = hz_full[-1]["h"] if hz_full else 0
    for i, h in enumerate(hz_full):
        ms["hz"] = [x for x in hz_full[:i + 1] if x["h"] > h["h"] - KEEP_HOURS]
        day_end = (i + 1 == len(hz_full)) or int(hz_full[i + 1]["h"] // 24) != int(h["h"] // 24)
        if day_end or h["h"] > last_h - 72:
            _assess_hour(ms, bundle, h["h"] + 1)
    keep_all = hz_full[:-1] if ms.get("cur") and _close(ms["cur"]) else hz_full
    ms["hz"] = [x for x in keep_all if x["h"] > last_h - KEEP_HOURS]
    if ms["hz"]:
        ms["ind_drift"] = {k: max(0.0, M.IND[k][2] * float(np.mean([h["z"][k] for h in ms["hz"][-48:] if h["z"].get(k) is not None] or [0])) / model["ind"][k]["hour_sd"])
                           for k in model["ind"]}
    raw = {f: np.array([float(r[f]) if r.get(f) not in (None, "") else np.nan for r in rows]) for f in M.FIELDS}
    ms["last_t_h"] = float(d["t_h"][-1])
    ms["last_op"] = float(d["op_hours"][-1])
    ms["readings"] = _latest(raw)
    ms["ratios"] = _ratios(model, d)
    ms["sensor_fault"] = _sensor_fault(raw)
    tail = []
    for r in rows[-TAIL:]:
        t = {f: (float(r[f]) if r.get(f) not in (None, "") else None) for f in M.FIELDS}
        t.update(state=r.get("state", "dig"), op_hours=float(r["op_hours"]), t_h=float(r["t_h"]))
        tail.append(t)
    ms["tail"] = tail
    rs = float(d["t_h"][-1]) - float(d["run_min"][-1]) / 60
    ms["run_start"] = rs
    return ms

def rig_status(state, frames, model, now):
    import prognosis
    if frames:
        state["cursor"] = frames[-1]["ts"]
        state["op"] = frames[-1].get("op_hours")
    last = state.get("cursor")
    silent = not last or (now - t_h_of(last)) * 60 > NODATA_MIN
    item = dict(machine_id="HCL-0001", last_reading_at=last, assessed_at=iso(now),
                engine_hours=state.get("op"), condition="nodata" if silent else "ok",
                health=None, part_scores=None, problem=None, component_risk=None, service_hours=None,
                inspect_now=False, note=None, model_version=model["version"])
    prognosis.update(state, frames, model, item)
    if item["health"] is None:
        item["condition"] = "nodata"
        if not silent and len(state.get("samples", [])) < 51:
            item["learning"] = dict(hours_done=max(0, len(state.get("samples", [])) - 1), hours_needed=M.BASELINE_HOURS)
    return item
