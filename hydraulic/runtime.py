"""Portable inference for AWS Lambda and local playback. Requires only NumPy."""
from hydraulic.signals import *
from hydraulic.context import recent,patterns
from config.core import costs, T, levels
from pathlib import Path
from functools import lru_cache
import json,gzip,math,bisect

@lru_cache(maxsize=2)
def model(folder):
    path=Path(folder)
    m=json.loads((path/'meta.json').read_text())
    if m.get('window_seconds')!=30:raise ValueError('Require weights trained for 30 seconds')
    if (m['fields'],m['features'],m['profile'],m['thresholds'],m['horizons'])!=(F,NAMES,HASH,TH,TIMES):raise ValueError('Incompatible trained profile')
    with np.load(path/'lstm.npz',allow_pickle=False) as arrays:w=dict(arrays)
    if len(m['weights'])!=34:raise ValueError('Expected all 34 prediction heads')
    def trees():
        with gzip.open(path/'trees.json.gz','rt') as f:heads=json.load(f)
        if len(heads)!=34:raise ValueError('Expected all 34 prediction heads')
        return heads
    return m,w,trees

@lru_cache(maxsize=2)
def packed(folder):
    """All trees of all heads in flat arrays, so one pass walks them together."""
    path=Path(folder)/'packed.npz'
    if path.exists():
        # Written at build time from the same trees. Reading it skips the slow JSON parse.
        with np.load(path,allow_pickle=False) as d:
            return tuple(d[k] for k in ('left','right','index','cut','value','roots','head'))+(int(d['n']),int(d['depth']))
    left,right,index,value,roots,head=[],[],[],[],[],[]
    start=0
    for j,group in enumerate(model(folder)[2]()):
        for i,(a,b,c,d) in enumerate(group):
            roots.append(len(left));head.append(start+i%([5,5,3][j] if j<3 else 1))
            base=len(left)
            # A leaf points to itself and stays there for the rest of the walk.
            for k,(x,y) in enumerate(zip(a,b)):
                left.append(base+(k if x==-1 else x));right.append(base+(k if x==-1 else y))
            index.extend(c);value.extend(d)
        start+=[5,5,3][j] if j<3 else 1
    left,right=np.array(left),np.array(right)
    at=np.array(roots);depth=0
    while (left[at]!=at).any() or depth==0:
        # Depth is bounded by the deepest tree, found once per cold start.
        depth+=1;at=np.unique(np.r_[left[at],right[at]])
    return left,right,np.array(index),np.array(value,'f'),np.array(value,float),np.array(roots),np.array(head),start,depth

def boosted(folder,f):
    left,right,index,cut,value,at,head,n,depth=packed(folder)
    for _ in range(depth):at=np.where(f[index[at]]<cut[at],left[at],right[at])
    # Add in tree order with single precision, exactly as the original loop did.
    out=np.zeros(n,'f')
    np.add.at(out,head,value[at])
    return out

def neural(inputs,features,w,layers):
    for layer in range(layers):
        a,b,c,d=[w['lstm.'+k+'_l'+str(layer)] for k in ['weight_ih','weight_hh','bias_ih','bias_hh']]
        linear=inputs@a.T+(c+d)
        h=memory=np.zeros(b.shape[1],dtype='f')
        out=[]
        for row in linear:
            i,f,g,o=np.split(row+b@h,4)
            memory=memory/(1+np.exp(-f))+np.tanh(g)/(1+np.exp(-i))
            h=np.tanh(memory)/(1+np.exp(-o));out.append(h)
        inputs=np.array(out)
    v=np.maximum(0,w['a.weight']@np.r_[h,features]+w['a.bias'])
    return w['b.weight']@v+w['b.bias']

def softmax(x):
    a=np.exp(x-np.max(x))
    return a/a.sum()

def forward(folder,x,mask):
    m,w,trees=model(folder)
    f=summary(x[None],mask[None])[0]
    def norm(x,k):
        u,s=m['norm'][k];return ((x-u)/s).astype('f')
    time=norm(x,'raw');time[~mask]=0
    r=neural(time,norm(f,'features'),w,m['layers'])
    boost=boosted(folder,f)
    out=[];start=0
    for j in range(len(m['weights'])):
        n=[5,5,3][j] if j<3 else 1
        score=boost[start:start+n].copy()
        net=r[start:start+n];start+=n
        if n>1:score,net=softmax(score),softmax(net)
        alpha=m['weights'][j]
        out.append(alpha*score+(1-alpha)*net)
    u,s=m['norm']['reg']
    return out[:3],np.concatenate(out[3:])*s+u

