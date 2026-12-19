"""hicore-ingest: plan hop 4-5. The IoT rule hands one telemetry v1 message here; we store one item per 10 s frame.

Why a function and not a rule writing straight to DynamoDB: we check who sent it, split the frames, flag
impossible values, work out the derived values and make duplicates harmless before anything is stored.
"""
import json, os, time
from decimal import Decimal
import boto3

TABLE = boto3.resource("dynamodb").Table(os.environ["READINGS_TABLE"])
KEEP_DAYS = int(os.environ.get("KEEP_DAYS", "90"))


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

# Physically possible ranges. A value outside is kept (the assessment needs to see -127 C to call it a
# disconnected sensor, not overheating) but its field name goes into the frame's quality list "q".
import math
RIG_KEYS = "flags temp_c flow_lpm filter_adc pump_adc red_pct green_pct vibration_mm_s light_loss_pct duty_pct distance_mm light_pct flicker_pct can_gaps".split()
RANGES = {
    "oil_colour_index": (-100, 100), "viscosity_drift": (-1, math.inf),
    "viscosity_cst": (0, math.inf), "filter_resistance": (0, math.inf),
    "volumetric_efficiency": (0, 1), "vibration_energy": (0, math.inf),
    "particle_growth": (-math.inf, math.inf), "thermal_dose_h": (0, math.inf),
    "oil_temperature_c": (-40, 130), "oil_flow_lpm": (0, 600), "oil_level_pct": (0, 100),
    "pump_vibration_rms_mm_s": (0, 50), "pump_case_drain_flow_lpm": (0, 60),
    "oil_particles_ge_4um_per_ml": (0, 1e6), "pump_inlet_pressure_bar_g": (-1, 5),
    "pump_outlet_pressure_bar_g": (-1, 450), "filter_inlet_pressure_bar_g": (-1, 30),
    "filter_outlet_pressure_bar_g": (-1, 30), "oil_water_saturation_pct": (0, 100),
    "oil_air_index": (0, 100), "engine_speed_rpm": (0, 4000), "op_hours": (0, 2e5),
}


def dec(x):
    """DynamoDB wants Decimal, not float: round-trip through JSON so every float becomes a Decimal."""
    return json.loads(json.dumps(x), parse_float=Decimal)


def handler(event, context):
    if not control().get("connected"):        # disconnected: nothing is stored (flow site switch)
        return {"stored": 0, "duplicates": 0, "rejected": 1, "why": "disconnected"}
    mid, topic_mid = event.get("machine_id"), event.get("topic_machine")
    # The topic is checked by IoT Core's policy; the payload is not. Trust the topic.
    if event.get("v") != 1 or not mid or mid != topic_mid:
        print(json.dumps({"rejected": "machine_id does not match topic", "topic_machine": topic_mid, "machine_id": mid}))
        return {"stored": 0, "duplicates": 0, "rejected": 1}

    received_ms = int(event.get("received_ms") or time.time() * 1000)
    expires_at = int(time.time()) + KEEP_DAYS * 86400
    stored = dup = 0
    for f in (event.get("frames") or [])[:6]:
        item = {"machine_id": mid, "ts": f["ts"], "seq": f["seq"], "boot": event.get("boot", 0),
                "state": f.get("state"), "source": event.get("source"), "unit": event.get("unit"),
                "received_ms": received_ms, "expires_at": expires_at}
        rig = f.get("rig")
        if isinstance(rig, dict):
            item["rig"] = {k: v for k, v in rig.items() if k in RIG_KEYS and type(v) in (float, int) and math.isfinite(v)}
        q = []
        for k, (lo, hi) in RANGES.items():
            v = f.get(k)
            if v is None:           # null stays absent: a missing sensor is never stored as 0
                continue
            if type(v) not in (float, int) or not math.isfinite(v):
                q.append(k)
                continue
            item[k] = v
            if not lo <= v <= hi:
                q.append(k)
        # Derived values are computed here, never sent, so they always agree with the raw readings.
        fi, fo = item.get("filter_inlet_pressure_bar_g"), item.get("filter_outlet_pressure_bar_g")
        pi, po = item.get("pump_inlet_pressure_bar_g"), item.get("pump_outlet_pressure_bar_g")
        if fi is not None and fo is not None:
            item["filter_delta_p_bar"] = round(fi - fo, 3)
        if pi is not None and po is not None:
            item["pump_pressure_rise_bar"] = round(po - pi, 2)
        if q:
            item["q"] = q
        if f.get("src"):
            item["src"] = f["src"]
        try:
            # QoS 1 means "at least once": the same frame may arrive twice. Write only if this (machine, ts) is new.
            TABLE.put_item(Item=dec(item), ConditionExpression="attribute_not_exists(ts)")
            stored += 1
        except TABLE.meta.client.exceptions.ConditionalCheckFailedException:
            dup += 1
    return {"stored": stored, "duplicates": dup, "rejected": 0}
