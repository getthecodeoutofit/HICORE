from ml.features import *
from ml.candidates import make,neural,predict
import argparse,joblib,optuna,sys
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import mean_pinball_loss
from sklearn.isotonic import IsotonicRegression
base=Path('ml/datasets')
tasks=[f'{k}_{s}' for k in C for s in ['state']+['within_'+str(h) for h in H]+['q10','q50','q90']]+[f'{s}_at_{h}' for s in K for h in H]
nets=['gru','lstm','tcn']
def read(split,smoke=False,real=None):
 m=pd.read_csv(base/(split+'.csv'))
 if (base/'extended.csv').exists():
  v=pd.read_csv(base/'extended.csv')
  m=pd.concat([m,v[v.split==split]])
 m=m[m.family=='life']
 groups=[]
 for run,files in m.groupby('run_id'):
  if smoke and ('combined_faults' not in run or '2500' in run):continue
  paths=[base/x for x in sorted(files.file)]
  ps=[p for p in paths if p.suffix=='.parquet']
  df=pd.concat([pd.read_parquet(p) if ps else pd.read_csv(p) for p in ps or paths],ignore_index=True)
  if not df.profile_hash.eq(HASH).all() or not df.thresholds_hash.eq(TH).all():raise ValueError(run)
  groups.append(df.iloc[:80].copy() if smoke else df)
  if smoke:break
 if split=='train' and real:
  df=pd.read_parquet(real)
  assert df.profile_hash.eq(HASH).all() and df.source.eq('real').all()
  groups.extend(g.sort_values('ts_epoch_ms') for _,g in df.groupby('run_id'))
 return groups
def targets(g):
 y={}
 for c in C:
  y[c+'_state']=g[c+'_status'].map(dict(zip(levels,range(3))))
  for h in H:y[f'{c}_within_{h}']=g[f'{c}_within_{h}']
  r=g[c+'_rul_h']
  for q in [10,50,90]:y[c+'_q'+str(q)]=r.where(r>=0)
 for k in K:
  for h in H:y[f'{k}_at_{h}']=g[k].shift(-12*h)
 return pd.DataFrame(y)
def pack(groups,scaler,fit=False):
 f=[features(g) for g in groups]
 if fit:scaler.fit(pd.concat(f,ignore_index=True).values)
 x=np.vstack([scaler.transform(v.values) for v in f]).astype('float32')
 y=pd.concat([targets(g) for g in groups],ignore_index=True)
 idx=np.concatenate([np.arange(len(g)) for g in groups])
 run=np.concatenate([np.full(len(g),i) for i,g in enumerate(groups)])
 return x,y,idx,run
def window(x,idx,sel):
 positions=np.flatnonzero(sel)
 return x[positions[:,None]-np.minimum(idx[positions,None],np.arange(11,-1,-1))]
