from reference import *
import pandas as pd
import json,argparse
from prognosis import MODES,CALIBRATE_PUMP_LIMIT,CALIBRATE_PARTICLE_LIMIT,CALIBRATE_DRIFT_LIMIT
CASES=('filter','pump','oil','filter+pump','pump+oil','filter+oil','filter+pump+oil','survivor')
def simulate(mid,case,split,rng,clean=False):
    p=scenario()
    p['rated']=float(rng.choice([77,110,220]))
    p['CALIBRATE_ambient']=float(rng.uniform(21,35))
    n=301
    h=np.arange(n,dtype=float)
    duty=rng.uniform(60,100,n)
    u=(duty-45)/55
    speed=(1000+850*u)/1850
    ambient=p['CALIBRATE_ambient']
    heat,cav,water=rng.uniform(size=(3,n))
    damage=np.stack([1+.2*water,1+.35*cav,1+.5*heat+.25*water])
    clocks=np.cumsum(damage*(h>50),axis=1)
    age=np.asarray([(v/rng.uniform(110,310))**rng.uniform(1,2) if k in case else np.zeros(n) for k,v in zip(MODES,clocks)])
    f,b,o=age
    temp=25+10*(.62+.38*u+.06*heat)
    ticks=np.rint(16*(temp+rng.normal(0,.08,n)))
    equiv=ambient+(ticks/16-25)*p['heat']/(p['cooling']*p['CALIBRATE_rise'])
    rise=np.minimum(204,25+176*u+rng.normal(0,1,n))
    pump=np.rint(1023*rise/205)
    eta=p['CALIBRATE_efficiency']-.068*b
    pulse=np.maximum(1,np.rint(4.2*duty/100*eta/p['CALIBRATE_efficiency']*75+rng.normal(0,.48,n)))
    q=pulse/75
    qeq=q/(4.2*duty/100)*p['rated']*speed*p['CALIBRATE_efficiency']
    mu=legacy.viscosity_cst(equiv)*(1+.2*o)
    fd=(.4+3.1*f)*mu*qeq/(30*p['rated']*p['CALIBRATE_efficiency'])
    adc=np.rint(np.clip(fd/3.5*1022+rng.normal(0,.6,n),1,1022))
    vibration=1.4*(p['rated']/110)**.3*speed**1.5*(.6+.4*rise/205)*(1+1.1*b)*(1+.02*cav)
    vib_step=3.9*9.80665/(2*math.pi*50)
    counts=np.rint(np.clip(vibration+rng.normal(0,.02,n),0,45)/vib_step)
    echo=np.rint((41+rng.normal(0,1,n))/.1715)
    def adc10(v):return np.clip(np.rint(10.23*v+rng.normal(0,1,n)),1,1022)
    white=adc10(75-.7*(.8+22.6*o))
    red=adc10(5+65*np.exp(-.18*o))
    green=adc10(5+67*np.exp(-1.18*o))
    flick=.32+.22*cav
    flags=np.zeros(n,int)
    if not clean:
        for bit in (1,2,4,8,16):
            flags[rng.choice(np.arange(1,n),2,replace=False)]|=bit
    echo[flags&4>0]=0
    ticks[flags&8>0]=-127*16
    pulse[flags&1>0]=0
    counts[flags&2>0]=np.nan
    white[flags&16>0]=0
    raw=np.stack([ticks/16,pulse/75,duty,echo*.1715,counts*vib_step,white/10.23,flick,red/10.23,green/10.23,adc,pump],axis=1)
    v=convert(raw,flags,p)
    df=pd.DataFrame(v,columns=FIELDS)
    df['pump_inlet_pressure_bar_g']=np.where(df.pump_outlet_pressure_bar_g.notna(),0.,np.nan)
    df['filter_outlet_pressure_bar_g']=np.where(df.filter_inlet_pressure_bar_g.notna(),0.,np.nan)
    df['pump_case_drain_flow_lpm']=np.nan
    df['oil_water_saturation_pct']=np.nan
    df['thermal_dose_h']=df.dose_rate.shift(1,fill_value=0).cumsum()
    df['particle_growth']=df.oil_particles_ge_4um_per_ml.diff()
    df['filter_reference_bar']=df.filter_resistance*30*p['rated']*p['CALIBRATE_efficiency']
    df['pump_index']=df.volumetric_efficiency
    df['oil_index']=np.maximum(np.log2(df.oil_particles_ge_4um_per_ml/180)/np.log2(CALIBRATE_PARTICLE_LIMIT/180),abs(df.viscosity_drift)/CALIBRATE_DRIFT_LIMIT)
    crossings=[df.filter_inlet_pressure_bar_g>=3.5,df.pump_index<=CALIBRATE_PUMP_LIMIT,df.oil_index>=1]
    events=[int(np.flatnonzero(c)[0]) if c.any() else n for c in crossings]
    end=min(min(events),n-1)
    cause=MODES[np.argmin(events)] if min(events)<n else 'censored'
    for k,progress in zip(MODES,age):
        df[k+'_ttf_h']=end-h if cause==k else np.nan
        df[k+'_censored']=cause!=k
        df[k+'_severity']=np.minimum(1,progress)
    cols=dict(machine_id=mid,scenario=case,split=split,op_hours=h,hours_per_day=rng.integers(5,14),rated_lpm=p['rated'],ambient_c=ambient,duty_pct=duty,temp_ticks=ticks,flow_pulses_10s=pulse,echo_us=echo,vib_counts_rms=counts,white_adc=white,red_adc=red,green_adc=green,filter_adc=adc,pump_adc=pump,flicker_pct=flick,flags=flags,heat=heat,cavitation=cav,water=water,first_event=cause,followup_h=end-h,censored=cause=='censored',source='synthetic')
    return df.assign(**cols).iloc[:end+1].copy()
def build(per_case=24,seed=20261219):
    if per_case<6 or per_case%6:raise ValueError('Use a multiple of six for machine splits')
    rng=np.random.default_rng(seed)
    runs=[]
    for i in range(per_case):
        for c in CASES:
            split=('fit','fit','fit','calibration','validation','test')[i%6]
            runs.append(simulate('SIM-%04d'%(len(runs)+1),c,split,rng))
    return pd.concat(runs,ignore_index=True)
if __name__=='__main__':
    cli=argparse.ArgumentParser()
    cli.add_argument('--per-case',type=int,default=24)
    cli.add_argument('--out',type=Path,default=BASE/'episodes.csv.gz')
    args=cli.parse_args()
    df=build(args.per_case)
    assert df.groupby('machine_id').split.nunique().max()==1
    assert df.groupby('machine_id').op_hours.max().min()>=50
    df.to_csv(args.out,index=False,float_format='%.9g',compression={'method':'gzip','mtime':0})
    print(df.shape,df.drop_duplicates('machine_id').groupby(['split','first_event']).size().unstack(fill_value=0))
    print('Missing signals',(df['flags']!=0).sum())

