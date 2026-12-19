"""hicore-push: the plain web entrance for senders outside AWS (Colab notebook, laptop script, later the rig).

POST /telemetry   Authorization: Bearer <write token>   body {"messages": [telemetry v1 message, ...]}
Each message is stored exactly as hicore-ingest stores one from IoT Core: same checks, same items, same
duplicate protection. This function is the only way in that needs no certificate, so it is kept strict:
- the write token (SSM SecureString /hicore/push-token) is separate from the dashboard's read token;
- only machines in the fleet (MACHINES env) can be written, plus the test machine TST-0001;
- at most 30 messages per request and 6 frames per message;
- only while the cloud is connected (flow site switch). While the source is the cloud simulator, the simulated
  fleet is refused here so two senders never write the same machine; the lab rig (HCL-*) and TST-0001 still pass.
Answer: 200 {"stored", "duplicates", "rejected"}; 401 bad token; 400 bad body.
"""
import base64, hmac, json, os, time
from decimal import Decimal
import boto3

TABLE = boto3.resource("dynamodb").Table(os.environ["READINGS_TABLE"])
KEEP_DAYS = int(os.environ.get("KEEP_DAYS", "90"))
ALLOWED = set(os.environ["MACHINES"].split(",")) | {"TST-0001"}
_ssm = boto3.client("ssm")
_token = {"v": None, "at": 0}


# ---- connected or not: the one control record the flow site's switch writes (SSM /hicore/control) ----
_ctrl = {"at": 0.0, "v": None}


def control():
    """{"connected", "source", "until"} read at most every 15 s per warm container. Past "until" = disconnected."""
    import datetime as _dt, time as _t
    if _ctrl["v"] is None or _t.time() - _ctrl["at"] > 15:
        try:
            v = json.loads(boto3.client("ssm").get_parameter(Name=os.environ.get("CONTROL_PARAM", "/hicore/control"))["Parameter"]["Value"])
        except Exception:
            v = {"connected": False}
        u = v.get("until")
        if v.get("connected") and u and _dt.datetime.fromisoformat(u.replace("Z", "+00:00")) <= _dt.datetime.now(_dt.timezone.utc):
            v["connected"] = False
        _ctrl.update(at=_t.time(), v=v)
    return _ctrl["v"]

import math
RIG_KEYS = "flags temp_c flow_lpm filter_adc pump_adc red_pct green_pct vibration_mm_s light_loss_pct duty_pct distance_mm light_pct flicker_pct can_gaps".split()
RANGES = {
    "oil_colour_index": (-100, 100), "viscosity_drift": (-1, math.inf),
    "viscosity_cst": (0, math.inf), "filter_resistance": (0, math.inf),
    "volumetric_efficiency": (0, 1), "vibration_energy": (0, math.inf),
    "particle_growth": (-math.inf, math.inf), "thermal_dose_h": (0, math.inf),   # same as hicore-ingest: out-of-range values are kept but listed in "q"
    "oil_temperature_c": (-40, 130), "oil_flow_lpm": (0, 600), "oil_level_pct": (0, 100),
    "pump_vibration_rms_mm_s": (0, 50), "pump_case_drain_flow_lpm": (0, 60),
    "oil_particles_ge_4um_per_ml": (0, 1e6), "pump_inlet_pressure_bar_g": (-1, 5),
    "pump_outlet_pressure_bar_g": (-1, 450), "filter_inlet_pressure_bar_g": (-1, 30),
    "filter_outlet_pressure_bar_g": (-1, 30), "oil_water_saturation_pct": (0, 100),
    "oil_air_index": (0, 100), "engine_speed_rpm": (0, 4000), "op_hours": (0, 2e5),
}


def _expected_token():
    if _token["v"] is None or time.time() - _token["at"] > 300:   # re-read every 5 min so a new token works quickly
        _token["v"] = _ssm.get_parameter(Name=os.environ["TOKEN_PARAM"], WithDecryption=True)["Parameter"]["Value"]
        _token["at"] = time.time()
    return _token["v"]


