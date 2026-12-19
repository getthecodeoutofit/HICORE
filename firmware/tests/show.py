import json, sys
F = ["oil_temperature_c","oil_flow_lpm","oil_level_pct","pump_vibration_rms_mm_s","oil_particles_ge_4um_per_ml","oil_air_index","engine_speed_rpm"]
short = ["temp","flow","level","vib","part","air","rpm"]
print("%-21s %4s %-6s %6s " % ("ts","seq","state","ophrs") + " ".join("%7s" % s for s in short) + "  rig")
for line in open(sys.argv[1]):
    m = json.loads(line)
    for f in m["frames"]:
        v = ["%7s" % ("null" if f.get(k) is None else f[k]) for k in F]
        print("%-21s %4s %-6s %6s " % (f["ts"], f["seq"], f["state"], f["op_hours"]) + " ".join(v) + "  " + json.dumps(f.get("rig")))
