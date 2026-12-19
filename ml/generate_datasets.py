from simulator.physics import *
import pandas as pd,argparse,shutil
base=Path('ml/datasets')
signals=F+['filter_dp_norm','pump_vol_eff_index','viscosity_cst','dp_ratio']
def build(family,case,node,seed,hours,step):
 life=family=='life'
 count=int(hours*(12 if life else 3600/step))
 m=10 if life else 1
 dt=300 if life else step
 h=(np.arange(count*m)*dt/m)/3600
 data,labels=sample(h,node,case,seed,not life)
 last=slice(m-1,None,m)
 def pick(x):return x[last] if isinstance(x,np.ndarray) else x
 d={k:pick(x) for k,x in {**data,**labels}.items()}
 d['maintenance']=labels['maintenance'][::m].copy() if life else labels['maintenance']
 if life:
  for i in np.flatnonzero(labels['maintenance']!=''):d['maintenance'][i//m]=labels['maintenance'][i]
 for k in signals:
  if life:
   x=data[k].reshape(count,m)
   stats=[x.mean(1),x.std(1),x.min(1),x.max(1),np.quantile(x,.95,axis=1)]
  else:
   roll=pd.Series(d[k]).rolling(30,min_periods=1)
   stats=[roll.mean(),roll.std(ddof=0),roll.min(),roll.max(),roll.quantile(.95)]
  for suffix,val in zip(['mean','std','min','max','p95'],stats):d[k+'_'+suffix]=np.asarray(val)
  d[k+'_rate']=np.diff(d[k],prepend=d[k][0])/dt
  d[k+'_ewma']=pd.Series(d[k]).ewm(alpha=.2,adjust=False).mean().values
 run=f'{family}-{case}-{node}-{seed}'
 d.update(pressure_ripple=d['pump_dp_bar_std'],operating_hours=h[last],asset_id=f'hicore-node-{node}',run_id=run,scenario=case,profile_hash=HASH,thresholds_hash=TH,units_profile=S['profile'],timestamp=pd.to_datetime(1735689600+np.rint(h[last]*3600),unit='s',utc=True))
 return pd.DataFrame(d).round(8)
def compat(x):
 out=x[['timestamp','oil_temp_c','flow_lpm','oil_level_pct','vibration_rms_mms']].copy()
 out.columns=['timestamp','oil_temperature_c','oil_flow_lpm','oil_level_pct','pump_vibration_rms_mm_s']
 out['dust_contamination_particles_ge_4um_per_ml']=''
 for k in ['filter','pump']:
  out[k+'_inlet_pressure_bar_g']=x.filter_dp_bar if k=='filter' else 0
  out[k+'_outlet_pressure_bar_g']=x.pump_dp_bar if k=='pump' else 0
 for k in ['pump','filter']:out[k+'_status']=x[k+'_status'].str.title()
 for k in ['pump','filter']:out[k+'_rul_min']=np.maximum(-1,60*x[k+'_rul_h'])
 out['oil_cleanliness_iso4um_proxy']=x.oil_cleanliness_iso4um
 out['profile_hash']=HASH
 out.to_csv('frontend/01_healthy.csv',index=False)
def write(df,path,fmt):
 file=path.with_suffix('.'+fmt)
 if fmt=='csv':df.to_csv(file,index=False)
 else:df.to_parquet(file,index=False,compression='zstd')
 if file.stat().st_size>50000000:
  file.unlink()
  for j,g in enumerate(np.array_split(np.arange(len(df)),2)):yield from write(df.iloc[g],path.with_name(path.name+'-'+str(j)),fmt)
 else:yield dict(file=file.name,rows=len(df),bytes=file.stat().st_size,run_id=df.run_id.iloc[0],asset_id=df.asset_id.iloc[0])
def main():
 a=argparse.ArgumentParser()
 a.add_argument('--size',choices=['preview','standard','full'],default='standard')
 a.add_argument('--format',choices=['csv','parquet','both'],default='parquet')
 a.add_argument('--profile',default=HASH)
 a.add_argument('--step',type=int,choices=[1,10],default=10)
 a.add_argument('--seeds',type=int,default=1)
 args=a.parse_args()
 assert args.profile in (HASH,'excavator_eq')
 base.mkdir(exist_ok=True,parents=True)
 n={'preview':1,'standard':500,'full':10000}[args.size]
 print('Approx MB per format',int(55*args.seeds*(n*12+3600/args.step)*.0016),flush=True)
 rows=[]
 for family in ['session','life']:
  for j,case in enumerate(cases):
   for node in range(1,6):
    split='unseen_climate_load' if j>=7 else {1:'train',2:'train',3:'val',4:'test',5:'unseen_node'}[node]
    for rep in range(args.seeds):
     seed=8317+node+100*j+10000*rep
     df=build(family,case,node,seed,n if family=='life' else 1,args.step)
     if j==0 and node==1 and family=='session' and not rep:
      compat(df);df.head(200).to_csv(base/'demo.csv',index=False)
     for fmt in (['parquet','csv'] if args.format=='both' else [args.format]):
      for record in write(df,base/df.run_id.iloc[0],fmt):rows.append(dict(**record,split=split,family=family,scenario=case))
  print(family,len(rows),flush=True)
 manifest=pd.DataFrame(rows)
 manifest.to_csv(base/'manifest.csv',index=False)
 for name,g in manifest.groupby('split'):g.to_csv(base/(name+'.csv'),index=False)
 print(manifest.groupby('family')[['bytes','rows']].sum())
if __name__=='__main__':main()