def main():
 a=argparse.ArgumentParser()
 a.add_argument('--smoke',action='store_true');a.add_argument('--resume',action='store_true')
 a.add_argument('--real');a.add_argument('--trials',type=int,default=8)
 a.add_argument('--candidates',default='linear,extra,forest,lgb,xgb,cat,ensemble,gru,lstm,tcn')
 args=a.parse_args()
 tiny=args.smoke;out=Path('build/smoke' if tiny else 'ml/work')
 out.mkdir(exist_ok=True,parents=True)
 tr=read('train',tiny,args.real);va=read('val',tiny)
 scaler=StandardScaler()
 x,y,i,r=pack(tr,scaler,True);v,z,j,_=pack(va,scaler)
 names=list(features(tr[0]))
 data_id=digest([HASH,TH,[str(g.run_id.iloc[0])+':'+str(len(g)) for g in tr+va],args.real,args.candidates])
 info=dict(profile_hash=HASH,thresholds_hash=TH,features=names,mean=scaler.mean_.tolist(),scale=scaler.scale_.tolist(),version=data_id[:16],horizons=H,models={},smoke=tiny)
 joblib.dump(scaler,out/'scaler.joblib')
 optuna.logging.set_verbosity(optuna.logging.WARNING)
 for k in (['pump_state','pump_within_8','oil_temp_c_at_8'] if tiny else tasks):
  file=out/(k+'.joblib')
  if args.resume and file.exists():
   prev=joblib.load(file)
   if prev[2]==data_id:info['models'][k]=prev[1];continue
  if tiny and '_at_' in k:
   y[k]=x[:,0];z[k]=v[:,0]
  train=y[k].notna().to_numpy();valid=z[k].notna().to_numpy()
  if not train.any() or not valid.any():raise ValueError('Insufficient follow-up for '+k+'; run python -m ml.extended')
  target=y[k].values[train];truth=z[k].values[valid]
  quant=int(k.split('_q')[1])/100 if '_q' in k else None
  choices=['extra'] if tiny else (['lgb','aft'] if quant else args.candidates.split(','))
  if not tiny:
   def objective(trial):
    depth=trial.suggest_int('depth',3,9);trees=trial.suggest_int('trees',30,160,step=10)
    errors=[]
    for step,fraction in enumerate([.55,.72,.85]):
     ids=np.flatnonzero(train);cuts=np.bincount(r[ids],minlength=len(tr))*fraction
     horizon=12*int(k.split('_at_')[1]) if '_at_' in k else 0
     earlier=train&(i+horizon<cuts[r])&(r%3!=step)
     future=train&(i>=cuts[r])&(i<cuts[r]+1200)&(r%3==step)
     if not earlier.any() or not future.any():continue
     model=make('lgb',trees,depth,q=quant)
     from lightgbm import early_stopping
     model.fit(x[earlier],y[k].values[earlier],eval_set=[(x[future],y[k].values[future])],callbacks=[early_stopping(10,verbose=False)])
     errors.append(mean_pinball_loss(y[k].values[future],model.predict(x[future]),alpha=quant or .5))
     trial.report(float(np.mean(errors)),step)
     if trial.should_prune():raise optuna.TrialPruned()
    return np.mean(errors) if errors else 1e9
   study=optuna.create_study(study_name=data_id+k,storage='sqlite:///ml/work/search.sqlite',load_if_exists=True,sampler=optuna.samplers.TPESampler(seed=42))
   study.optimize(objective,n_trials=max(0,args.trials-len(study.trials)))
   depth,n=study.best_params['depth'],study.best_params['trees']
  else:depth,n=2,2
  best=float('inf')
  for name in choices:
   if name in nets:
    xx=window(x,i,train);vv=window(v,j,valid)
    model=neural(name,xx,target,(vv,truth),1 if tiny else 30)
   else:
    vv=v[valid]
    model=make(name,n,depth,q=quant)
    model.fit(x[train],np.log1p(target) if name=='aft' else target)
   pred=predict(model,vv).reshape(-1)
   cfg={'kind':name}
   if name=='aft':
    cfg['log']=True
    cfg['shift']=float(np.quantile(np.log1p(target)-model.predict(x[train]),quant))
    model.intercept_+=cfg['shift']
    pred=np.expm1(pred+cfg['shift'])
   loss=mean_pinball_loss(truth,pred,alpha=quant or .5) if '_within_' not in k else float(np.mean((truth-pred)**2))
   if loss<best:
    best=loss;chosen=model;values=pred;meta=cfg;example=vv[:16].copy()
  if '_within_' in k:
   cal=IsotonicRegression(out_of_bounds='clip').fit(values,truth)
   meta['cal']=[cal.X_thresholds_.tolist(),cal.y_thresholds_.tolist()]
  if '_at_' in k:meta['width']=float(np.quantile(abs(values-truth),.8,method='higher'))
  info['models'][k]=meta
  joblib.dump((chosen,meta,data_id,example),file)
  print('Saved',k,flush=True)
 (out/'plan.json').write_text(json.dumps(info,indent=2))
if __name__=='__main__':main()
