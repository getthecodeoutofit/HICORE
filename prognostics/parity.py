from reference import *
import tempfile,subprocess,itertools
rng=np.random.default_rng(19)
p=scenario()
x=rng.uniform([22,1,45,30,0,10,.1,20,20,1,1],[46,5,100,105,6,74,5,85,80,1022,1022],(4096,11))
cases=[(list(x[0]),flag) for flag in range(256)]
for j,invalid in enumerate([[-127,140],[0,31],[0,101],[0,3000],[-1,60],[0,100],[0], [0,100],[0,100],[0,1023],[0,1023]]):
    for num in invalid:
        row=list(x[0]);row[j]=num;cases.append((row,0))
cases.append(([-127,0,80,50,1,0,0,0,0,100,500],25))
x=np.vstack((x,[r for r,_ in cases]))
flags=np.r_[np.zeros(4096,int),[f for _,f in cases]]
with tempfile.TemporaryDirectory() as d:
    cpp=Path(d)/'test.cpp'
    out='temp flow level vib particles air rpm filter pump colour viscosity drift resistance eff energy rate loss'.split()
    cpp.write_text('#include <cstdio>\n#include "phm_profile.h"\nint main(){phm::Profile p;'+''.join(f'p.{k}={v};' for k,v in p.items())+'''
    int flags; double a[11];
    while(scanf("%d",&flags)==1){
      for(double &v:a)if(scanf("%lf",&v)!=1)return 2;
      auto y=phm::convert({'''+','.join('a[%d]'%i for i in range(11))+'''},flags,p);
      double o[]={'''+','.join('y.'+k for k in out)+'''};
      for(double v:o)printf("%.15g ",v);
      puts("");
    }}''')
    exe=Path(d)/'parity'
    subprocess.run(['g++','-std=c++11','-O2','-I',str(SPEC.parent),str(cpp),'-o',str(exe)],check=True)
    msg=''.join(str(f)+' '+' '.join(map(str,r))+'\n' for f,r in zip(flags,x))
    actual=np.fromstring(subprocess.check_output([exe],input=msg,text=True),sep=' ').reshape(len(x),-1)
    ref=convert(x,flags,p)
    np.testing.assert_allclose(actual,ref,atol=1e-9,rtol=1e-9,equal_nan=True)
    assert np.isnan(actual[-1,[0,1,4,5,9,10,11,12,13,15]]).all()
    print(len(x),'cross-language cases passed, including every flag combination and disconnected LDR, probe and flow')

