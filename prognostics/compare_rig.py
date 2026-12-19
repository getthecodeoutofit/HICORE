from reference import *
import pandas as pd
import argparse,json
KEYS=['filter_resistance','volumetric_efficiency','vibration_energy','oil_colour_index','viscosity_drift','oil_particles_ge_4um_per_ml']
def compare(df,ref):
    traces=[]
    for label,g in [('rig',df),('simulation',ref)]:
        a=g.dropna(subset=['op_hours']).sort_values('op_hours').drop_duplicates('op_hours')
        if len(a)<3:raise ValueError('Need three or more distinct operating times')
        t=a.op_hours.to_numpy()
        x=(t-t[0])/(t[-1]-t[0])
        for k in KEYS:
            if k not in a:continue
            vals=pd.to_numeric(a[k],errors='coerce').to_numpy()
            ok=np.isfinite(vals)
            if ok.sum()<3:continue
            y=vals[ok]
            z=np.interp(np.linspace(0,1,101),x[ok],y,left=np.nan,right=np.nan)
            traces.append(pd.DataFrame(dict(indicator=k,progress_pct=np.arange(101),**{label:z})))
    def side(key):return pd.concat([v for v in traces if key in v])
    if not any('rig' in v for v in traces):raise ValueError('No calibrated readings')
    out=side('rig').merge(side('simulation'),on=['indicator','progress_pct'])
    out['difference']=out.rig-out.simulation
    return out
if __name__=='__main__':
    cli=argparse.ArgumentParser()
    cli.add_argument('jsonl',type=Path)
    cli.add_argument('--machine',required=True)
    cli.add_argument('--out',type=Path,default=BASE/'comparison.csv')
    args=cli.parse_args()
    messages=[json.loads(l) for l in args.jsonl.read_text().splitlines() if l.strip() and not l.startswith('#')]
    ids={m.get('machine_id') for m in messages}
    if len(ids)!=1:raise ValueError('Use one rig run per file')
    df=pd.DataFrame([f for m in messages for f in m.get('frames',[m]) if f.get('state') in ('idle','travel','dig') and not f.get('q')])
    data=pd.read_csv(BASE/'episodes.csv.gz')
    ref=data[data.machine_id==args.machine]
    if df.empty or ref.empty:raise ValueError('No running rows or unknown reference machine')
    out=compare(df,ref)
    print(out.groupby('indicator').difference.apply(lambda x:np.sqrt(np.nanmean(x*x))).rename('aligned RMSE'))
    out.to_csv(args.out,index=False)
