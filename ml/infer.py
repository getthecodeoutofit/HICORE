from config.core import *
from functools import lru_cache
from ml.trend import approaching
import numpy as np
root=Path(__file__).parent/'models'
if (root/'active').exists() or (Path(__file__).parent/'train.py').exists():root=root/'active'
@lru_cache
def load():
 import onnxruntime as ort
 meta=json.loads((root/'metadata.json').read_text())
 if meta['profile_hash']!=HASH or meta['thresholds_hash']!=TH:raise ValueError('model profile mismatch')
 opts=ort.SessionOptions();opts.intra_op_num_threads=opts.inter_op_num_threads=1
 return meta,{k:ort.InferenceSession(str(root/(k+'.onnx')),opts,providers=['CPUExecutionProvider']) for k in meta['models']}
def scores(batch):
 from ml.features import features,sequences,pd
 meta,models=load()
 x=features(pd.DataFrame(batch))
 if list(x)!=meta['features']:raise ValueError('features mismatch')
 x=((x.values-np.array(meta['mean']))/np.array(meta['scale'])).astype('float32')
 y={}
 for k,s in models.items():
  z=sequences(x) if len(s.get_inputs()[0].shape)==3 else x
  pred=float(s.run(None,{s.get_inputs()[0].name:z[-1:]})[0].flatten()[0])
  cfg=meta['models'][k]
  if 'cal' in cfg:pred=float(np.interp(pred,*cfg['cal']))
  if cfg.get('log'):pred=math.expm1(pred)
  y[k]=pred
 return meta,y
def pilot_window(batch):
 window=[]
 for row in reversed(batch):
  if row.get('ramp_session') or row.get('asset_id')!=batch[-1].get('asset_id'):break
  if not (row.get('test_input') and row.get('valid_input') and row.get('pump_on')):break
  if window and window[-1]['ts_epoch_ms']-row['ts_epoch_ms']!=300000:break
  window.append(row)
 return window[::-1]
def infer(batch,live=False):
 if not batch or any(d['profile_hash']!=HASH for d in batch):raise ValueError('window profile mismatch')
 row=batch[-1];trained=(root/'metadata.json').exists()
 pilot=live and trained and load()[0].get('field_validated') is False
 if pilot:
  from cloud.lambdas.accelerated import expand
  window=pilot_window(expand(batch))
  trained=bool(window)
  batch=window or [row]
 meta,y=scores(batch) if trained else ({'version':'persistence-v3'}, {})
 components={};curve=[]
 for k in C:
  signals={'filter':[F[5]],'pump':[F[4],K[1]],'oil':[F[2],F[0],F[3]]}[k]
  index=max([0]+[j for sig in signals for j in (1,2) if (sig!=K[1] or row[F[6]]>=80) and (sig!=F[5] or row[F[0]]>=40 or row[F[5]]>=P['bypass']) and (row[sig]-T[sig][j-1])*T[sig][2]>=0])
  probs={str(h):clip(y[k+'_within_'+str(h)]) if trained else None for h in H}
  if trained:
   index=max(index,int(clip(round(y[k+'_state']),0,2)),int(probs['8']>=.5))
  rul=sorted(max(0,y[k+'_q'+str(q)]) for q in [10,50,90]) if trained else [None]*3
  if pilot and trained:
   if probs['50']>=.5:index=max(index,1)
   trend=approaching(batch,signals)
   if trend:index=max(index,1)
   conflict=any((probs[str(h)]>=.5)!=(rul[1]<=h) for h in (8,50))
   if len(batch)<12 or index==2 or conflict or (index==1 and rul[1]>50):rul=[None]*3
  components[k]=dict(status=levels[index],probabilities=probs,probability=probs['8'],rul_h=rul[1],rul=dict(zip(['q10','q50','q90'],rul)),cost=costs(k)[2])
 for h in H:
  pt={'hours':h,'minutes':h*60}
  for sig in K:
   key=f'{sig}_at_{h}'
   mid=y.get(key,row[sig])
   w=meta['models'][key]['width'] if trained else max(row.get(sig+'_std',0)*1.28,float(np.std([r[sig] for r in batch[-12:]]))*1.28)
   lo,hi=(A[sig][0][1],A[sig][-1][1]) if sig in A else (0,100)
   pt[sig]=[round(clip(mid+d,lo,hi),5) for d in (-w,0,w)]
  curve.append(pt)
 rank=max(levels.index(c['status']) for c in components.values())
 return dict(asset_id=row['asset_id'],ts_epoch_ms=row['observed_ms'],profile_hash=HASH,model_version=meta['version'],trained=trained,components=components,curve=curve,status=levels[rank])