def _answer(code, body):
    return {"statusCode": code, "headers": {"content-type": "application/json"}, "body": json.dumps(body)}


def dec(x):
    return json.loads(json.dumps(x), parse_float=Decimal)


def store(msg, received_ms):
    mid = msg.get("machine_id")
    if msg.get("v") != 1 or mid not in ALLOWED or not isinstance(msg.get("frames"), list):
        return 0, 0, 1
    expires_at = int(time.time()) + KEEP_DAYS * 86400
    stored = dup = 0
    for f in msg["frames"][:6]:
        if not isinstance(f, dict) or not isinstance(f.get("ts"), str) or not isinstance(f.get("seq"), int):
            continue
        item = {"machine_id": mid, "ts": f["ts"], "seq": f["seq"], "boot": msg.get("boot", 0),
                "state": f.get("state"), "source": msg.get("source"), "unit": msg.get("unit"),
                "received_ms": received_ms, "expires_at": expires_at}
        rig = f.get("rig")
        if isinstance(rig, dict):
            item["rig"] = {k: v for k, v in rig.items() if k in RIG_KEYS and type(v) in (float, int) and math.isfinite(v)}
        q = []
        for k, (lo, hi) in RANGES.items():
            v = f.get(k)
            if v is None or isinstance(v, bool) or not isinstance(v, (int, float)):
                continue
            if type(v) not in (float, int) or not math.isfinite(v):
                q.append(k)
                continue
            item[k] = v
            if not lo <= v <= hi:
                q.append(k)
        fi, fo = item.get("filter_inlet_pressure_bar_g"), item.get("filter_outlet_pressure_bar_g")
        pi, po = item.get("pump_inlet_pressure_bar_g"), item.get("pump_outlet_pressure_bar_g")
        if isinstance(fi, (int, float)) and isinstance(fo, (int, float)):
            item["filter_delta_p_bar"] = round(fi - fo, 3)
        if isinstance(pi, (int, float)) and isinstance(po, (int, float)):
            item["pump_pressure_rise_bar"] = round(po - pi, 2)
        if q:
            item["q"] = q
        try:
            TABLE.put_item(Item=dec(item), ConditionExpression="attribute_not_exists(ts)")
            stored += 1
        except TABLE.meta.client.exceptions.ConditionalCheckFailedException:
            dup += 1
    return stored, dup, 0


def handler(event, context):
    auth = (event.get("headers") or {}).get("authorization", "")
    given = auth[7:] if auth.startswith("Bearer ") else ""
    if not given or not hmac.compare_digest(given.encode(), _expected_token().encode()):
        return _answer(401, {"error": "bad token"})
    c = control()
    if not c.get("connected"):
        return _answer(423, {"error": "HICORE cloud is disconnected. Connect it from the flow site first."})
    raw = event.get("body") or ""
    if event.get("isBase64Encoded"):
        raw = base64.b64decode(raw).decode()
    try:
        msgs = json.loads(raw)["messages"]
        assert isinstance(msgs, list) and 0 < len(msgs) <= 30
    except Exception:
        return _answer(400, {"error": "body must be {\"messages\": [1 to 30 telemetry v1 messages]}"})
    received_ms = int(time.time() * 1000)
    tot = [0, 0, 0]
    sim_only = c.get("source") == "cloud"
    for m in msgs:
        m = m if isinstance(m, dict) else {}
        if sim_only and not str(m.get("machine_id", "")).startswith(("HCL-", "TST-")):
            tot[2] += 1                    # the cloud simulator owns the demo fleet right now
            continue
        r = store(m, received_ms)
        tot = [a + b for a, b in zip(tot, r)]
    res = {"stored": tot[0], "duplicates": tot[1], "rejected": tot[2]}
    print(json.dumps({"messages": len(msgs), **res}))
    return _answer(200, res)
