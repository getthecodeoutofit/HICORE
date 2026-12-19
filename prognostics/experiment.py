import json
from reference import *
from prognosis import *
import pandas as pd

def load(data,split,stride=1):
    records=[]
    assert data.groupby('machine_id').split.nunique().max()==1
    for mid,group in data[data.split==split].groupby('machine_id'):
        g=group.sort_values('op_hours')
        assert g.op_hours.is_unique and np.all(np.diff(g.op_hours)==1)
        raw=g[list(INPUTS)].to_numpy()
        ok=np.isfinite(raw).all(axis=1)
        if not ok[0] or ok[:50].sum()<40:continue
        x=pd.DataFrame(raw).ffill(limit=2).to_numpy()
        if not np.isfinite(x).all():continue
        obs=signals(x)
        states=kalman(obs)
        idx=np.arange(50,len(g)-1,stride)
        idx=idx[ok[idx]]
        if not len(idx):continue
        cause=g.first_event.iloc[0]
        mode=MODES.index(cause)+1 if cause in MODES else 0
        levels=g[['filter_inlet_pressure_bar_g','volumetric_efficiency','oil_index']].ffill().to_numpy()
        level=(levels[idx]-[.4,1-10/110,0])/[3.1,CALIBRATE_PUMP_LIMIT-(1-10/110),1.]
        slope=(level-(levels[idx-25]-[.4,1-10/110,0])/[3.1,CALIBRATE_PUMP_LIMIT-(1-10/110),1.])/25
        raw_t=np.where(level>=1,0,np.where(slope>0,(1-level)/np.maximum(slope,EPS),np.inf))
        records.append(dict(machine=np.repeat(mid,len(idx)),age=idx,mode=np.repeat(mode,len(idx)),time=g.followup_h.to_numpy()[idx],x=sequences(obs)[idx],state=states[idx],raw_t=raw_t))
    if not records:raise ValueError('No usable machines for '+split)
    return {k:np.concatenate([r[k] for r in records]) for k in records[0]}

def labels(d):
    time=d['time'][:,None]
    done=(d['mode'][:,None]>0)&(time<=HOURS)&(time>HOURS-5)
    return np.where(done,d['mode'][:,None],np.where(time>=HOURS,0,-1)).astype('int64')

def observed(d,t):
    eligible=(d['time']>=t)|(d['mode']!=0)
    event=(d['time'][:,None]<=t)&(d['mode'][:,None]==np.arange(1,4))
    return eligible,event.astype(float)

def output(data,model):
    phys=hazards(data['state'])
    z=gru(data['x'],model['weights'])
    event=lambda t: ((t.min(1)[:,None,None]<=HOURS[None,:,None])&(t.argmin(1)[:,None,None]==np.arange(3))).astype(float)
    a=data['x'][:,-1,:3]
    return dict(raw_linear=event(data['raw_t']),indicators=event(np.where(a>=1,0,np.inf)),physics=incidence(phys),learned=incidence(softmax(z)),fused=calibrated(fuse(phys,z,model['alpha']),model['cal']))

