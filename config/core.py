import json,math,hashlib
from pathlib import Path
from datetime import datetime,timezone
D=Path(__file__).parent
S,T=[json.loads((D/(k+'.json')).read_text()) for k in ('sensor_specs','thresholds')]
R,F=S['raw'],S['fields']
levels=['healthy','warning','critical']
def digest(x):return hashlib.sha256(json.dumps(x,sort_keys=True).encode()).hexdigest()
def iso(ms):return datetime.fromtimestamp(ms/1000,timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')
def clip(x,a=0,b=1):return min(b,max(a,x))
def viscosity(t):
 a,b,c=S['curve']
 return a*(b/a)**((t-40)/20) if t<=60 else b*(c/b)**((t-60)/40)
def convert(d):
 t,n,l,e,v,f,p=[d[k] for k in R]
 t/=16
 if S['invert']:l=1023-l
 dist=e*(331.3+.606*t)/20000
 vals=[t,n/S['hz'],100*clip((S['clear']-l)/(S['clear']-S['opaque'])),max(0,S['height']-dist) if e else 0,v*S['mm_s'],f*S['filter_fs']/1023,p*S['pump_fs']/1023]
 scale=S[d['scaling_profile']]
 on=d.get('pump_on',bool(n))
 risk=max([0]+[j for i,x in enumerate(vals) if (on or i not in (1,5,6)) and d['sensor_ok']>>i&1 for j,k in enumerate(('warning','critical'),1) if T['direction'][i]*(x-T[k][i])>=0])
 d.update(zip(F,[round(x*y,5) for x,y in zip(vals,scale)]))
 d.update(dp_ratio=round(d[F[5]]/d[F[6]],5) if p else 0,status=levels[risk],fault_flag=bool(risk or d['sensor_ok']!=127 or d.get('can_fault')))
 return d
class Window:
 def __init__(self):
  from collections import deque
  self.q=deque(maxlen=30);self.avg={}
 def apply(self,d):
  for k in F:
   x=d[k];a=[r[k] for r in self.q]+[x];m=sum(a)/len(a)
   self.avg[k]=.2*x+.8*self.avg.get(k,x)
   for suffix,val in zip(('mean','std','rate','ewma'),(m,math.sqrt(sum((z-m)**2 for z in a)/len(a)),(x-a[0])/max(.001,(d['ts_epoch_ms']-self.q[0]['ts_epoch_ms'])/1000) if self.q else 0,self.avg[k])):
    d[k+'_'+suffix]=round(val,6)
  d['viscosity']=round(viscosity(d[F[0]]),4);self.q.append(d)
  return d
