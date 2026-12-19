"""hicore-train: trains both layers on the labelled training fleet, tests on the 22 dashboard machines (which
training never sees), and builds each dashboard machine's starting state from its 30-day history.
Run by hand when the training data or the models change; it is not on a schedule."""
import json, os, tarfile, time
import boto3
import hicore_ml as M, train as T, assess as A

s3 = boto3.client("s3")
BUCKET = os.environ["BUCKET"]
VERSION = os.environ.get("MODEL_VERSION", "v1")


def _get_dir(key, to):
    os.makedirs(to, exist_ok=True)
    s3.download_file(BUCKET, key, to + ".tar")
    with tarfile.open(to + ".tar") as tf:
        tf.extractall(to, filter="data")
    return to


def handler(event, context):
    t0 = time.time()
    log = []
    tr = _get_dir("datasets/train-v1.tar", "/tmp/train")
    te = _get_dir("datasets/history-30d.tar", "/tmp/hist")
    lt = json.load(open(f"{tr}/labels.json"))["machines"]
    le = json.load(open(f"{te}/labels.json"))["machines"]
    bundle = T.train(T.load_dir(tr, lt), lt, T.load_dir(te, le), le, log=log.append)
    bundle["version"] = VERSION
    bundle["trained_at"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    s3.put_object(Bucket=BUCKET, Key=f"models/{VERSION}/bundle.json", Body=json.dumps(bundle).encode(),
                  ContentType="application/json")
    out = {"version": VERSION, "train_accuracy": round(bundle["train_accuracy"], 3),
           "n_train_machines": bundle["n_train_machines"], "patterns": len(bundle["patterns"]),
           "calibration": bundle["cal"], "test": bundle["test"], "log": log}
    if event.get("reset_state", True):
        rows = {m: T.load_csv(__import__("gzip").open(f"{te}/{m}.csv.gz", "rt").read()) for m in le}
        rows = {m: r for m, r in rows.items() if r}
        ds = M.add_site_temp({m: M.columns_from_rows(r, "t_h") for m, r in rows.items()}, {m: le[m]["site"] for m in rows})
        state = {"v": 1, "model_version": VERSION, "machines": {m: A.init_machine(ds[m], rows[m], bundle) for m in ds}}
        for m, ms in state["machines"].items():
            ms["cursor"] = A.iso(ms["last_t_h"])
        s3.put_object(Bucket=BUCKET, Key="state/assess.json", Body=json.dumps(state).encode(), ContentType="application/json")
        out["state_machines"] = len(state["machines"])
    out["seconds"] = round(time.time() - t0, 1)
    s3.put_object(Bucket=BUCKET, Key=f"models/{VERSION}/report.json", Body=json.dumps(out).encode(),
                  ContentType="application/json")
    out.pop("log")
    return out
