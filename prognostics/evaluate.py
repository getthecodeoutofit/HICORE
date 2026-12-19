from experiment import *
import argparse
def reliability(p,y):
    bins=np.minimum(9,np.floor(10*p).astype(int))
    curve=np.array([[p[bins==i].mean(),y[bins==i].mean(),(bins==i).sum()] for i in np.unique(bins)])
    return np.average(abs(curve[:,0]-curve[:,1]),weights=curve[:,2]),curve

def alarm(d,cif,threshold):
    predicted=cif[:,IDX[2]].sum(1)>=threshold
    eligible,_=observed(d,50)
    true=(d['mode']>0)&(d['time']<=50)
    lead=[];false=0
    for mid in np.unique(d['machine']):
        ix=d['machine']==mid
        firing=predicted[ix]
        starts=firing&~np.r_[False,firing[:-1]]
        false+=np.sum(starts&~true[ix]&eligible[ix])
        if d['mode'][ix][0]:
            t=d['time'][ix][starts&true[ix]]
            lead.append(max(t,default=0))
    return float(np.mean(lead)),1000*false/np.sum(eligible)

def select(d,cif,cap):
    cand=[(alarm(d,cif,t),t) for t in np.r_[np.linspace(.01,1,100),1.00001]]
    return max([x for x in cand if x[0][1]<=cap],key=lambda x:(x[0][0],-x[0][1],x[1]))[1]

def main():
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    cli=argparse.ArgumentParser()
    cli.add_argument('--model',type=Path,default=BASE/'prognosis.json')
    cli.add_argument('--max-fa',type=float,required=True)
    a=cli.parse_args()
    if not a.model.exists():raise SystemExit('No fitted model. Train locally before evaluation.')
    if a.max_fa<0:raise ValueError('Negative alarm budget')
    model=json.loads(a.model.read_text())
    data=pd.read_csv(BASE/'episodes.csv.gz')
    val,test=[load(data,s) for s in ('validation','test')]
    val_cif=output(val,model)
    results=[];curves=[]
    fig,axes=plt.subplots(3,4,figsize=(13,10),sharex=True,sharey=True)
    for name,cif in output(test,model).items():
        threshold=select(val,val_cif[name],a.max_fa)
        lead,fa=alarm(test,cif,threshold)
        time=test['time']
        event=test['mode']>0
        q=np.array([quantiles(r) for r in cif.sum(2)],float)
        bins=event&np.isfinite(q[:,1])
        err=q[bins,1]-time[bins]
        briers=[];eces=[]
        for j,h in enumerate(WINDOWS):
            mask,y=observed(test,h)
            for k,mode in enumerate(MODES):
                p=cif[mask,IDX[j],k];truth=y[mask,k]
                ece,xy=reliability(p,truth)
                briers.append(np.mean((p-truth)**2));eces.append(ece)
                curves.append(dict(model=name,mode=mode,horizon=h,brier=briers[-1],ece=ece,observations=len(p)))
                ax=axes[k,j];ax.plot(xy[:,0],xy[:,1],'.-',label=name);ax.set_title(f'{mode} within {h} h')
                if name=='fused':ax.plot([0,1],[0,1],'k--',alpha=.5)
        valid=event&np.isfinite(q).all(1)
        results.append(dict(model=name,threshold=threshold,lead_hours=lead,false_per_1000h=fa,rul_mae=np.mean(abs(err)) if len(err) else None,late_weighted_mae=np.mean(abs(err)*np.where(err>0,2,1)) if len(err) else None,rul_n=int(bins.sum()),observed_events_n=int(event.sum()),interval_coverage=np.mean((time[valid]>=q[valid,0])&(time[valid]<=q[valid,2])) if valid.any() else None,interval_n=int(valid.sum()),brier=np.mean(briers),ece=np.mean(eces)))
    axes[0,0].legend(fontsize=7);fig.supxlabel('Predicted probability');fig.supylabel('Observed frequency')
    fig.tight_layout();fig.savefig(BASE/'reliability.png',dpi=160)
    pd.DataFrame(curves).to_csv(BASE/'horizons.csv',index=False)
    report=pd.DataFrame(results);report.to_csv(BASE/'ablation.csv',index=False)
    print(report.to_string(index=False))
    base,fused=results[0],results[-1]
    print('Lead-time win at or below baseline false alarm rate:',fused['lead_hours']>base['lead_hours'] and fused['false_per_1000h']<=min(base['false_per_1000h'],a.max_fa))
if __name__=='__main__':main()

