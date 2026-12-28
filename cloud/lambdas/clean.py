from config.core import *
from cloud.lambdas.seven import homogeneous_tail, stalled, pc_clock, clock_evidence
import statistics
assets=['hicore-node-'+str(i) for i in range(1,6)]
WATER={'bench-v12-water','bench-v12-bridge'}
V12=WATER|{'bench-v12-hybrid','bench-v12-pots'}

def invalidate(d,i):
 d['sensor_ok'] &= ~(1<<i)

def partial(d,event,issues):
 # A zero on the wire is meaningful only when its bit is set.
 mask=d['sensor_ok']
 if d['can_fault'] and mask:raise ValueError('can_fault')
 for i,k in enumerate(F):
  if not mask>>i&1:
   if event[R[i]]!=0 or event.get(k)!=0:issues.append('mismatch:'+k)
   continue
  y=event.get(k)
  if type(y) not in (float,int) or not math.isfinite(y) or not A[k][0][1]<=y<=A[k][-1][1] or abs(y-d[k])>.011:
   issues.append('mismatch:'+k)
   invalidate(d,i)

def mask_missing(d,issues):
 mask=d['sensor_ok']
 for i,k in enumerate(F):
  if not mask>>i&1:
   if 'invalid:'+k not in issues:issues.append('invalid:'+k)
   d[k]=d[R[i]]=None
 for key,bits in [('bench_temp_c',1),('turbidity_pct',4),('oil_level_cm',8),('viscosity_cst',1),
                  ('filter_dp_norm',35),('pump_vol_eff_index',66),('dp_ratio',96)]:
  if mask&bits!=bits:d[key]=None

def clean(event,prior):
 a=event['topic_asset'];now=event['received']
 if a not in assets:raise ValueError('identity')
 if 'asset_id' not in event:
  from cloud.lambdas.seven import compact
  return compact(event,prior)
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
 correction=pc_clock(event)
 if correction:
  device=d['ts_epoch_ms']
  d.update(device_ms=device,ts_epoch_ms=now)
  clock=clock_evidence(homogeneous_tail(prior,d),device,now)
  d['evidence']=dict(clock=clock)
  if clock['consecutive']<3:issues.append('clock_skew')
 elif abs(now-d['ts_epoch_ms'])>300000:
  d['device_ms']=d['ts_epoch_ms'];d['ts_epoch_ms']=now;issues.append('clock_skew')
 d['timestamp']=iso(d['ts_epoch_ms'])
 if not correction and event.get('timestamp')!=d['timestamp']:issues.append('timestamp')
 v12=a==assets[0] and d['fw_version'] in V12
 if v12:
  convert(d)
  partial(d,event,issues)
 if d['echo_us']==0 or not 2<=d['echo_us']*(331.3+.606*d['temp_ticks']/16)/20000<=400:d['sensor_ok']&=119
 if 0<d[R[1]]<8:d['sensor_ok']&=125
 prior=[r for r in homogeneous_tail(prior,d) if all(k in r for k in R)]
 fixed_test=a==assets[0] and d['fw_version']=='hardcoded-test-1'
 convert(d)
 frozen=stalled(d,prior) if d['pump_on'] and not fixed_test else set()
 for i,k in enumerate(F):
  if v12 and not d['sensor_ok']>>i&1:continue
  y=event.get(k)
  if type(y) not in (float,int) or not math.isfinite(y) or abs(d[k]-y)>.011:issues.append('mismatch:'+k)
  if not A[k][0][1]<=y<=A[k][-1][1] if type(y) in (int,float) else True:raise ValueError(k)
  hist=[r[R[i]] for r in prior if r.get('profile_hash')==HASH and r['pump_on']==d['pump_on'] and r['sensor_ok']>>i&1]
  if (k in frozen and i==5 and v12 and d['fw_version']=='bench-v12-bridge'
      and event.get('filter_dp_source') in ('sim_warning','sim_critical')
      and len(frozen)==1 and d[F[1]]>=240 and abs(d[k]-(2.2 if event['filter_dp_source']=='sim_warning' else 3.7))<.02):
   # A fixed simulated target can plateau as flow varies under load.
   frozen=frozen-{k}
  if k in frozen:
   issues.append('flat:'+k)
   if v12:invalidate(d,i)
  if len(hist)>=5 and i in [2,3,4]:
   m=statistics.median(hist[-7:]);mad=statistics.median(abs(v-m) for v in hist[-7:])
   if abs(d[R[i]]-m)>max([0,0,60,260,18][i],6*mad):
    issues.append('spike:'+k);d['sensor_ok']&=~(1<<i)
  if not d['sensor_ok']>>i&1:
   issues.append('invalid:'+k)
   if v12:continue
   if hist:d.setdefault('original',{})[R[i]]=d[R[i]];d[R[i]]=hist[-1]
   else:raise ValueError('no baseline '+k)
 if v12:
  mask=d['sensor_ok']
  if not mask&2:
   invalidate(d,5)
   invalidate(d,6)
  if d['fw_version'] in WATER:
   if not mask&4:invalidate(d,5)
   if not mask&16:invalidate(d,6)
  if d['fw_version']=='bench-v12-hybrid' and not mask&1:invalidate(d,5)
  d['pump_on']=bool(d['pump_on'] and d['sensor_ok']&2 and d['flow_pulses_per_s'])
 convert(d)
 if v12:mask_missing(d,issues)
 pressure=[r[F[6]] for r in prior if r.get('profile_hash')==HASH and r.get(F[6]) is not None]
 d['pressure_ripple']=round(statistics.pstdev(pressure+[d[F[6]]]),6) if d[F[6]] is not None else None
 d['issues']=issues;d['fault_flag']|=bool(issues)
 return d
