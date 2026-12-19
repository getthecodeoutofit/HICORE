from experiment import *
from generate import simulate
import assess,prognosis,torch
from evaluate import reliability,alarm
from torch import nn
rng=np.random.default_rng(7)
frame=simulate('healthy','survivor','test',rng,clean=True)
for field,(low,high) in legacy.VALID.items():
    if field in ('pump_case_drain_flow_lpm','oil_water_saturation_pct'):
        assert frame[field].isna().all()
    else:assert frame[field].between(low,high).all(),field
for stop in range(30,len(frame)+1):
    assert not legacy.sensor_faults(frame.iloc[:stop],rig=True)
print('All 301 healthy synthetic frames in VALID, 272 clean rolling checks')
p=scenario()
rows=[]
for z in [0,.25,.5,.75,1]:
    raw=[]
    for t in (32,35,38):
        for duty in (60,80,100):
            ratio=(1000+850*(duty-45)/55)/1850
            rise=(duty-40)*3
            eta=p['CALIBRATE_efficiency']-.06*z
            mu=legacy.viscosity_cst(30+(t-25)*32/11.5)*(1+.2*z)
            q=eta*110*ratio
            vib=1.4*ratio**1.5*(.6+.4*rise/205)*(1+1.1*z)
            raw.append([t,4.2*duty/100*eta/p['CALIBRATE_efficiency'],duty,41,vib,75-.7*(.8+22.6*z),.4,5+65*np.exp(-.18*z),5+67*np.exp(-1.18*z),(.4+.8*z)*mu*q/3000*1022/3.5,rise/205*1023])
    v=convert(raw,np.zeros(len(raw),int),p)
    scores=v[:,[12,13,14,9,11,4]]
    assert np.isfinite(scores).all()
    assert np.ptp(scores,axis=0).max()<1e-9
    rows.append(scores.mean(0))
    print(z,*(round(float(x),8) for x in rows[-1]))
assert np.all(np.diff(rows,axis=0)*[1,-1,1,1,1,1]>0)
data=pd.read_csv(BASE/'episodes.csv.gz')
for split in ('fit','validation','calibration','test'):
    d=load(data,split,5)
    assert not np.any((d['mode']==0)[:,None]&(labels(d)>0))
    assert np.all((labels(d)>0).sum(1)<=1)
    print(split,'usable machines',len(np.unique(d['machine'])))
torch.manual_seed(1)
net=nn.GRU(7,24,batch_first=True)
head=nn.Linear(24,len(HOURS)*4)
weights={k:v.detach().tolist() for k,v in {**net.state_dict(),**head.state_dict()}.items()}
model=dict(version='untrained-forward-test',weights=weights,alpha=.5,cal=[[0,1],[0,1]])
with torch.no_grad():
    batch=d['x'][:8]
    z=head(net(torch.tensor(batch,dtype=torch.float32))[0][:,-1]).numpy().reshape(8,-1,4)
    np.testing.assert_allclose(gru(batch,weights),z,atol=2e-5)
for k,r in output(d,model).items():
    assert np.all(np.diff(r,axis=1)>=-1e-8) and np.all(r.sum(2)<=1+1e-8)
    assert np.isfinite(alarm(d,r,.5)).all()
assert reliability(np.array([0.,1.]),np.array([0.,1.]))[0]==0
x=frame[list(INPUTS)].to_numpy()
assert predict(x[:50],model) is None and predict(x,None) is None
result=predict(x[:60],model,8,'2026-12-19')
assert set(result['conditional_rul_h'])==set(MODES)
frames=[dict(zip(INPUTS,v),state='dig',op_hours=i,ts=assess.iso(i)) for i,v in enumerate(x[:60])]
state={}
out=assess.rig_status(state,frames,model,59)
assert out['health'] is not None
assert set(out)<=set('condition health part_scores component_risk problem service_hours inspect_now note machine_id assessed_at last_reading_at engine_hours model_version'.split())
assert all(0<=v<=1 for v in out['part_scores'].values())
assert all(len(v)==4 for v in out['component_risk'].values())
assert assess.rig_status(state,[],model,59.1)['health']==out['health']
assert assess.rig_status(state,[],model,60)['health'] is None
assert assess.rig_status(state,[dict(frames[-1],oil_colour_index=None)],model,59)['health'] is None
json.dumps(out,allow_nan=False)
print('Forward pass, competing risks, censoring, stale data and dashboard contract passed. No training.')
