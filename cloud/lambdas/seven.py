"""Normalize the eight-field IoT packet. Identity comes from the rule's topic."""
import math
from config.core import A,F,HASH,TH,P,S,T,iso,interp,viscosity,levels
def compact(event, prior):
    asset=event['topic_asset']
    if set(event)!=set(F+['ts_epoch_ms','topic_asset','received']): raise ValueError('seven fields and ts_epoch_ms required')
    ms=event['ts_epoch_ms']
    if type(ms)!=int or ms<=0 or not -5000<=event['received']-ms<=300000:raise ValueError('stale or invalid timestamp')
    invalid=[]
    event=dict(event)
    for k in F:
        v=event[k]
        if v is None and prior and 0<ms-prior[-1]['ts_epoch_ms']<=120000:
            invalid.append(k)
            event[k]=v=prior[-1][k]
        if type(v) not in (float,int) or not math.isfinite(v) or not A[k][0][1]<=v<=A[k][-1][1]:raise ValueError('invalid '+k)
    row={k:float(event[k]) for k in F}
    t,q,c,l,v,f,p=[row[k] for k in F]
    visc=viscosity(t);expected=interp(p,P['expected_flow'])
    running=q>0 and p>0
    issues=['invalid:'+k for k in invalid]
    if len(prior)>=15 and running and all(all(r.get(k)==row[k] for k in F) for r in prior[-15:]):issues.append('flat:flow_lpm')
    row.update(asset_id=asset,machine_id=asset,device_id=asset,ts_epoch_ms=ms,timestamp=iso(ms),
        source='real' if asset=='hicore-node-1' else 'sim',fw_version='compact-7-v1',
        units_profile=S['profile'],scaling_profile=S['profile'],profile_hash=HASH,thresholds_hash=TH,
        pump_on=running,can_fault=False,sensor_ok=127-sum(1<<F.index(k) for k in invalid),issues=issues,seq=(ms//1000)%256,
        viscosity_cst=visc,filter_dp_norm=f*46*P['flow_ref']/(visc*q) if q>0 else 0,
        pump_vol_eff_index=q/expected if expected>0 else 0,dp_ratio=f/p if p>0 else 0)
    risk=0
    for k,(w,b,sign) in T.items():
        if k=='filter_dp_bar' and (not running or (t<40 and f<P['bypass'])):continue
        if k=='pump_vol_eff_index' and p<80:continue
        risk=max(risk,2 if sign*(row[k]-b)>=0 else int(sign*(row[k]-w)>=0))
    row.update(status=levels[risk],fault_flag=bool(risk or issues))
    return row

def pack7(rows,out):
    # Retain at most the final 95 seconds in each five-minute bucket. The
    # predictor joins the newest adjacent buckets, never different sources.
    tail=rows[-1];stream=tail['source']+'/'+tail['fw_version']
    points=[]
    for r in reversed(rows[-104:]):
        if r['source']+'/'+r['fw_version']!=stream or tail['ts_epoch_ms']-r['ts_epoch_ms']>95000:break
        valid=bool(r.get('pump_on') and r.get('sensor_ok')==127 and r.get('thresholds_hash')==TH and not r.get('can_fault') and not r.get('issues'))
        points.append([r['ts_epoch_ms'],valid,*[r[key] for key in F]])
    out.update(stream=stream,window7=points[::-1],measured_status=tail.get('status','healthy'))
