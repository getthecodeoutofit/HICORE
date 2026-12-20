from hydraulic.runtime import *
import argparse
def verify(path):
    path=Path(path)
    m=model(path)[0]
    with np.load(path/'parity.npz',allow_pickle=False) as data:
        for x,mask,y,clf in zip(data['raw'],data['mask'],data['y'],data['scores']):
            a,b=forward(path,x,mask)
            np.testing.assert_allclose(np.concatenate(a),clf,atol=2e-5)
            np.testing.assert_allclose(b,y,atol=.002,rtol=2e-5)
    print('All 32 native vs portable parity samples passed',m['version'])
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('folder',nargs='?',default='production');verify(p.parse_args().folder)
