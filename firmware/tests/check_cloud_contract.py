"""Feeds the frames the simulated boards printed through the cloud's own push code (cloud/lambdas/push/push.py),
with a stand-in database, to prove the cloud accepts them: right fields, nulls skipped, nothing out of range.
Usage: python3 check_cloud_contract.py out/b.jsonl [more.jsonl ...]"""
import json, os, sys, types
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "cloud", "lambdas", "push"))

class Dup(Exception): pass
class Table:
    def __init__(self): self.items = {}; self.meta = types.SimpleNamespace(client=types.SimpleNamespace(exceptions=types.SimpleNamespace(ConditionalCheckFailedException=Dup)))
    def put_item(self, Item, ConditionExpression=None):
        k = (Item["machine_id"], Item["ts"])
        if k in self.items: raise Dup()
        self.items[k] = Item
TABLE = Table()
fake = types.ModuleType("boto3")
fake.resource = lambda *a, **k: types.SimpleNamespace(Table=lambda name: TABLE)
fake.client = lambda *a, **k: None
sys.modules["boto3"] = fake
os.environ.update(READINGS_TABLE="t", MACHINES="HCL-0001", TOKEN_PARAM="p")
import push

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "cloud", "lambdas", "ingest"))
import ingest
ingest.control = lambda: {"connected": True}
ingest.TABLE = Table()
assert push.RANGES == ingest.RANGES
FIELDS = list(push.RANGES)
bad = 0
for path in sys.argv[1:]:
    msgs = [json.loads(l) for l in open(path) if l.strip()]
    for m in msgs:
        stored, dup, rej = push.store(m, 0)
        stats = ingest.handler(dict(m, topic_machine=m["machine_id"]), None)
        assert stats["stored"] == stored and stats["duplicates"] == dup
        for f in m["frames"]:
            missing = [k for k in FIELDS if k not in f]
            if missing: print(path, "frame", f["seq"], "lacks", missing); bad += 1
        if rej or stored + dup != len(m["frames"]):
            print(path, "seq", [f["seq"] for f in m["frames"]], "stored", stored, "dup", dup, "rejected", rej); bad += 1
    print(f"{path}: {len(msgs)} messages")
q = {k: it["q"] for k, it in TABLE.items.items() if "q" in it}
print(f"items stored: {len(TABLE.items)}; out-of-range lists: {q if q else 'none'}")
some = TABLE.items[sorted(TABLE.items)[-1]]
print("last stored item:", {k: (float(v) if hasattr(v, 'as_tuple') else v) for k, v in some.items() if k not in ("expires_at", "received_ms")})
for k,item in TABLE.items.items():
    assert all(item.get(f) == ingest.TABLE.items[k].get(f) for f in FIELDS + ["rig","filter_delta_p_bar","pump_pressure_rise_bar"])
sys.exit(1 if bad or q else 0)
