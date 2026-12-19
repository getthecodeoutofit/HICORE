from config.core import *
import pandas as pd,sys,subprocess
x=pd.read_csv(sys.argv[1])
x=x[(x.asset_id=='hicore-node-1')&(x.sensor_ok==127)&(x.source=='real')].sort_values('ts_epoch_ms')
if len(x)<300 or x.ts_epoch_ms.max()-x.ts_epoch_ms.min()<590000:raise ValueError('Need at least ten minutes of normal readings')
x=x.tail(1800)
ref=[48,15,1,22,.55,.34,6]
S['baselines']={}
for i,k in enumerate(F):
 y=x[k]/S[S['profile']][i]
 S['baselines'][k]=dict(mean=float(y.mean()),std=float(y.std()),noise=float(y.diff().std()/math.sqrt(2)),offset=float(y.mean()-ref[i]))
for i in (0,1,3):
 S['noise'][i]=round(clip(S['baselines'][F[i]]['noise'],.01,2),5)
S['flow_nominal']=clip(S['baselines'][F[1]]['mean'],12,18)
S['clear']=int(clip(round(x.turbidity_raw.median()),S['opaque']+100,1023))
(D/'sensor_specs.json').write_text(json.dumps(S,indent=2,allow_nan=False))
for m in ['scripts.configure','ml.generate_datasets','ml.validate_datasets']:subprocess.run([sys.executable,'-m',m],check=True)
