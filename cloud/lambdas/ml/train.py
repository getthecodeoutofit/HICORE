"""Train Hicore's models from labelled history (runs on a laptop or as the hicore-train Lambda).

Inputs are columns per machine (load_dir), not rows.
1. Layer 1: fit each machine's own normal from its first 50 operating hours, turn its history into hourly residuals.
2. Calibrate health: learn, per part, how drift maps to health on the training fleet (health 100 - 60 x severity).
3. Layer 2: one labelled example per machine per day (7-day window features -> fault type), train the softmax
   classifier, and keep each fault episode's early-stage features as a signature in the pattern library.
4. Test on the 22 dashboard machines, which training never saw.
"""
import csv, gzip, io, json, math, os, time
import numpy as np
import hicore_ml as M

MIN_SEV = 0.08          # below this a fault is too faint to be told from normal scatter: not used as a label


def load_csv(text):
    return list(csv.DictReader(io.StringIO(text)))


def machine_days(d, model, bad=frozenset()):
    z = M.residuals(model, d, bad)
    hz = M.hourly(d, z)
    return d, hz


def daily_examples(mid, rows, d, model, meta):
    """One example per operating day after the learning period: features, label, severity, drift per part."""
    d, hz = machine_days(d, model)
    lab, sev = d["_lab"], d["_sev"]
    days = np.floor(d["t_h"] / 24).astype(int)
    base_end = d["op_hours"][0] + M.BASELINE_HOURS
    out = []
    for day in np.unique(days):
        m = days == day
        if d["op_hours"][m][-1] <= base_end + 8:
            continue
        end_h = int((day + 1) * 24)
        x = M.features(hz, model, end_h)
        win = [h for h in hz if end_h - 24 < h["h"] <= end_h]
        if not win:
            continue
        drift = M.part_drift([h for h in hz if end_h - 48 < h["h"] <= end_h], model)
        s = float(sev[m].max())
        k = lab[m][-1] if s > 0 else "none"
        out.append({"mid": mid, "day": int(day), "x": x, "kind": k, "sev": s, "drift": drift,
                    "size": meta["type"]})
    return out, hz


def covariance(hz_all, models):
    """Correlation of hourly residuals across indicators on healthy baseline hours of all machines."""
    rows = []
    for mid, hz in hz_all.items():
        mod = models[mid]
        for h in hz:
            if h["op_hours"] - hz[0]["op_hours"] > M.BASELINE_HOURS:
                continue
            v = [h["z"].get(k) for k in M.NAMES]
            if any(x is None for x in v) or any(k not in mod["ind"] for k in M.NAMES):
                continue
            rows.append([x / mod["ind"][k]["hour_sd"] for x, k in zip(v, M.NAMES)])
    A = np.array(rows)
    C = np.corrcoef(A.T) * 0.9 + np.eye(len(M.NAMES)) * 0.1    # shrink toward independence: stable inverse
    return {"keys": M.NAMES, "C": C.tolist(), "n_hours": len(rows)}


def calibrate(examples):
    """Per part: choose (d0, k) so health(drift) best matches 100 - 60 x severity on the training fleet."""
    cal = {}
    for part in M.PARTS:
        # Healthy machines (target 100) and machines whose fault is in this part (target 100 - 60 x severity).
        # Machines with a fault in another part are left out: their effect here is real but not this part's wear.
        pts = [(e["drift"][part], 100 - 60 * (e["sev"] if M.PART_OF.get(e["kind"]) == part else 0.0))
               for e in examples if e["kind"] == "none" or M.PART_OF.get(e["kind"]) == part]
        dv = np.array([p[0] for p in pts]); tgt = np.array([p[1] for p in pts])
        best = None
        for d0 in np.arange(0.0, 30.01, 0.5):
            for k in np.arange(1, 200.1, 1.0):
                h = 100 * np.exp(-np.maximum(0, dv - d0) / k)
                err = float(np.mean((h - tgt) ** 2))
                if best is None or err < best[0]:
                    best = (err, float(d0), float(k))
        cal[part] = [best[1], best[2]]
    return cal


def load_dir(path, names):
    """Read each machine's CSV straight into columns (the rows are dropped at once, to keep memory small)."""
    out = {}
    for m in names:
        rows = load_csv(gzip.open(os.path.join(path, f"{m}.csv.gz"), "rt").read())
        if rows:
            out[m] = M.columns_from_rows(rows, "t_h")
    return out


