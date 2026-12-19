from config.core import *
import numpy as np,subprocess,io
Path('build').mkdir(exist_ok=True)
subprocess.run('g++ -std=c++17 tests/parity.cpp -o build/check'.split(),check=True)
a=np.random.default_rng(42).integers(S['raw_min'],np.array(S['raw_max'])+1,(4096,7))
buf=io.StringIO()
np.savetxt(buf,a,fmt='%i')
y=np.loadtxt(io.StringIO(subprocess.check_output(['build/check'],input=buf.getvalue(),text=True)))
expected=[]
for row in a.tolist():
 d=convert(dict(zip(R,row),pump_on=True,sensor_ok=127))
 expected.append([d[k] for k in derive(d)]+[levels.index(d['status'])])
np.testing.assert_allclose(expected,y,rtol=0,atol=1.001e-6)
print('4096 cross-language cases passed')
