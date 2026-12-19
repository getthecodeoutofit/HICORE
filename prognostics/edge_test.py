from reference import *
import subprocess,json,shutil,tempfile
tests=SPEC.parents[1]/'tests'
with tempfile.TemporaryDirectory() as tmp:
    d=Path(tmp)
    sk=d/'sketch'
    shutil.copytree(tests.parent/'esp32_hicore',sk,ignore=shutil.ignore_patterns('secrets.h'))
    profile=sk/'phm_profile.h'
    s=profile.read_text()
    for k,v in scenario().items():s=s.replace(k+'=NAN',k+'='+str(v))
    profile.write_text(s)
    cfg=sk/'config.h'
    cfg.write_text(cfg.read_text().replace("#define RIG_BUILD 'B'","#define RIG_BUILD 'A'"))
    cmd=['g++','-std=gnu++17','-O1','-Istubs','-DHC_EQUIVALENT=1','-DBOARD_ESP32',f'-DSKETCH="{sk}/esp32_hicore.ino"','-x','c++','harness.cpp','stubs/sim.cpp','-o',str(d/'board')]
    for flag in (1,0):subprocess.run(cmd+['-DHC_MCP2515='+str(flag)],cwd=tests,check=True)
    lines=[]
    for l in (tests/'out/uno_can.txt').read_text().splitlines():
        a=l.split()
        if a[1]=='290':a[3:7]=['120','0','150','2']
        lines.append(' '.join(a))
    (d/'bus').write_text('\n'.join(lines)+'\n')
    subprocess.run(['./board','seconds=80','canin=bus','cmd@0.5=time_NOW','jsonl=data.jsonl','log=usb'],cwd=d,check=True,stdout=subprocess.DEVNULL)
    frames=[json.loads(l)['frames'][0] for l in (d/'data.jsonl').read_text().splitlines()]
    f=frames[2]
    print('Pressure, efficiency, colour, resistance:',[f[k] for k in ('filter_inlet_pressure_bar_g','volumetric_efficiency','oil_colour_index','filter_resistance')])
    assert f['rig']['filter_adc']==120 and f['rig']['pump_adc']==662
    assert 0<f['volumetric_efficiency']<=1 and f['filter_resistance']>0 and f['thermal_dose_h']>0
    assert f['oil_colour_index'] is not None and f['pump_case_drain_flow_lpm'] is None
    assert frames[-1]['vibration_energy'] is None and frames[-1]['pump_vibration_rms_mm_s'] is None
    subprocess.run([sys.executable,'check_cloud_contract.py',str(d/'data.jsonl')],cwd=tests,check=True)
