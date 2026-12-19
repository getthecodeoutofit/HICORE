from config.core import *
import pandas as pd,sys,subprocess,argparse
def main():
 a=argparse.ArgumentParser()
 a.add_argument('log');a.add_argument('--references',help='JSON of known equivalent signal values for stable run')
 a.add_argument('--apply',action='store_true')
 opt=a.parse_args()
 x=pd.read_csv(opt.log) if opt.log.endswith('.csv') else pd.read_json(opt.log,lines=True)
 x=x[(x.asset_id=='hicore-node-1')&(x.sensor_ok==127)&(x.source=='real')].sort_values('ts_epoch_ms')
 if len(x)<300 or x.ts_epoch_ms.max()-x.ts_epoch_ms.min()<590000:raise ValueError('Need at least ten minutes of stable normal data')
 x=x.tail(1800)
 S['baselines']={}
 for i,k in enumerate(R):
  y=x[k].astype(float)
  y=y/[16,S['hz'],1,58.2,1,1,1][i]
  noise=float(y.diff().std()/math.sqrt(2))
  S['baselines'][k]=dict(mean=float(y.mean()),std=float(y.std()),noise=noise)
  S['noise'][i]=round(clip(noise,.001,[.5,1,3,.3,6,2,2][i]),6)
 S['clear']=int(clip(round(x.turbidity_raw.median()),S['opaque']+100,1023))
 if opt.references:
  refs=json.load(open(opt.references))
  for k,target in refs.items():
   if k not in A:raise ValueError(k)
   anchor=interp(float(x[k].median()),A[k],True)
   pairs=sorted([point for point in A[k] if point[0]!=anchor]+[[anchor,target]])
   if any(a[1]>=b[1] for a,b in zip(pairs,pairs[1:])):raise ValueError('Non-monotonic '+k)
   A[k]=pairs
 print(json.dumps(S['baselines'],indent=2))
 if opt.apply:
  for name,data in [('sensor_specs',S),('excavator_profile',P)]:(D/(name+'.json')).write_text(json.dumps(data,indent=2,allow_nan=False))
  for cmd in ['scripts.configure','ml.generate_datasets --seeds 2','ml.extended','ml.validate_datasets','tests.parity']:subprocess.run([sys.executable,'-m',*cmd.split()],check=True)
if __name__=='__main__':main()
