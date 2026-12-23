from config.core import *
from cloud.lambdas.accelerated import pack
import statistics
def summarize(batch):
 rows=[r for r in batch if r.get('profile_hash')==HASH]
 if not rows:return
 last=rows[-1]
 out=dict(asset_id=last['asset_id'],ts_epoch_ms=last['ts_epoch_ms']//300000*300000,observed_ms=last['ts_epoch_ms'],profile_hash=HASH,count=len(rows),pump_on=last['pump_on'])
 out['test_input']=all(r.get('source')=='sim' or (r['asset_id']=='hicore-node-1' and r.get('fw_version') in ('hardcoded-test-1','wroom-v6-replay','wroom-v6-pp','wroom-v6-pr','wroom-v6-rp','wroom-v6-rr','bench-v12-hybrid','bench-v12-pots','bench-v12-water')) for r in rows)
 out['valid_input']=last.get('sensor_ok')==127 and not last.get('can_fault') and not last.get('issues')
 modes=[]
 for r in rows:
  if r['pump_dp_bar'] is None or r['flow_lpm'] is None:continue
  modes.append('off' if not r['pump_on'] else 'idle' if r['pump_dp_bar']<80 else 'heavy' if r['pump_dp_bar']>240 else 'work')
 out['work_mode']=statistics.mode(modes) if modes else 'unknown'
 for k in F+['dp_ratio','filter_dp_norm','pump_vol_eff_index','viscosity_cst']:
  x=sorted(r[k] for r in rows if r[k] is not None)
  out[k]=last[k]
  if not x:
   for suffix in ('mean','std','min','max','p95'):out[k+'_'+suffix]=None
   continue
  pos=.95*(len(x)-1);j=int(pos)
  for key,val in zip(['mean','std','min','max','p95'],[statistics.mean(x),statistics.pstdev(x),x[0],x[-1],x[j]+(x[min(j+1,len(x)-1)]-x[j])*(pos-j)]):out[k+'_'+key]=round(val,6)
 out['pressure_ripple']=out['pump_dp_bar_std']
 from cloud.lambdas.seven import pack7
 pack7(rows,out)
 if last['asset_id']=='hicore-node-1' and last.get('fw_version','').startswith('bench-v12-'):
  out['sensor_ok']=last['sensor_ok']
  if last['sensor_ok']!=127:out['valid_input']=False
 pack(rows,out)
 return out
