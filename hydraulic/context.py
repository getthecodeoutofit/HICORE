"""Temporal evidence from observed samples. No interpolation across sensor outages."""
from config.core import F, T, HASH, P, interp

def recent(batch):
    last=batch[-1]
    end=last['observed_ms']
    for b in reversed(batch):
        if (b['asset_id']!=last['asset_id'] or b.get('profile_hash')!=HASH or
            b.get('stream')!=last.get('stream')):break
        for row in reversed(b.get('window7',[])):
            if end-row[0]>95000:return
            if row[0]<=end:yield row

def patterns(batch):
    # The model sees the latest 30 s. A separate rule keeps recent episodes
    # for up to 90 s so a short recovery does not erase a recurring issue.
    observations=[]
    for t,ok,*v in recent(batch):
        if not ok or len(v)!=7 or (observations and observations[-1][0]-t>7500):break
        if batch[-1]['observed_ms']-t>91000:break
        r=dict(zip(F,v))
        if min(v[0]-40,v[1]-60,v[6]-80)<0:break
        r['pump_vol_eff_index']=v[1]/interp(v[6],P['expected_flow'])
        observations.append((t,r))
    result={}
    if not observations:return result
    for key,(warn,critical,direction) in T.items():
        part={F[4]:'pump','pump_vol_eff_index':'pump',F[5]:'filter'}.get(key,'oil')
        traces=[(t,r[key]) for t,r in reversed(observations)]
        groups=[];inside=False
        for t,value in traces:
            if (value-warn)*direction<0:
                inside=False
                continue
            if not inside:groups.append([])
            groups[-1].append((t,value))
            inside=True
        if not groups:continue
        end=traces[-1][0]
        elapsed=end-groups[-1][-1][0]
        if elapsed>15000:continue
        active=elapsed==0
        longest=max(g[-1][0]-g[0][0] for g in groups)
        duration=sum(g[-1][0]-g[0][0] for g in groups)
        kind='sustained' if active and groups[-1][-1][0]-groups[-1][0][0]>=14000 else 'recurring' if len(groups)>=2 else 'above_limit' if active else 'cleared'
        worst=max((v for g in groups for _,v in g),key=lambda v:v*direction)
        entry=dict(field=key,kind=kind,active=active,episodes=len(groups),hits=sum(map(len,groups)),samples=len(traces),
            window_s=round((end-traces[0][0])/1000,1),longest_s=round(longest/1000,1),
            total_s=round(duration/1000,1),last_hit_ms=groups[-1][-1][0],first_hit_ms=groups[0][0][0],
            extreme=round(worst,3),current=round(traces[-1][1],3),limit=warn,critical=critical,
            persistent=kind in ('recurring','sustained'))
        result.setdefault(part,[]).append(entry)
    for entries in result.values():
        entries.sort(key=lambda e:(e['active'],e['persistent'],e['hits']),reverse=True)
    return result
