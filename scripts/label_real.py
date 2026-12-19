from cloud.lambdas.aggregate import summarize
from config.core import *
import pandas as pd,sys
x=pd.read_parquet(sys.argv[1]).sort_values('ts_epoch_ms')
x=x[(x.source=='real') & (x.asset_id=='hicore-node-1') & x.profile_hash.eq(HASH)]
labels=pd.read_csv(sys.argv[2])
rows=[]
for _,g in x.groupby(x.ts_epoch_ms//300000):
 rows.append(summarize(g.to_dict('records')))
f=pd.DataFrame(rows)
f['source']='real'
required=['ts_epoch_ms','run_id']+[k+'_'+s for k in C for s in ['status','rul_h','life_h']]
out=f.merge(labels[required],on='ts_epoch_ms',validate='one_to_one')
if out.empty:raise ValueError('No verified 5-minute labels')
for k in C:
 assert out[k+'_status'].isin(levels).all()
 r=out[k+'_rul_h']
 for h in H:out[f'{k}_within_{h}']=((r>=0)&(r<=h)).astype(float).where(r>=0)
for _,g in out.groupby('run_id'):
 if not g.ts_epoch_ms.diff().dropna().eq(300000).all():raise ValueError('Split discontinuous runs')
out.to_parquet(sys.argv[3],index=False)
