import json,math,hashlib
from pathlib import Path
from datetime import datetime,timezone
D=Path(__file__).parent
S,T,P=[json.loads((D/(k+'.json')).read_text()) for k in ('sensor_specs','thresholds','excavator_profile')]
R,F=S['raw'],S['fields']
A=P['anchors']
assert set(F)==set(A)
levels=['healthy','warning','critical']
C=['filter','pump','oil']
H=P['horizons']
K=['filter_dp_norm','pump_vol_eff_index','vibration_rms_mms','oil_cleanliness_iso4um','oil_temp_c']
def digest(x):return hashlib.sha256(json.dumps(x,sort_keys=True).encode()).hexdigest()
HASH=digest([P,S])
TH=digest(T)
def iso(ms):return datetime.fromtimestamp(ms/1000,timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')
def clip(x,a=0,b=1):return min(b,max(a,x))
def interp(x,points,inv=False):
 if inv:points=[(y,x) for x,y in points]
 if hasattr(x,'shape'):
  import numpy as np
  return np.interp(x,*zip(*points))
 if x<=points[0][0]:return points[0][1]
 for (a,b),(c,d) in zip(points,points[1:]):
  if x<=c:return b+(x-a)*(d-b)/(c-a)
 return points[-1][1]
def viscosity(t):
 a,b,c=P['viscosity']
 if hasattr(t,'shape'):
  import numpy as np
  return np.where(t<=60,a*(b/a)**((t-40)/20),b*(c/b)**((t-60)/40))
 return a*(b/a)**((t-40)/20) if t<=60 else b*(c/b)**((t-60)/40)
def costs(k):
 part,labor,h=S['prices'][k]
 price=part*(P['tank_l'] if k=='oil' else 1)
 return price,price+labor,price+labor+h*S['downtime']
def derive(d):
 t,n,l,e,v,f,p=[d[k] for k in R]
 t=t/16
 if S['invert']:l=1023-l
 dist=e*(331.3+.606*t)/20000
 bench=[t,n/S['hz'],(S['clear']-l)*100/(S['clear']-S['opaque']),(S['height']+S['full_gap']-dist)*100/S['height'],v*S['mm_s'],f*S['filter_fs']/1023,p*S['pump_fs']/1023]
 out={k:interp(x,A[k]) for k,x in zip(F,bench)}
 temp,q,code,lvl,vib,fd,pd=out.values()
 visc=viscosity(temp)
 expected=interp(pd,P['expected_flow'])
 def ratio(x,y):
  if hasattr(y,'shape'):
   import numpy as np
   return np.divide(x,y,out=np.zeros_like(y,dtype=float),where=y>0)
  return x/y if y else 0
 out.update(bench_temp_c=t,turbidity_pct=interp(bench[2],[[0,0],[100,100]]),oil_level_cm=lvl*P['tank_height_cm']/100,viscosity_cst=visc,filter_dp_norm=ratio(fd*P['viscosity'][0]*P['flow_ref'],visc*q),pump_vol_eff_index=ratio(q,expected),dp_ratio=ratio(fd,pd))
 return out
def convert(d):
 d.update({k:round(float(v),6) for k,v in derive(d).items()})
 risk=0
 for k,(w,c,s) in T.items():
  i=F.index(k) if k in F else 1
  if not d['sensor_ok']>>i&1:continue
  if k=='filter_dp_bar' and (d['oil_temp_c']<40 and d[k]<P['bypass'] or not d['pump_on']):continue
  if k=='pump_vol_eff_index' and (d['pump_dp_bar']<80 or not d['sensor_ok']&64):continue
  risk=max(risk,2 if s*(d[k]-c)>=0 else int(s*(d[k]-w)>=0))
 d.update(profile_hash=HASH,thresholds_hash=TH,units_profile=S['profile'],scaling_profile=S['profile'],status=levels[risk],fault_flag=bool(risk or d['sensor_ok']!=127 or d.get('can_fault')))
 return d