def train(train_rows, train_meta, test_rows=None, test_meta=None, log=print):
    t0 = time.time()
    models, examples, hz_all = {}, [], {}
    ds = M.add_site_temp(train_rows, {m: train_meta[m]["site"] for m in train_rows})
    for mid, d in ds.items():
        models[mid] = M.fit_normal(d)
        ex, hz = daily_examples(mid, None, d, models[mid], train_meta[mid])
        examples += ex
        hz_all[mid] = hz
    log(f"layer 1: {len(models)} training machines fitted, {len(examples)} machine-days, {time.time()-t0:.0f} s")
    cov = covariance(hz_all, models)
    cal = calibrate(examples)
    log(f"health calibration: {cal}")
    use = [e for e in examples if e["kind"] == "none" or e["sev"] >= MIN_SEV]
    X = np.array([e["x"] for e in use])
    y = np.array([M.FAULTS.index(e["kind"]) for e in use])
    W, b, mu, sd = M.train_softmax(X, y, len(M.FAULTS))
    clf = {"W": W.tolist(), "b": b.tolist(), "mu": mu.tolist(), "sd": sd.tolist(), "classes": M.FAULTS,
           "features": M.FEATURE_NAMES}
    P = np.array([M.predict_softmax(clf, x) for x in X])
    acc = float((P.argmax(1) == y).mean())
    log(f"layer 2: classifier trained on {len(use)} examples, training accuracy {acc:.2f}")
    # Pattern library: each fault episode's first day with severity >= 0.15 (its early stage).
    lib, seen = [], set()
    for e in sorted(examples, key=lambda e: (e["mid"], e["day"])):
        if e["kind"] != "none" and e["sev"] >= 0.15 and e["mid"] not in seen:
            seen.add(e["mid"])
            lib.append({"machine": e["mid"], "kind": e["kind"], "size": e["size"], "day": e["day"],
                        "x": [round(v, 4) for v in e["x"].tolist()]})
    log(f"pattern library: {len(lib)} signatures")
    bundle = {"cal": cal, "cov": cov, "clf": clf, "patterns": lib, "train_accuracy": acc,
              "n_train_machines": len(models), "n_examples": len(use)}
    if test_rows:
        bundle["test"] = evaluate(bundle, test_rows, test_meta, log)
    return bundle


def evaluate(bundle, rows_by_mid, meta, log=print):
    """On machines training never saw: the day the fault is named vs the day health first drops below 70."""
    rep = {}
    ds = M.add_site_temp(rows_by_mid, {m: meta[m]["site"] for m in rows_by_mid})
    for mid, d in ds.items():
        model = M.fit_normal(d)
        ex, hz = daily_examples(mid, None, d, model, meta[mid])
        named, below70, last = None, None, None
        for e in ex:
            h = M.health_from_drift(e["drift"], bundle["cal"])
            hmin = min(h.values())
            P = M.predict_softmax(bundle["clf"], e["x"])
            top = M.FAULTS[int(P.argmax())]
            if below70 is None and hmin < 70:
                below70 = e["day"]
            if named is None and top != "none" and P.max() >= 0.5 and top == e["kind"]:
                named = e["day"]
            last = {"day": e["day"], "health": round(hmin), "top": top, "p": round(float(P.max()), 2),
                    "true": e["kind"], "sev": round(e["sev"], 2)}
        fault = (meta[mid].get("fault") or {})
        rep[mid] = {"fault": fault.get("kind"), "onset": fault.get("onset_day"), "named_day": named,
                    "health_below_70_day": below70, "last": last}
        log(f"  {mid}: {rep[mid]}")
    return rep


if __name__ == "__main__":
    import sys
    tr, te = sys.argv[1], sys.argv[2]
    lt, le = json.load(open(os.path.join(tr, "labels.json"))), json.load(open(os.path.join(te, "labels.json")))
    train_rows = load_dir(tr, lt["machines"])
    test_rows = load_dir(te, le["machines"])
    b = train(train_rows, lt["machines"], test_rows, le["machines"])
    json.dump(b, open(sys.argv[3] if len(sys.argv) > 3 else "/home/user/bundle.json", "w"))
