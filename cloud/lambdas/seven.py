"""Normalize the eight-field IoT packet. Identity comes from the rule's topic."""
import math
from config.core import A,F,HASH,TH,P,S,T,iso,interp,viscosity,levels


def homogeneous_tail(prior, last):
    """Only compare consecutive samples of this same machine, mode and firmware."""
    out = []
    ts = last['ts_epoch_ms']
    for r in reversed(prior):
        if (any(r.get(k) != last.get(k) for k in ('asset_id', 'source', 'fw_version'))
                or r.get('profile_hash') != HASH or r.get('thresholds_hash') != TH
                or not 0 < ts - r['ts_epoch_ms'] <= 15000):
            break
        out.append(r)
        ts = r['ts_epoch_ms']
    return out[::-1]


def stalled(last, prior):
    """A steady channel alone is not proof of a disconnect at constant load."""
    rows = prior[-20:] + [last]
    if len(rows) < 21 or any(not r.get('pump_on') or r.get('can_fault')
                            or r.get('sensor_ok') != 127 for r in rows):
        return set()
    span = {k: max(r[k] for r in rows) - min(r[k] for r in rows) for k in F}
    _, flow, _, _, vib, drop, load = F
    if not any(span.values()):
        return set(F)
    stuck = set()
    # The level, optical code and temperature can legitimately hold. Check
    # dynamic signals only when there is a substantial independent excitation.
    if span[load] >= 60 and span[vib] >= .5 and span[flow] == 0:
        stuck.add(flow)
    if span[flow] >= 50 and span[drop] == 0 and min(r[drop] for r in rows) < P['bypass']:
        stuck.add(drop)
    if span[load] >= 60 and span[flow] >= 50 and span[vib] == 0 and last[vib] == 0:
        stuck.add(vib)
    return stuck


def pc_clock(event):
    # Only the PC test stream can use broker time. Preserve physical sensor rules.
    return ('asset_id' not in event and event['topic_asset'] in
            ('hicore-node-2','hicore-node-3','hicore-node-4','hicore-node-5')
            and abs(event['received'] - event['ts_epoch_ms']) > 5000)


def clock_evidence(prior, device, received):
    # Never promote an isolated late packet or a burst of queued rows to a live forecast.
    skew = received - device
    count = 1
    if prior:
        prev = prior[-1].get('evidence', {}).get('clock', {})
        if prev:
            delta = device - prev['device_ms']
            elapsed = received - prev['received_ms']
            if 500 <= delta <= 15000 and 500 <= elapsed <= 15000 and abs(delta-elapsed) <= 2000:
                count = min(3, prev['consecutive'] + 1)
    return dict(device_ms=device, received_ms=received, offset_ms=skew, consecutive=count)


def compact(event, prior):
    asset=event['topic_asset']
    if set(event)!=set(F+['ts_epoch_ms','topic_asset','received']): raise ValueError('seven fields and ts_epoch_ms required')
    ms=event['ts_epoch_ms']
    if type(ms)!=int or ms<=0 or abs(event['received']-ms)>300000:raise ValueError('stale or invalid timestamp')
    device = ms
    correction = pc_clock(event)
    if correction:
        ms = event['received']
    elif ms > event['received'] + 5000:
        raise ValueError('stale or invalid timestamp')
    prior=homogeneous_tail(prior,dict(asset_id=asset,source='real' if asset=='hicore-node-1' else 'sim',fw_version='compact-7-v1',ts_epoch_ms=ms))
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
    if correction:
        clock = clock_evidence(prior, device, ms)
        row.update(device_ms=device, evidence=dict(clock=clock))
        if clock['consecutive'] < 3:
            issues.append('clock_sync')
    if running and not invalid:
        frozen=stalled(dict(row,pump_on=True,sensor_ok=127),prior)
        if len(prior)>=15 and all(all(r.get(k)==row[k] for k in F) and r.get('sensor_ok')==127 for r in prior[-15:]):
            frozen.update(F)
        issues.extend('flat:'+k for k in F if k in frozen)
    row.update(asset_id=asset,machine_id=asset,device_id=asset,ts_epoch_ms=ms,timestamp=iso(ms),
        source='real' if asset=='hicore-node-1' else 'sim',fw_version='compact-7-v1',
        units_profile=S['profile'],scaling_profile=S['profile'],profile_hash=HASH,thresholds_hash=TH,
        pump_on=running,can_fault=False,sensor_ok=127-sum(1<<F.index(k) for k in invalid),issues=issues,seq=(device//1000)%256,
        viscosity_cst=visc,filter_dp_norm=f*46*P['flow_ref']/(visc*q) if q>0 else 0,
        pump_vol_eff_index=q/expected if expected>0 else 0,dp_ratio=f/p if p>0 else 0)
    risk=0
    for k,(w,b,sign) in T.items():
        if k=='filter_dp_bar' and (not running or (t<40 and f<P['bypass'])):continue
        if k=='pump_vol_eff_index' and p<80:continue
        risk=max(risk,2 if sign*(row[k]-b)>=0 else int(sign*(row[k]-w)>=0))
    row.update(status=levels[risk],fault_flag=bool(risk or invalid or any(i!='clock_sync' for i in issues)))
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
