from config.core import *
import random
modes=['filter','pump','oil']
cases=['normal_operation','filter_clogging','pump_degradation','oil_degradation','overheating','combined_faults','sensor_noise_variants']
class Rig:
 def __init__(self,asset,scenario,seed=42,profile=None):
  self.asset,self.case,self.r,self.profile=asset,scenario,random.Random(seed),profile or S['profile']
  self.phase=self.r.random()*6
  self.life=self.r.uniform(5,7)
 def row(self,s,ms,seq,labels=False):
  r,c=self.r,self.case
  h=s/3600
  a=self.phase
  load=.8+.2*math.sin(s/170+a)
  age=s%7200
  on=age<7140
  ramp=min(1,age/4)*on
  end=[self.life+i*.32 if c in (cases[i+1],cases[5]) or i==2 and c==cases[4] else None for i in range(3)]
  f,w,o=[clip(h*.8/x) if x else 0 for x in end]
  heat=c==cases[4]
  if heat:o=0
  ambient=30+1.8*math.sin(a+s/6000)
  temp=ambient+(17+6*(load-.8)+3*f+12*w+5*o)*(1-math.exp(-s/S['tau_s']))+min(58,h*6.6)*heat+r.gauss(0,S['noise'][0])
  ticks=round(temp*16);temp=ticks/16
  clog=math.exp(2.95*f)*(1+.2*o)
  visc=viscosity(temp)*(1+.08*o)
  q=S['flow_nominal']*(.8+.25*load)*ramp*(1-.4*w)/(1+.032*(clog-1))
  n=round(clip(q+r.gauss(0,S['noise'][1]),1,30)*S['hz']) if ramp else 0
  dp=clog*visc/S['curve'][0]*n/S['hz']/S['flow_nominal']*S['clean']
  pump=(5+1.35*load)*(1-.4*w)*ramp*(1+.13*(4<=age<6))+r.gauss(0,.03+.3*w)*on
  def adc(x,i):return int(clip(round(1023*x)+r.randint(-S['noise'][i],S['noise'][i]),0,1023))
  l=adc((S['clear']-(S['clear']-S['opaque'])*(.01+.79*o+.003*math.sin(h)))/1023,2)
  gap=S['full_gap']+.15*math.sin(s/19)+r.gauss(0,S['noise'][3])
  e=round(round(gap/.3)*.3*20000/(331.3+.606*temp))
  v=round(clip((.55+.24*(load-.8))*(1+6*w)*(1+.1*o)/S['mm_s']+r.gauss(0,.8),6,110)) if on else r.randint(2,6)
  raw=[ticks,n,1023-l if S['invert'] else l,e,v,adc(dp/S['filter_fs'],5),adc(pump/S['pump_fs'],6)]
  mask=127;issue='none'
  mult=12 if c==cases[6] else 1
  if r.random()<S['timeout']*mult:raw[3]=0;mask&=119;issue='timeout'
  elif r.random()<S['dropout']*mult or c=='dropout' and seq%10==0:
   i=r.randrange(7);mask&=~(1<<i);raw[i]=0;issue='dropout'
  elif r.random()<S['spike']*mult or c=='spikes' and seq%10==0:
   raw[3]+=600;raw[4]+=32;issue='spike'
  d=dict(asset_id=self.asset,device_id=self.asset,machine_id=self.asset,seq=seq%256,ts_epoch_ms=ms,timestamp=iso(ms),fw_version='2.0',scaling_profile=self.profile,source='sim',pump_on=on,load_level=round(load,5),sensor_ok=mask,quality=issue,**dict(zip(R,raw)))
  convert(d)
  if labels:
   d.update(clog_factor=clog,viscosity_true=visc,scenario=c,elapsed_h=h)
   for k,x in zip(modes,end):
    health=1 if not x else max(0,1-h*.8/x)
    rul=max(0,x-h) if x else -1
    price,labor,hours=S['prices'][k]
    d.update({ 'h_'+k:health,k+'_status':levels[sum(health<=z for z in T['health'])],k+'_rul_h':rul,k+'_failure_within_horizon':int(0<=rul<=T['horizon_h']),k+'_price':price,k+'_replacement':labor+price,k+'_failure_cost':price+labor+hours*S['downtime']})
   d['downtime_per_hour']=S['downtime']
  return d
