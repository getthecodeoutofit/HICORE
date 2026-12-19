from ml.export import *
import tempfile
rng=np.random.default_rng(13)
x=rng.normal(size=(80,10)).astype('float32')
y=x[:,0]+x[:,1]*.2
with tempfile.TemporaryDirectory() as temp:
 for kind in ['linear','extra','forest','ensemble','lgb','xgb','cat','aft']:
  try:
   m=make(kind,2,2,q=.1 if kind=='lgb' else None).fit(x,y)
   convert(m,kind,x[:16],Path(temp)/(kind+'.onnx'))
   print(kind,'passed')
  except Exception as e:raise RuntimeError(kind) from e
with tempfile.TemporaryDirectory() as temp:
 for kind in nets:
  sx=sequences(x).copy()
  m=neural(kind,sx[:60],y[:60],(sx[60:],y[60:]),1)
  convert(m,kind,sx[:16],Path(temp)/(kind+'.onnx'))
  print(kind,'passed')
