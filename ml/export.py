from ml.train import *
import onnxruntime as ort,shutil,importlib.metadata as pkg
def convert(model,kind,x,path):
 if kind in nets:
  import torch
  torch.onnx.export(model,torch.tensor(x[:1]),path,input_names=['X'],output_names=['y'],dynamic_axes={'X':{0:'N'},'y':{0:'N'}},opset_version=17,dynamo=False)
 elif kind=='cat':model.save_model(str(path),format='onnx')
 elif kind in ('xgb','lgb'):
  import onnxmltools as ot
  from onnxmltools.convert.common.data_types import FloatTensorType
  fn=ot.convert_lightgbm if kind=='lgb' else ot.convert_xgboost
  path.write_bytes(fn(model,initial_types=[('X',FloatTensorType([None,x.shape[1]]))],target_opset=15).SerializeToString())
 else:
  import skl2onnx as sk
  path.write_bytes(sk.to_onnx(model,x[:1],target_opset=17).SerializeToString())
 opts=ort.SessionOptions();opts.intra_op_num_threads=1
 s=ort.InferenceSession(str(path),opts,providers=['CPUExecutionProvider'])
 native=predict(model,x).ravel()
 onnx=s.run(None,{s.get_inputs()[0].name:x})[0].ravel()
 np.testing.assert_allclose(native,onnx,atol=2e-4,rtol=2e-4)
def main():
 tiny='--smoke' in sys.argv
 src=Path('build/smoke' if tiny else 'ml/work')
 dest=Path('build/smoke-export' if tiny else 'ml/models/active')
 dest.mkdir(exist_ok=True,parents=True)
 plan=json.loads((src/'plan.json').read_text())
 assert plan['profile_hash']==HASH and plan['thresholds_hash']==TH
 if not tiny:
  assert set(tasks)==set(plan['models'])
  for f in ['metrics.json','metrics.md','diagnostics.png']:shutil.copy(src/f,dest/f)
  plan['metrics']=json.loads((src/'metrics.json').read_text())
 for k,cfg in plan['models'].items():
  model,_,_,sample=joblib.load(src/(k+'.joblib'))
  convert(model,cfg['kind'],sample,dest/(k+'.onnx'))
  shutil.copy(src/(k+'.joblib'),dest)
 shutil.copy(src/'scaler.joblib',dest)
 plan['packages']={n:pkg.version(n) for n in ['numpy','pandas','onnx','scikit-learn','onnxruntime','lightgbm','optuna','catboost','xgboost-cpu'] if any(d.name==n for d in pkg.distributions())}
 (dest/'features.json').write_text(json.dumps(plan['features']))
 (dest/'metadata.json').write_text(json.dumps(plan,indent=2,allow_nan=False))
 (dest/'MODEL_CARD.md').write_text('# HICORE synthetic model '+plan['version']+'\n\nProfile '+HASH+'\n\nValidation selection by task. See metrics.md and metadata.json. Synthetic data cannot establish machine reliability. No field use before calibration, service labels and independent validation. Quantiles condition on degradation trajectories.\n')
 print('ONNX parity passed',len(plan['models']))
if __name__=='__main__':main()
