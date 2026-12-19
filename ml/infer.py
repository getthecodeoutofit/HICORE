from config.core import *
import numpy as np,onnxruntime as ort
root=Path(__file__).parent/'models'
meta=json.loads((root/'metadata.json').read_text())
if meta['thresholds_hash']!=digest(T) or meta['config_hash']!=digest(S):raise RuntimeError('Retrain for current configuration')
sessions={}
def infer(rows):
 w=Window()
 for d in rows:w.apply(d)
 x=np.array([([d[k] for k in meta['features']]-np.array(meta['mean']))/meta['scale']],dtype=np.float32)
 def get(k):
  if k not in sessions:
   opt=ort.SessionOptions();opt.intra_op_num_threads=1
   sessions[k]=ort.InferenceSession(str(root/(k+'.onnx')),opt)
  sess=sessions[k]
  return float(sess.run(None,{sess.get_inputs()[0].name:x})[0].ravel()[0])
 result={}
 severity=levels.index(d['status'])
 for k in S['prices']:
  risk=clip(get(k+'Risk'));rank=int(clip(round(get(k+'Status')),0,2))
  rank=max(rank,int(risk>=.6))
  severity=max(severity,rank)
  a,b,h=S['prices'][k]
  result[k]=dict(status=levels[rank],probability=round(risk,4),rul_h=round(max(0,get(k+'Rul')),2) if rank else None,cost=a+b+h*S['downtime'])
 curve=[]
 for n in meta['horizons_min']:
  point={'minutes':n}
  for k in F:
   key=k+str(n);y=get(key);width=meta['models'][key]['radius']
   point[k]=[round(z,4) for z in (y-width,y,y+width)]
  curve.append(point)
 return dict(asset_id=d['asset_id'],ts_epoch_ms=d['ts_epoch_ms'],model_version=meta['model_version'],synthetic=True,components=result,curve=curve,status=levels[severity],currency=S['currency'])
