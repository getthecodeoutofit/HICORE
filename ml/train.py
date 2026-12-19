from simulator.physics import *
from ml.generate_datasets import base
import pandas as pd,numpy as np,joblib,sklearn,onnxruntime as ort
from sklearn.preprocessing import StandardScaler
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.neural_network import MLPRegressor
from sklearn.metrics import *
from lightgbm import LGBMRegressor
from xgboost import XGBRegressor
from skl2onnx import to_onnx
import onnxmltools
from onnxmltools.convert.common.data_types import FloatTensorType
import matplotlib.pyplot as plt
out=Path('ml/models')
out.mkdir(exist_ok=True)
features=F+[k+'_'+j for k in F for j in ('mean','std','rate','ewma')]+['dp_ratio','viscosity']
def build():
 df=pd.concat([pd.read_csv(p) for p in sorted(base.glob('*.csv')) if p.stem!='raw_1s'],ignore_index=True)
 for key in F:
  for n in [15,60]:df[key+str(n)]=df[key].where((df.sensor_ok==127)&df.pump_on).groupby(df.run_id).shift(-6*n)
 df=df[(df.sensor_ok==127)&df.pump_on&(df.quality=='none')].iloc[::8]
 sets=[df[df.run_id.isin((base/(name+'.txt')).read_text().splitlines())] for name in ('train','val','test')]
 scaler=StandardScaler().fit(sets[0][features].values)
 joblib.dump(scaler,out/'scaler.joblib')
 meta=dict(model_version='syn-'+digest(S)[:8]+'-'+str(int(__import__('time').time())),synthetic=True,features=features,thresholds_hash=digest(T),config_hash=digest(S),horizons_min=[15,60],sklearn=sklearn.__version__,mean=scaler.mean_.tolist(),scale=scaler.scale_.tolist(),models={})
 opts=ort.SessionOptions();opts.intra_op_num_threads=1
 def fit(name,target,kind='reg'):
  parts=[]
  for g in sets:
   y=target(g);ok=y.notna()
   parts.append((scaler.transform(g.loc[ok,features].values).astype('float32'),y[ok].values))
  (x,y),(v,z),(test,truth)=parts
  scores={};pool=[]
  def metric(a,b):
   if kind=='status':
    pred=np.clip(np.rint(b),0,2)
    return dict(f1=f1_score(a,pred,average='macro'),critical_recall=recall_score(a==2,pred==2,zero_division=0))
   if kind=='risk':
    prob=np.clip(b,0,1)
    return dict(pr_auc=average_precision_score(a,prob),brier=brier_score_loss(a,prob),calibration_gap=float(abs(a.mean()-prob.mean())))
   return dict(mae=mean_absolute_error(a,b),rmse=root_mean_squared_error(a,b))
  for model in [Ridge(),RandomForestRegressor(n_estimators=12,max_depth=9,min_samples_leaf=4,random_state=1),LGBMRegressor(n_estimators=45,n_jobs=1,verbosity=-1),XGBRegressor(n_estimators=45,max_depth=5,n_jobs=1),MLPRegressor(hidden_layer_sizes=(24,),max_iter=80,early_stopping=True,random_state=1)]:
   model.fit(x,y);b=model.predict(v);m=metric(z,b);key=type(model).__name__;scores[key]=m
   loss=1-m['f1'] if kind=='status' else m['brier'] if kind=='risk' else m['mae']
   pool.append((loss,key,model))
  for _,key,model in sorted(pool):
   try:
    typ=[('X',FloatTensorType([None,x.shape[1]]))]
    graph=onnxmltools.convert_lightgbm(model,initial_types=typ,target_opset=15) if key.startswith('LGB') else onnxmltools.convert_xgboost(model,initial_types=typ,target_opset=15) if key.startswith('XGB') else to_onnx(model,x[:1],target_opset=15)
    blob=graph.SerializeToString();session=ort.InferenceSession(blob,opts)
    pred=session.run(None,{session.get_inputs()[0].name:test})[0].ravel()
    assert np.allclose(pred,model.predict(test),atol=.002)
    break
   except Exception as exc:print('converter excluded',key,str(exc)[:120])
  else:raise RuntimeError(name)
  (out/(name+'.onnx')).write_bytes(blob);joblib.dump(model,out/(name+'.joblib'))
  meta['models'][name]=dict(selected=key,validation=scores,test=metric(truth,pred),radius=float(np.quantile(abs(z-model.predict(v)),.9,method='higher')))
  print(name,key,meta['models'][name]['test'],flush=True)
 for mode in modes:
  fit(mode+'Status',lambda g:g[mode+'_status'].map(dict(zip(levels,range(3)))),'status')
  fit(mode+'Risk',lambda g:g[mode+'_failure_within_horizon'],'risk')
  fit(mode+'Rul',lambda g:g[mode+'_rul_h'].replace(-1,np.nan))
 for k in F:
  for n in (15,60):fit(k+str(n),lambda g:g[k+str(n)])
 (out/'metadata.json').write_text(json.dumps(meta,indent=2,default=float))
 (out/'features.json').write_text(json.dumps(features))
 pd.DataFrame({k:v['test'] for k,v in meta['models'].items()}).T.to_csv(out/'metrics.csv')
 fig,axes=plt.subplots(1,3,figsize=(11,4))
 for ax,s,m in zip(axes,['Status','Risk','Rul'],['f1','pr_auc','mae']):
  ax.bar(modes,[meta['models'][k+s]['test'][m] for k in modes],color='#14876a');ax.set_title(m+' · '+s)
 fig.tight_layout();fig.savefig(out/'metrics.png')
if __name__=='__main__':build()
