"""hicore-sim: plan step 6, the live simulator. EventBridge Scheduler starts it once a minute.

For each of the 22 machines it restores the physics state saved last minute, advances the same hydraulic model
as the offline history generator (hicore_sim.py) by six 10 s steps, and publishes one telemetry v1 message to
hicore/<customer>/<machine>/telemetry through IoT Core: the same topic and shape a real Hicore unit will use.

State that must survive between minutes (oil temperature, water, filter clogging, duty state, hours, seq) is a
few numbers per machine, kept in hicore_sim_state. Randomness is re-seeded from (seed, machine, minute), so a
retried minute produces the same frames and the ingest de-duplication absorbs it.
"""
import datetime as dt, json, os, random
import boto3
import hicore_sim as hs

FLEET = json.load(open(os.path.join(os.path.dirname(__file__), "fleet.v1.json")))
SITES = {s["id"]: s for s in FLEET["sites"]}
SEED = int(os.environ.get("SEED", "7"))
MODE = os.environ.get("MODE", "always")      # "always": engines run round the clock (demo); "shifts": site shifts
IST = dt.timezone(dt.timedelta(hours=5, minutes=30))
T0 = dt.datetime(2026, 11, 15, tzinfo=IST)   # day 0 of the 30-day fault window, ending 15 Dec 2026
STATE_KEYS = ("T", "water", "clog", "state", "dwell", "op_hours", "seq")

ddb = boto3.client("dynamodb")
iot = boto3.client("iot-data", endpoint_url="https://" + os.environ["IOT_ENDPOINT"])
STATE_TABLE = os.environ["STATE_TABLE"]


def load_states():
    keys = [{"machine_id": {"S": m["id"]}} for m in FLEET["machines"]]
    r = ddb.batch_get_item(RequestItems={STATE_TABLE: {"Keys": keys}})
    return {i["machine_id"]["S"]: json.loads(i["s"]["S"]) for i in r["Responses"].get(STATE_TABLE, [])}


def running_now(mid, site, now):
    if MODE == "always":
        return True
    r = random.Random(f"{SEED}-{mid}-{now.date()}")      # this day's shift, same every minute of the day
    ph = hs.SITE_PHYS[site["id"]]
    worked = r.random() < ph["work_prob"]
    start = ph["start"] + r.uniform(-0.5, 0.5)
    end = start + max(1.0, site["hours_per_day"] * r.uniform(0.85, 1.1))
    h = now.hour + now.minute / 60
    return worked and start <= h < end


def handler(event, context):
    now = dt.datetime.now(IST).replace(second=0, microsecond=0)
    minute = int(now.timestamp() // 60)
    states, puts, sent = load_states(), [], []
    for i, m in enumerate(FLEET["machines"]):
        site = SITES[m["site"]]
        mc = hs.Machine(m, site, random.Random(SEED * 1000 + i))   # same per-machine spread as the history
        mc.days = 30
        st = states.get(m["id"])
        if st:
            if st.get("minute") == minute:        # this minute already ran (a retry): don't advance twice
                continue
            for k in STATE_KEYS:
                setattr(mc, k, st[k])
        mc.r = random.Random(f"{SEED}-{m['id']}-{minute}")
        frames = []
        start = now - dt.timedelta(minutes=1)     # a real unit sends the minute that just ended, so no frame is in the future
        for k in range(6):
            t = start + dt.timedelta(seconds=10 * k)
            t_h = (t - T0).total_seconds() / 3600
            fr = mc.step(t_h, int(t_h // 24), running_now(m["id"], site, t), 10)
            if not fr:
                continue
            for lab in ("_label_fault", "_label_severity"):
                fr.pop(lab)
            sp = (m.get("sensor_problem") or {}).get("channel")
            if sp == "Oil temperature":
                fr["oil_temperature_c"] = -127.0      # disconnected one-wire probe reads -127 C
            elif sp == "Oil flow":
                fr["oil_flow_lpm"] = 96.0             # stuck sensor
            fr["ts"] = t.astimezone(dt.timezone.utc).isoformat().replace("+00:00", "Z")
            fr["seq"] = mc.seq
            fr["engine_speed_rpm"] = int(fr["engine_speed_rpm"])
            frames.append(fr)
        new = {k: getattr(mc, k) for k in STATE_KEYS}
        new["minute"] = minute
        puts.append({"PutRequest": {"Item": {"machine_id": {"S": m["id"]}, "s": {"S": json.dumps(new)}}}})
        if frames and not m.get("no_data_minutes"):   # SEM-0004 has stopped reporting, as on the dashboard
            msg = {"v": 1, "machine_id": m["id"], "unit": m["unit"], "source": "sim", "boot": 1, "frames": frames}
            iot.publish(topic=f"hicore/{m['customer']}/{m['id']}/telemetry", qos=1,
                        payload=json.dumps(msg, separators=(",", ":")))
            sent.append(m["id"])
    for j in range(0, len(puts), 25):                 # BatchWriteItem takes at most 25 items
        ddb.batch_write_item(RequestItems={STATE_TABLE: puts[j:j + 25]})
    return {"minute": now.isoformat(), "published": len(sent)}
