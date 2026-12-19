import numpy as np
from math import erf
from datetime import date,timedelta
MODES=('filter','pump','oil')
HOURS=np.arange(5,301,5)
WINDOWS=(10,25,50,100)
IDX=np.searchsorted(HOURS,WINDOWS)
EPS=1e-10
INPUTS=('filter_resistance','volumetric_efficiency','oil_particles_ge_4um_per_ml','viscosity_drift','vibration_energy','oil_colour_index','thermal_dose_h')
CALIBRATE_PUMP_LIMIT=.85
CALIBRATE_PARTICLE_LIMIT=10000
CALIBRATE_DRIFT_LIMIT=.2
def observed(row):
    v=np.array([row.get(k) for k in INPUTS],float)
    if not np.isfinite(v).all() or min(v[:3])<=0 or v[1]>1 or v[4]<0 or v[6]<0:return None
    return v

def signals(rows):
    x=np.asarray(rows,float)
    base=np.nanmedian(x[:50],axis=0)
    if not np.isfinite(base).all() or base[1]<=CALIBRATE_PUMP_LIMIT or base[2]>=CALIBRATE_PARTICLE_LIMIT or abs(base[3])>=CALIBRATE_DRIFT_LIMIT:raise ValueError('Invalid commissioning baseline')
    a=(x[:,0]/base[0]-1)/(3.5/.4-1)
    b=(base[1]-x[:,1])/(base[1]-CALIBRATE_PUMP_LIMIT)
    c=np.maximum(np.log(x[:,2]/base[2])/np.log(CALIBRATE_PARTICLE_LIMIT/base[2]),(abs(x[:,3])-abs(base[3]))/(CALIBRATE_DRIFT_LIMIT-abs(base[3])))
    dose=np.diff(x[:,6],prepend=x[0,6])
    return np.column_stack((a,b,c,x[:,4]/max(EPS,base[4])-1,x[:,5]-base[5],np.clip(dose,0,100),np.diff(np.log(x[:,2]),prepend=np.log(x[0,2]))))

def kalman(signal):
    n=len(signal)
    state=np.zeros((3,2))
    cov=np.tile(np.diag([1.,.01]),(3,1,1))
    A=np.array([[1.,1.],[0.,1.]])
    out=np.zeros((n,3,5))
    r=np.maximum(np.var(signal[:50,:3],axis=0),1e-5)
    for i,z in enumerate(signal[:,:3]):
        state=state@A.T
        cov=A@cov@A.T+r[:,None,None]*np.diag([.02,.0002])
        k=cov[:,:,0]/(cov[:,0,0]+r)[:,None]
        state+=k*(z-state[:,0])[:,None]
        cov-=k[:,:,None]*cov[:,:1,:]
        out[i]=np.column_stack((state,cov[:,0,0],cov[:,0,1],cov[:,1,1]))
    return out

def sequences(x,width=32):
    return np.lib.stride_tricks.sliding_window_view(np.pad(x,((width-1,0),(0,0)),mode='edge'),width,axis=0).transpose(0,2,1)

def hazards(state):
    m,s,v,c,w=[state[:,:,j][:,None,:] for j in range(5)]
    t=HOURS[None,:,None]
    sd=np.sqrt(np.maximum(v+2*t*c+w*t*t,EPS))
    z=(m+t*s-1)/sd
    cdf=np.maximum.accumulate(.5*(1+np.vectorize(erf,otypes=[float])(z/np.sqrt(2))),axis=1)
    logS=np.log(np.maximum(1-cdf,EPS))
    rate=-np.diff(logS,axis=1,prepend=0)
    total=rate.sum(2,keepdims=True)
    return np.concatenate([np.exp(-total),rate*(-np.expm1(-total))/np.maximum(total,EPS)],axis=2)

def incidence(h):
    alive=np.cumprod(h[:,:,0],axis=1)
    return np.cumsum(np.column_stack((np.ones(len(h)),alive[:,:-1]))[:,:,None]*h[:,:,1:],axis=1)

def gru(x,weights):
    a,b,c,d,w,v=[np.asarray(weights[k]) for k in ('weight_ih_l0','weight_hh_l0','bias_ih_l0','bias_hh_l0','weight','bias')]
    state=np.zeros((len(x),b.shape[1]))
    sig=lambda t:1/(1+np.exp(-np.clip(t,-60,60)))
    for t in x.transpose(1,0,2):
        ir,iz,inn=np.split(t@a.T+c,3,axis=1)
        hr,hz,hn=np.split(state@b.T+d,3,axis=1)
        gate=sig(iz+hz)
        state=gate*state+(1-gate)*np.tanh(inn+sig(ir+hr)*hn)
    return (state@w.T+v).reshape(len(x),len(HOURS),4)

