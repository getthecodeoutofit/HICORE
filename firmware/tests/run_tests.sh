#!/bin/sh
# Builds the three sketches against the simulated rig, runs each scenario, and checks every frame against the
# cloud's own storing code. Run from firmware/tests:  sh run_tests.sh      (needs g++ and python3)
set -e
cd "$(dirname "$0")"
sh build.sh
cd out
run() { name=$1; shift; "./$@" >/dev/null 2>"$name.err" || { cat "$name.err"; exit 1; }; tail -1 "$name.err" | sed "s/^/  $name: /"; }
echo "scenarios:"
run uno      uno seconds=80 cmd@1=prime cmd@1.2=duty_80 set@50=adxl:0 canout=uno_can.txt log=uno.log
run B-wired  esp32_B.bin seconds=75 cmd@0.5=time_NOW cmd@1=prime cmd@1.2=duty_80 cmd@30=time_NOW jsonl=b.jsonl log=b.log
run B-none   esp32_B.bin seconds=45 set@0=adxl:0 set@0=temp:0 set@0=sonar:0 set@0=ldr:0 set@0=flow:0 cmd@0.5=time_NOW cmd@1=guard_off cmd@1.2=duty_80 jsonl=n.jsonl log=n.log
run B-unplug esp32_B.bin seconds=100 cmd@0.5=time_NOW cmd@1=prime cmd@1.2=duty_80 set@40=adxl:0 set@40=temp:0 set@40=sonar:0 set@40=ldr:0 set@40=flow:0 set@80=flow:1 set@80=adxl:1 set@80=temp:1 set@80=sonar:1 set@80=ldr:1 cmd@81=prime jsonl=u.jsonl log=u.log
run B-core2  esp32_B_core2.bin seconds=30 cmd@0.5=time_NOW cmd@1=prime cmd@1.2=duty_80 jsonl=b2.jsonl log=b2.log
run A-can    esp32_A.bin seconds=80 canin=uno_can.txt cmd@0.5=time_NOW jsonl=a.jsonl log=a.log
run A-nocan  esp32_A.bin seconds=35 cmd@0.5=time_NOW jsonl=a0.jsonl log=a0.log
run rtos-B   rtos_B.bin seconds=1 log=rb.log
run rtos-A   rtos_A.bin seconds=1 log=ra.log
echo "frames (B-unplug: sensors pulled at 40 s, put back at 80 s):"
python3 ../show.py u.jsonl
python3 ../check_cloud_contract.py b.jsonl n.jsonl u.jsonl b2.jsonl a.jsonl a0.jsonl
# Expectations: unplugged sensors read null, wired ones read close to the simulated truth.
python3 - <<'PY'
import json
def frames(p): return [f for l in open(p) for f in json.loads(l)["frames"]]
ok = True
def need(c, msg):
    global ok
    if not c: ok = False; print("FAIL:", msg)
b = frames("b.jsonl")[-1]
need(abs(b["pump_vibration_rms_mm_s"] - 1.5 * 0.96) < 0.05, "vibration: 1.5 mm/s at 50 Hz less the two 10 Hz high-pass stages")
need(abs(b["oil_flow_lpm"] - 4.2 * 0.8) < 0.1, "flow at 80 % duty")
need(abs(b["oil_level_pct"] - 85.3) < 0.5 and b["oil_particles_ge_4um_per_ml"] == 180, "level and particles")
for f in frames("n.jsonl"):
    need(all(f[k] is None for k in ("oil_temperature_c","oil_flow_lpm","oil_level_pct","pump_vibration_rms_mm_s","oil_particles_ge_4um_per_ml","oil_air_index")), "nothing wired -> all null")
u = frames("u.jsonl")
need(all(f["pump_vibration_rms_mm_s"] is None and f["oil_flow_lpm"] is None for f in u[4:8]), "unplugged -> null, flow held null after the pump stopped")
need(u[-1]["pump_vibration_rms_mm_s"] is not None and u[-1]["oil_temperature_c"] is not None, "replugged -> values return")
a = frames("a.jsonl")
need(a[2]["oil_flow_lpm"] and a[-1]["pump_vibration_rms_mm_s"] is None and a[-1]["rig"]["can_gaps"] == 0, "Build A decodes the Uno; ADXL pulled from the Uno -> null")
need(all(f["rig"]["link"] is False and f["oil_flow_lpm"] is None for f in frames("a0.jsonl")), "Build A without CAN -> link false, null")
print("checks:", "all passed" if ok else "FAILED")
raise SystemExit(0 if ok else 1)
PY
grep -h "tasks created" rtos-B.err rtos-A.err | sed 's/^/  FreeRTOS setup: /'
echo "bridge server function (flow-site/api/device.js):"
node ../check_device_api.mjs b.jsonl | tail -1 | sed 's/^/  /'
