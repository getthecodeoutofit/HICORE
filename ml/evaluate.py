from ml.train import *
from sklearn.metrics import confusion_matrix,average_precision_score,f1_score,recall_score
from sklearn.calibration import calibration_curve
import matplotlib.pyplot as plt
def evaluate(groups,plan,src,charts=None):
 x,y,idx,_=pack(groups,joblib.load(src/'scaler.joblib'))
 pred={};metrics={};accept={}
 for k,cfg in plan['models'].items():
  model=joblib.load(src/(k+'.joblib'))[0]
  use=cfg['kind'] in nets
  p=predict(model,window(x,idx,np.ones(len(x),bool)) if use else x).ravel()
  if cfg.get('log'):p=np.expm1(p)
  if 'cal' in cfg:p=np.interp(p,*cfg['cal'])
  pred[k]=p
  valid=y[k].notna().values
  t=y[k].values[valid];p=p[valid]
  if '_at_' in k:
   if len(t):
    coverage=np.mean(abs(t-p)<=cfg['width'])
    metrics[k]=dict(smape=200*np.mean(abs(t-p)/(abs(t)+abs(p)+1e-6)),coverage=coverage)
    accept[k]=bool(.75<=coverage<=.85)
   else:accept[k]=False
  if '_within_' in k:
   metrics[k]=dict(pr_auc=float(average_precision_score(t,p)) if len(set(t))>1 else None,brier=np.mean((t-p)**2))
   if charts is not None and k.endswith('_8'):
    freq,score=calibration_curve(t,p,n_bins=10)
    charts[0].plot(score,freq,label=k)
 for c in C:
  key=c+'_state'
  t=y[key].values;p=np.clip(pred[key].round(),0,2).astype(int)
  f1=f1_score(t,p,labels=[0,1,2],average='macro',zero_division=0)
  rec=recall_score(t==2,p==2,zero_division=0)
  fa=12000*np.sum((p==2)&(t!=2))/len(p)
  q=np.sort(np.stack([pred[c+'_q'+str(a)] for a in (10,50,90)]),axis=0).clip(min=0)
  r=y[c+'_q50'].values;ok=np.isfinite(r)
  life=np.concatenate([g[c+'_life_h'].values for g in groups])
  delta=q[1,ok]-r[ok]
  coverage=np.mean((q[0,ok]<=r[ok])&(q[2,ok]>=r[ok])) if ok.any() else 0.
  leads=[];start=0
  for g in groups:
   a=r[start:start+len(g)];risk=pred[c+'_within_8'][start:start+len(g)]
   for end in np.flatnonzero((a[1:]==0)&(a[:-1]>0))+1:
    hit=np.flatnonzero(risk[max(0,end-96):end]>=.5)
    if len(hit):leads.append((min(end,96)-int(hit[0]))/12)
   start+=len(g)
  score=dict(macro_f1=f1,critical_recall=rec,false_alarms_per_1000h=fa,confusion=confusion_matrix(t,p,labels=[0,1,2]).tolist(),coverage=coverage,lead_hours=float(np.mean(leads)) if leads else None)
  if ok.any():
   rel=np.mean(abs(delta)/life[ok])
   score.update(mae=np.mean(abs(delta)),rmse=np.sqrt(np.mean(delta**2)),relative_error=np.mean(abs(delta)/np.maximum(1,r[ok])),life_fraction=rel,s_score=np.sum(np.expm1(np.clip(np.where(delta>0,delta/10,-delta/13),0,60))))
   if charts is not None:charts[1].hist(delta,bins=40,alpha=.4,label=c)
  metrics[c]=score
  accept[c]=dict(recall=bool(rec>=.95),macro_f1=bool(f1>=.90),false_alarms=bool(fa<1),rul=bool(ok.any() and rel<=.08),coverage=bool(.75<=coverage<=.85))
 return {'metrics':metrics,'pass':accept}
def main():
 src=Path('ml/work');plan=json.loads((src/'plan.json').read_text())
 assert not plan['smoke'] and plan['profile_hash']==HASH and plan['thresholds_hash']==TH
 fig,ax=plt.subplots(1,2,figsize=(10,4))
 report={s:evaluate(read(s),plan,src,ax if s=='test' else None) for s in ['test','unseen_node','unseen_climate_load']}
 ax[0].plot([0,1],[0,1],'k--');ax[0].set(xlabel='8 h probability',ylabel='Observed fraction')
 ax[1].set(xlabel='RUL error (h)',ylabel='Count')
 for a in ax:a.legend()
 fig.tight_layout();fig.savefig(src/'diagnostics.png')
 for case in ['noise','dropout','drift','load','cold','reset']:
  groups=read('test')
  for g in groups:
   if case=='noise':g['oil_temp_c']+=np.random.default_rng(42).normal(0,.5,len(g))
   if case=='dropout':g.loc[g.index%20==0,'flow_lpm']=np.nan
   if case=='drift':g['oil_cleanliness_iso4um']+=np.linspace(0,1,len(g))
   if case=='load':g['pump_dp_bar']*=1.1
   if case=='cold':g['oil_temp_c']=30
   if case=='reset':g.loc[g.index[len(g)//2]:,'filter_dp_norm']=P['clean_dp']
  report[case]=evaluate(groups,plan,src)
 (src/'metrics.json').write_text(json.dumps(report,indent=2,allow_nan=False))
 lines=['# Held-out checks','']
 for k,val in report['test']['pass'].items():
  for test,ok in (val if isinstance(val,dict) else {'coverage':val}).items():
   cause='Insufficient events or load shift. Inspect confusion by run and rebalance training episodes.' if test in ['recall','macro_f1','false_alarms'] else 'Check censoring and horizon support. Recalibrate on independent validation runs.'
   lines.append('- '+k+' '+test+(' PASS' if ok else ' FAIL. '+cause))
 lines+=['','Results by split and perturbation','', '~~~json',json.dumps(report,indent=2),'~~~']
 (src/'metrics.md').write_text('\n'.join(lines))
if __name__=='__main__':main()
