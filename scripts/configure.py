from config.core import *
assert 100<=S['interval_ms']<=1000
fields={'PROFILE':json.dumps(S['profile']),'CADENCE':S['interval_ms'],'HZ_FLOW':S['hz'],'CLEAR_RAW':S['clear'],'OPAQUE_RAW':S['opaque'],'INVERT':int(S['invert']),'HEIGHT_CM':S['height'],'VIB_SCALE':S['mm_s'],'FILTER_FS':S['filter_fs'],'PUMP_FS':S['pump_fs']}
header='#pragma once\n'+''.join(f'#define {k} {v}\n' for k,v in fields.items())
for k,v in [('scaleBy',S[S['profile']]),('warnAt',T['warning']),('failAt',T['critical']),('directionBy',T['direction'])]:
 header+='const float '+k+'[]='+json.dumps(v).replace('[','{').replace(']','}')+';\n'
for k in ['raw','fields']:header+='const char* '+k+'[]='+json.dumps(S[k]).replace('[','{').replace(']','}')+';\n'
Path('firmware/spec.h').write_text(header)
Path('frontend/spec.json').write_text(json.dumps(dict(spec=S,thresholds=T)))
