"""Seeded synthetic stress tests. Run from repo root with PYTHONPATH=.:tests."""
import json, math, random, sys, statistics, multiprocessing
from test_adaptive import frame, batch, FOLDER
from config.core import P,F,interp,viscosity
from cloud.lambdas.seven import compact
from hydraulic.adaptive import live_forecast
from hydraulic.runtime import severity

CASES = ['load','warm','transient','noise','pump','pump_slow','pump_heat','filter','oil','pump+filter']
def trial(case):
    mode,seed=case
    rng=random.Random(seed)
    truth=set() if mode in CASES[:4] else set(mode.split('_')[0].split('+'))
    rows=base.copy()
    state=initial
    first={}; measured={}; confirmed={}; scores=[]
    speed=rng.uniform(23,37)
    power=rng.uniform(.78,1.5)
    dp=rng.uniform(2.3,3.6)
    load=rng.uniform(145,210)
    phase=rng.uniform(0,6)
    for i in range(1,45):
        p=load+10*math.sin(i/7+phase)+rng.uniform(-2,2)
        if mode=='load':p=180+72*math.sin(i/8+phase)
        u=p/350
        z=min(1,i/speed)**power
        t=65+10*u+rng.gauss(0,.27)
        q=interp(p,P['expected_flow'])*(1-.0616*u)+rng.gauss(0,1.2)
        v=1.455+.5*u+rng.gauss(0,.055)
        dirt=16+rng.gauss(0,.10)
        level=76+rng.gauss(0,.25)
        drop=.78*viscosity(t)/46*q/300+rng.gauss(0,.009)
        if mode=='warm':t+=8*z
        if mode=='noise':
            v+=rng.gauss(0,.15);q+=rng.gauss(0,3);drop+=rng.uniform(-.045,.045)
        if mode=='transient' and 12<=i<=14:q-=14;v+=1.2
        if 'pump' in truth:
            q-=(17 if mode=='pump_slow' else 39)*z
            v+=(.07 if mode=='pump_heat' else 1.4 if mode=='pump_slow' else 3.6)*z**1.4
            t+=(1 if mode=='pump_slow' else 8)*z
        if 'filter' in truth:
            drop+=dp*z*z;q-=8*z;t+=3*z
        if 'oil' in truth:
            dirt+=5*z;t+=8*z;level-=4*z
        ts=rows[-1]['ts_epoch_ms']+5000
        r=compact(dict(zip(F,[t,q,dirt,level,v,drop,p]),topic_asset='hicore-node-1',received=ts,ts_epoch_ms=ts),rows[-31:])
        rows.append(r)
        state,out=live_forecast(batch(rows[-22:]),FOLDER,state)
        for k,c in out['components'].items():
            if severity(r,k):measured.setdefault(k,i*5)
            if c['status']!='healthy':first.setdefault(k,i*5)
            if c.get('evidence',{}).get('confirmed'):confirmed.setdefault(k,i*5)
        scores.append(out.get('health_score'))
    return dict(mode=mode,seed=seed,truth=sorted(truth),alert=first,confirmed=confirmed,threshold=measured,score=scores[-1])

def summary(results):
    for m in CASES+['all']:
        rr=[r for r in results if m=='all' or r['mode']==m]
        labels=[(set(r['truth']),set(r['alert'])) for r in rr]
        tp=sum(len(t&a) for t,a in labels)
        fp=sum(len(a-t) for t,a in labels)
        fn=sum(len(t-a) for t,a in labels)
        lead=[r['threshold']['pump']-r['alert'].get('pump',999) for r in rr if 'pump' in r['truth'] and 'pump' in r['threshold']]
        print(m,len(rr),'exact',sum(t==a for t,a in labels),'tp/fp/fn',tp,fp,fn,'healthy alarms',sum(not t and bool(a) for t,a in labels),'early',sum(v>0 for v in lead),len(lead),'lead',statistics.median(lead) if lead else '-', 'confirmed pump',sum('pump' in r['confirmed'] for r in rr if 'pump' in r['truth']))
if __name__=='__main__':
    base=[frame(i) for i in range(60)]
    initial=None
    for i in range(60):initial,pred=live_forecast(batch(base[:i+1]),FOLDER,initial)
    assert pred['trained']
    seeds=range(110,112) if sys.argv[1]=='dev' else range(19501,19507)
    with multiprocessing.get_context('fork').Pool(6) as pool:
        results=pool.map(trial,[(m,i) for m in CASES for i in seeds])
    json.dump(results,open(sys.argv[2],'w'))
    summary(results)
