"""hicore-assess: plan step 7, every minute. Reads each machine's newest readings, runs both model layers
(assess.step) and writes the status the dashboard and the API read. The models themselves are trained by
hicore-train; this function only applies them."""
import datetime as dt, json, os, time
from decimal import Decimal
import boto3
from boto3.dynamodb.conditions import Key
import assess as A

s3 = boto3.client("s3")
ddb = boto3.resource("dynamodb")
READINGS = ddb.Table(os.environ["READINGS_TABLE"])
STATUS = ddb.Table(os.environ["STATUS_TABLE"])
BUCKET = os.environ["BUCKET"]
VERSION = os.environ.get("MODEL_VERSION", "v1")
FLEET = json.load(open(os.path.join(os.path.dirname(__file__), "fleet.v1.json")))
METAS = {m["id"]: m for m in FLEET["machines"]}
MAX_ITEMS = 1500                     # per machine per run; after a long gap the rest is read on the next runs
_bundle = None


def _plain(x):
    if isinstance(x, list):
        return [_plain(v) for v in x]
    if isinstance(x, dict):
        return {k: _plain(v) for k, v in x.items()}
    if isinstance(x, Decimal):
        return float(x)
    return x


def _new_frames(mid, cursor):
    items, kw = [], {"KeyConditionExpression": Key("machine_id").eq(mid) & Key("ts").gt(cursor)}
    while len(items) < MAX_ITEMS:
        r = READINGS.query(**kw)
        items += r.get("Items", [])
        if "LastEvaluatedKey" not in r:
            break
        kw["ExclusiveStartKey"] = r["LastEvaluatedKey"]
    return [_plain(i) for i in items[:MAX_ITEMS]]


def handler(event, context):
    global _bundle
    t0 = time.time()
    if _bundle is None:
        _bundle = json.loads(s3.get_object(Bucket=BUCKET, Key=f"models/{VERSION}/bundle.json")["Body"].read())
    state = json.loads(s3.get_object(Bucket=BUCKET, Key="state/assess.json")["Body"].read())
    new, n = {}, 0
    for mid, ms in state["machines"].items():
        fr = _new_frames(mid, ms.get("cursor") or A.iso(ms.get("last_t_h", 0)))
        if fr:
            ms["cursor"] = max(f["ts"] for f in fr)
        new[mid] = fr
        n += len(fr)
    now_t_h = A.t_h_of(dt.datetime.now(dt.timezone.utc).isoformat())
    items = A.step(state, _bundle, METAS, new, now_t_h)
    if _bundle.get("prognosis") and os.environ.get("PHM_RIG_ID") == "HCL-0001" and "HCL-0001" not in state["machines"]:
        rig = state.setdefault("phm_rig", {})
        frames = _new_frames("HCL-0001", rig.get("cursor", "1970-01-01T00:00:00Z"))
        n += len(frames)
        items.append(A.rig_status(rig, frames, _bundle["prognosis"], now_t_h))
    with STATUS.batch_writer() as bw:
        for it in items:
            bw.put_item(Item=json.loads(json.dumps(it), parse_float=Decimal))
    s3.put_object(Bucket=BUCKET, Key="state/assess.json", Body=json.dumps(state).encode(), ContentType="application/json")
    conds = {}
    for it in items:
        conds[it["condition"]] = conds.get(it["condition"], 0) + 1
    out = {"frames_read": n, "machines": len(items), "conditions": conds, "seconds": round(time.time() - t0, 2)}
    print(json.dumps(out))
    return out
