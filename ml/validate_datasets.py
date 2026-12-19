from simulator.physics import *
from ml.generate_datasets import base
import pandas as pd,numpy as np
def validate():
 ids=sum([p.read_text().splitlines() for p in [base/(x+'.txt') for x in ('train','val','test')]],[])
 assert len(set(ids))==len(ids)==39
 seen=set();total=0
 for p in sorted(base.glob('*.csv')):
  assert p.stat().st_size<50000000
  x=pd.read_csv(p,dtype={'fw_version':str},float_precision='round_trip')
  assert not x.isna().any().any() and np.isfinite(x.select_dtypes('number')).all().all()
  for k,lo,hi in zip(R,S['raw_min'],S['raw_max']):assert x[k].between(lo,hi).all() and (x[k]%1==0).all()
  assert np.allclose(x.flow_lpm,x[R[1]]/S['hz']*S[S['profile']][1],atol=.00001)
  for run,g in x.groupby('run_id'):
   assert run not in seen and g.ts_epoch_ms.is_monotonic_increasing
   seen.add(run);first=g.iloc[0];rig=Rig(first.asset_id,first.scenario,int(first.seed))
   dt=1 if p.stem=='raw_1s' else 10
   for i,row in enumerate(g.itertuples(index=False)):
    d=rig.row(i*dt,row.ts_epoch_ms,i,True)
    for k,v in d.items():
     value=getattr(row,k)
     assert (math.isclose(v,value,abs_tol=1e-6) if isinstance(v,float) else v==value),(p,i,k,v,value)
   ok=(g.sensor_ok&34)==34
   expected=(g.clog_factor*g.viscosity_true/S['curve'][0]*g.flow_pulses_per_s/S['hz']/S['flow_nominal']*S['clean']).clip(0,S['filter_fs'])
   assert ((expected-g.filter_dp_bar/S[S['profile']][5]).abs()[ok]<.011).all()
   for k in modes:
    rul=g[k+'_rul_h']
    assert ((rul==0)==(g[k+'_status']=='critical')).all()
    assert (rul.between(0,T['horizon_h'])==g[k+'_failure_within_horizon']).all()
    assert (g['h_'+k].diff().dropna()<=0).all()
  total+=len(x)
 assert set(ids)==seen
 print('validated',total,len(seen))
if __name__=='__main__':validate()