def window(batch):
    last=batch[-1]
    end=last['observed_ms']
    slots=[None]*7
    for row in recent(batch):
        ms,valid,*values=row
        offset=end-ms
        if offset>32000:break
        if offset>30000 and slots[0] is not None:break
        if not valid or len(values)!=7:return None,'Sensor or operating gap'
        i=6-round(offset/5000)
        if 0<=i<7 and (slots[i] is None or abs(offset-(6-i)*5000)<abs(end-slots[i][0]-(6-i)*5000)):
            slots[i]=row
    present=[r for r in slots if r]
    if (not slots[0] or not slots[-1] or slots[-1][0]!=end or
        not 28000<=end-present[0][0]<=32000 or len(present)<6 or
        any(b[0]-a[0]>11500 for a,b in zip(present,present[1:]))):
        return None,'Collecting a 30-second window'
    x=np.array([r[2:] if r else [0]*7 for r in slots],dtype='f')
    mask=np.array([bool(r) for r in slots])
    if not np.isfinite(x).all() or (x[mask]<LIMITS[:,0]).any() or (x[mask]>LIMITS[:,1]).any():return None,'Out-of-profile readings'
    if np.all(np.ptp(x[mask],axis=0)==0):return None,'Unchanging readings'
    valid=(x[:,0]>=40)&(x[:,1]>=60)&(x[:,6]>=80)
    if valid.sum()<6 or not valid[-1]:return None,'Waiting for warm hydraulics under load'
    return (x,mask),None

def severity(row,k):
    rank=0
    for sig in {'pump':[F[4],'pump_vol_eff_index'],'filter':[F[5]],'oil':[F[0],F[2],F[3]]}[k]:
        if row.get(sig) is None:continue
        if sig=='pump_vol_eff_index' and (row.get(F[6]) is None or row[F[6]]<80):continue
        if sig==F[5] and (not row.get('pump_on') or (row[sig]<P['bypass'] and
                (row.get(F[0]) is None or row[F[0]]<40))):continue
        a,b,d=T[sig];rank=max(rank,2 if (row[sig]-b)*d>=0 else int((row[sig]-a)*d>=0))
    return rank
def infer(batch,folder,*,hold=None):
    last=batch[-1];ms=last['observed_ms']
    obs,reason=(None,hold) if hold else window(batch)
    res=dict(asset_id=last['asset_id'],profile_hash=HASH,thresholds_hash=TH,ts_epoch_ms=ms,observed_ms=ms,stream=last.get('stream',''),
        synthetic_training=True,field_validated=False,model_version='seven-warmup',trained=False,curve=[],events={},components={})
    res.update(window_s=30,patterns=patterns(batch))
    for k in PARTS:
        res['components'][k]=dict(status=levels[severity(last,k)],rul_h=None,rul=dict(q10=None,q50=None,q90=None),probabilities={},probability=None,cost=costs(k)[2])
    if reason:res['reason']=reason
    else:
        m=model(folder)[0];classes,y=forward(folder,*obs)
        res.update(model_version=m['version'],trained=True)
        for ev,(j,s,h) in EVENTS.items():
            active=float(classes[j][s+1:].sum());by=min(1.,float(classes[j][s:].sum()))
            state='indicated' if active>=.5 else 'elevated' if by>=.5 else 'watch' if by>=.2 else 'low'
            res['events'][ev]=dict(state=state,hours=h,current_score=round(min(active,1.),5),by_horizon_score=round(by,5))
        for j,k in enumerate(PARTS):
            comp=res['components'][k]
            z=float(y[j]);high=P['operating'][k+'_life_h'][1]
            def hours(log):return round(min(high,max(0,math.expm1(log))),2)
            mid=hours(z)
            dlow,dhigh=m['local'][j][bisect.bisect_right(m['bins'],mid)]
            lo=min(mid,hours(z+dlow));hi=max(mid,hours(z+dhigh))
            terminal=j<2 and classes[j][4]>=.5
            if terminal:lo=mid=0
            component_events=[res['events'][ev] for ev,(i,s,h) in EVENTS.items() if i==j]
            rank=max(levels.index(comp['status']),int(any(e['state'] in ['indicated','elevated'] for e in component_events)),2 if terminal or mid<=8 else int(mid<=50))
            # Interpolate the empirical residual CDF in log time. Report as a score.
            dist=m['cdf'][j][bisect.bisect_right(m['bins'],mid)]
            probs={str(h):round(float(np.interp(math.log1p(h)-z,dist,np.linspace(0,1,101))),4) if not terminal else 1. for h in TIMES}
            comp.update(rul_h=mid,rul=dict(q10=lo,q50=mid,q90=hi),status=levels[rank],probabilities=probs,probability=probs['8'],inspect_now=rank==2)
        for i,h in enumerate(TIMES):
            point={'hours':h,'minutes':h*60}
            for j,name in enumerate(F):
                k=3+i*7+j;lo,hi=m['offsets'][k]
                point[name]=np.clip([y[k]+min(0,lo),y[k],y[k]+max(0,hi)],*LIMITS[j]).round(5).tolist()
            res['curve'].append(point)
    for part,signals in res['patterns'].items():
        # A recurring warning can remain actionable during a brief recovery.
        # Do not turn a single excursion into a failure prediction.
        c=res['components'][part]
        if any(e['persistent'] for e in signals) and c['status']=='healthy':
            c['status']='warning'
    res['status']=levels[max(levels.index(v['status']) for v in res['components'].values())]
    return res
