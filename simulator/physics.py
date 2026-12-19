from config.core import *
import numpy as np
cases='normal filter_clogging pump_degradation oil_degradation overheating combined_faults sensor_noise_variants cold_climate hot_climate heavy_duty_load light_duty_load'.split()
def sample(h,node,case,seed,session=False):
 rng=np.random.default_rng(seed)
 def noise(sd):return rng.normal(0,sd,h.shape)
 def chance(p):return rng.random(h.shape)<p
 allfault=case in ('combined_faults','maintenance','cold_climate','hot_climate','heavy_duty_load','light_duty_load')
 active={k:allfault or case.startswith(k) for k in C}
 ambient={'cold_climate':15,'hot_climate':40}.get(case,rng.uniform(22,35))+2*np.sin(h/600+node)
 shift=h%rng.uniform(8,10)
 u=h*3600
 cycle=u/rng.uniform(18,26)%1
 mode=np.select([shift<.012,shift<.08,shift%4>3.85,u%600<65,cycle<.1,cycle>.87],['off','idle','break','travel','hold','swing'],'dig')
 off=np.isin(mode,['break','off'])
 pressure=np.select([off,mode=='idle',mode=='travel',mode=='hold',mode=='swing',cycle>.85],[0,32,170,38,105,348],200-120*np.cos((cycle-.1)*8.4))
 if case in ('heavy_duty_load','light_duty_load'):pressure=np.where(pressure>=80,np.clip(pressure*(1.25 if case.startswith('heavy') else .65),80,350),pressure)
 labels={};event=np.full(h.shape,'',dtype='<U64')
 for k in ['oil','filter','pump']:
  life=rng.uniform(*P['operating'][k+'_life_h'])
  if k!='oil' and active['oil']:life*=.86
  if session:life=.79
  start=0 if session else (max(0,life-rng.uniform(90,390)) if seed>=10000 else rng.uniform(.12,.88)*life)
  period=life*1.035
  age=(h+start)%period
  wear=age/life if active[k] else np.full(h.shape,.03)
  health=np.clip(1-.8*wear,0,1)
  rul=np.maximum(0,life-age) if active[k] else np.full(h.shape,-1.)
  reset=(age<(1/12 if not session else 10/3600))&(h>0)&active[k]
  if session:reset=(h>.8176)&(h<.821)&active[k]
  event=np.where(reset,k+('_change' if k=='oil' else '_replacement'),event)
  labels.update({'h_'+k:health,k+'_status':np.select([health<=.2,health<=.44],['critical','warning'],'healthy'),k+'_rul_h':rul,k+'_life_h':life})
  for b in H:labels[k+'_within_'+str(b)]=((rul>=0)&(rul<=b)).astype(int)
  for suffix,val in zip(['price','replacement','failure'],costs(k)):labels[k+'_'+suffix+'_inr']=val
 oil,fil,pump=[(1-labels['h_'+k])/.8 for k in ['oil','filter','pump']]
 if h.size==1:rng=np.random.default_rng(seed+int(h[0]*3600000))
 pressure=np.where(off,0,np.clip(pressure+noise(1+5*pump),0,P['relief']))
 command=interp(pressure,P['expected_flow'])
 flow=command*(1-(.055+.22*pump)*pressure/P['relief']+noise(.003+.018*pump))
 warm=1-np.exp(-shift*5.7)
 foul=((h%1 if session else (h%1100)/1100)*35 if case=='overheating' or allfault else 0)
 temp=ambient+warm*(57+node+10*pressure/350-.68*ambient+11*pump+foul)
 vib=np.where(off,0,1.45+.5*pressure/350+5.5*pump**2)
 clog=(1+10*fil**2)*(1+.16*oil)
 dp=P['clean_dp']*clog*viscosity(temp)/46*(1+.06*oil)*flow/P['flow_ref']
 bypass=dp>=P['bypass']
 dp=np.minimum(dp,P['bypass']+.4*fil)
 code=15+node*.18+6.2*oil+1.6*bypass+np.where((oil>.5)&(u%3600<100),.6,0)
 level=79-12*(h%160)/160-5*oil
 event=np.where((h>0)&(h%160<1/12)&(h>=160),'oil_top_up',event)
 z=[interp(x,A[k],True) for x,k in zip([temp,flow,code,level,vib,dp,pressure],F)]
 if h.size==1:rng=np.random.default_rng(seed+int(h[0]*3600000))
 noisy=case=='sensor_noise_variants'
 n=S['noise'];scale=1.35 if noisy else 1
 ticks=np.rint(16*(z[0]+noise(n[0])))
 pulses=np.where(off,0,np.maximum(8,np.rint((z[1]+noise(n[1]*scale))*S['hz'])))
 ldr=S['clear']-z[2]*(S['clear']-S['opaque'])/100+np.clip(noise(n[2]),-3,3)+(h%100/10 if noisy else 0)
 gap=S['full_gap']+S['height']*(1-z[3]/100)+noise(n[3])+chance(S['spike'])*noise(3)
 echo=np.rint(.3*np.rint(gap/.3)*20000/(331.3+.606*ticks/16))
 echo=np.where(chance(S['timeout']*(2 if noisy else 1))|(case=='dropout'),0,echo)
 vibration=np.maximum(rng.integers(2,7,h.shape),z[4]/S['mm_s']+noise(1.7*scale)+60*(chance(S['spike'])|(case=='spikes')))
 def adc(x,fs):return x*1023/fs+np.clip(noise(1.1*scale),-2,2)
 raw=[ticks,pulses,1023-ldr if S['invert'] else ldr,echo,vibration,adc(z[5],S['filter_fs']),adc(z[6],S['pump_fs'])]
 raw={k:np.clip(np.rint(x),lo,hi).astype(int) for k,x,lo,hi in zip(R,raw,S['raw_min'],S['raw_max'])}
 mask=127-8*(echo==0)-4*chance(S['dropout']*(4 if noisy else 1))
 return dict(**raw,sensor_ok=mask,pump_on=~off,**derive(raw)),dict(**labels,work_mode=mode,ambient_c=ambient,maintenance=event,downtime_inr_h=S['downtime'])
class Rig:
 def __init__(self,asset,case,seed=32):
  self.asset=asset;self.case=case;self.node=int(asset[-1]);self.seed=seed+self.node
 def row(self,sec,ms,i):
  data,_=sample(np.array([sec/3600]),self.node,self.case,self.seed,True)
  d={k:data[k][0].item() for k in R+['sensor_ok','pump_on']}
  d.update(asset_id=self.asset,machine_id=self.asset,device_id=self.asset,source='sim',seq=i%256,timestamp=iso(ms),ts_epoch_ms=ms,fw_version='3.0')
  return convert(d)