def softmax(z):
    exp=np.exp(z-z.max(-1,keepdims=True))
    return exp/exp.sum(-1,keepdims=True)

def fuse(h,logits,alpha):
    return softmax((1-alpha)*np.log(np.maximum(EPS,h))+alpha*logits)

def calibrated(h,cal):
    raw=incidence(h)
    total=raw.sum(-1)
    fixed=np.interp(total,*cal)
    increments=np.diff(raw,axis=1,prepend=0)
    frac=increments/np.maximum(EPS,increments.sum(-1,keepdims=True))
    return np.cumsum(frac*np.diff(fixed,axis=1,prepend=0)[:,:,None],axis=1)

def quantiles(cdf):
    return [int(HOURS[np.argmax(cdf>=q)]) if np.any(cdf>=q) else None for q in (.1,.5,.9)]

def predict(series,model,hpd=None,asof=None):
    if len(series)<51 or not model:return None
    sig=signals(series)
    h=hazards(kalman(sig)[-1:])
    z=gru(sequences(sig)[-1:],model['weights'])
    cif=calibrated(fuse(h,z,model['alpha']),model['cal'])[0]
    mode_risk={k:cif[IDX,i].tolist() for i,k in enumerate(MODES)}
    median=quantiles(cif.sum(1))
    q={k:quantiles(cif[:,i]/cif[-1,i]) if cif[-1,i]>EPS else [None]*3 for i,k in enumerate(MODES)}
    days=lambda v:float(v)/hpd if v is not None and hpd and hpd>0 else None
    return dict(component_risk=mode_risk,rul_h=median,conditional_rul_h=q,
        conditional_days={k:list(map(days,r)) for k,r in q.items()},
        dates=[str(date.fromisoformat(asof)+timedelta(days=int(np.ceil(days(v))))) if asof and days(v)!=None else None for v in median],
        confidence=float(cif[IDX[2]].sum()))

def customer(result):
    risk=result['component_risk']
    scores={k:round(100*(1-v[2]),2) for k,v in risk.items()}
    key=max(risk,key=lambda k:risk[k][2])
    health=min(scores.values())
    status='act' if health<40 else 'plan' if health<70 else 'ok'
    low,mid,high=result['rul_h']
    window=[low,high] if low and high and status!='ok' else None
    reason={'pump':'Pump efficiency is falling','filter':'Filter resistance is rising','oil':'Oil condition is declining'}[key]
    if status=='ok':reason='No service forecast in the current planning window.'
    elif result['dates'][0] and result['dates'][2]:reason+=f". Plan service between {result['dates'][0]} and {result['dates'][2]}."
    return dict(condition=status,health=health,part_scores={k:round(v[2],6) for k,v in risk.items()},component_risk=risk,problem=key if status!='ok' else None,service_hours=window,inspect_now=health<25,note=reason)

def update(state,frames,model,item):
    if not model:return
    if state.get('version')!=model['version']:
        state.pop('current',None)
        state['version']=model['version']
    if item.get('sensor_fault'):
        state.pop('current',None)
        return
    if item.get('condition')=='nodata' and not frames:return
    if not frames:
        if state.get('current') and not item.get('learning'):
            item.update(state['current'])
            if 'pattern' in item:item['pattern']=None
        return
    state.pop('current',None)
    for row in frames:
        if row.get('op_hours') is None or row.get('state') not in ('dig','travel','idle') or row.get('q'):continue
        x=observed(row)
        if x is None:continue
        h=int(row['op_hours'])
        prev=state.get('hour')
        if prev is not None and h<=prev:continue
        if prev is not None and h>prev+1:state.clear()
        state['hour']=h
        rows=state.setdefault('samples',[])
        rows.append(x.tolist())
        if len(rows)>350:del rows[50]
        daily=state.setdefault('daily',{})
        day=row['ts'][:10]
        daily[day]=[daily.get(day,[h])[0],h]
        if len(daily)>31:del daily[min(daily)]
    if not state.get('samples') or item.get('condition')=='nodata':return
    row=frames[-1]
    if row.get('op_hours') is None or int(row['op_hours'])!=state.get('hour') or observed(row) is None or row.get('q') or row.get('state') not in ('dig','travel','idle'):return
    day=row['ts'][:10]
    use=[b-a for k,(a,b) in state['daily'].items() if k!=day and b>a]
    try:r=predict(state['samples'],model,np.median(use) if use else None,day)
    except ValueError:return
    if r and not item.get('learning'):
        state['current']=dict(customer(r),model_version=model['version'])
        item.update(state['current'])
        if 'pattern' in item:item['pattern']=None

