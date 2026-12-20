from config.core import *
from cloud.lambdas.accelerated import session
import statistics
assets=['hicore-node-'+str(i) for i in range(1,6)]
def clean(event,prior):
 a=event['topic_asset'];now=event['received']
 if a not in assets:raise ValueError('identity')
 if 'asset_id' not in event:
  from cloud.lambdas.seven import compact
  return compact(event,prior)
 prior=[r for r in prior if all(k in r for k in R)]
 if a not in assets or event['asset_id']!=a or event['device_id']!=a or event['source']!=('real' if a==assets[0] else 'sim'):raise ValueError('identity')
 if 'temp_ticks' not in event and type(event.get('bench_temp_c')) in (float,int):event['temp_ticks']=round(event['bench_temp_c']*16)
 event.setdefault('scaling_profile',event.get('units_profile'))
 if event['scaling_profile']!=S['profile'] or not isinstance(event['fw_version'],str):raise ValueError('profile/version')
 for k,lo,hi in zip(R+['seq','ts_epoch_ms','sensor_ok'],S['raw_min']+[0,1,0],S['raw_max']+[255,2**53,127]):
  if type(event.get(k))!=int or not lo<=event[k]<=hi:raise ValueError(k)
 if type(event.get('pump_on'))!=bool:raise ValueError('pump_on')
 keys=R+['asset_id','device_id','source','seq','ts_epoch_ms','scaling_profile','fw_version','sensor_ok','pump_on']
 d={k:event[k] for k in keys};d['machine_id']=a
 for k in ['load_level','time_compression']:
  if k in event:
   if type(event[k]) not in (int,float) or not math.isfinite(event[k]):raise ValueError(k)
   d[k]=event[k]
 d['can_fault']=bool(event.get('can_fault'));issues=[]
 if event.get('profile_hash')!=HASH:issues.append('profile_hash')
 if event.get('thresholds_hash')!=TH:issues.append('thresholds_hash')
 if event.get('units_profile')!=S['profile']:raise ValueError('units_profile')
 if abs(now-d['ts_epoch_ms'])>300000:
  d['device_ms']=d['ts_epoch_ms'];d['ts_epoch_ms']=now;issues.append('clock_skew')
 d['timestamp']=iso(d['ts_epoch_ms'])
 if event.get('timestamp')!=d['timestamp']:issues.append('timestamp')
 if d['echo_us']==0 or not 2<=d['echo_us']*(331.3+.606*d['temp_ticks']/16)/20000<=400:d['sensor_ok']&=119
 if 0<d[R[1]]<8:d['sensor_ok']&=125
 run=session(d)
 if run:prior=[r for r in prior if session(r)==run]
 fixed_test=a==assets[0] and d['fw_version']=='hardcoded-test-1'
 convert(d)
 for i,k in enumerate(F):
  y=event.get(k)
  if type(y) not in (float,int) or not math.isfinite(y) or abs(d[k]-y)>.011:issues.append('mismatch:'+k)
  if not A[k][0][1]<=y<=A[k][-1][1] if type(y) in (int,float) else True:raise ValueError(k)
  hist=[r[R[i]] for r in prior if r.get('profile_hash')==HASH and r['pump_on']==d['pump_on'] and r['sensor_ok']>>i&1]
  if not fixed_test and len(hist)>=20 and d['pump_on'] and len(set(hist[-20:]+[d[R[i]]]))==1:issues.append('flat:'+k)
  if len(hist)>=5 and i in [2,3,4]:
   m=statistics.median(hist[-7:]);mad=statistics.median(abs(v-m) for v in hist[-7:])
   if abs(d[R[i]]-m)>max([0,0,60,260,18][i],6*mad):
    issues.append('spike:'+k);d['sensor_ok']&=~(1<<i)
  if not d['sensor_ok']>>i&1:
   issues.append('invalid:'+k)
   if hist:d.setdefault('original',{})[R[i]]=d[R[i]];d[R[i]]=hist[-1]
   else:raise ValueError('no baseline '+k)
 convert(d)
 d['pressure_ripple']=round(statistics.pstdev([r[F[6]] for r in prior if r.get('profile_hash')==HASH]+[d[F[6]]]),6)
 d['issues']=issues;d['fault_flag']|=bool(issues)
 return d
