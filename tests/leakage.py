from ml.generate_datasets import *
from ml.features import features
from ml.infer import infer
from ml.train import targets,window
import unittest
class Leakage(unittest.TestCase):
 def test_no_future(self):
  g=build('life','combined_faults',1,25001,3,10)
  expected=features(g)
  a=g.copy()
  a.loc[20:,F]=0
  for k in C:
   a['h_'+k]=0;a[k+'_status']='critical';a[k+'_rul_h']=0
  pd.testing.assert_frame_equal(features(a)[:20],expected[:20])
  self.assertFalse(set(targets(g)).intersection(expected))
  self.assertFalse(any(k.startswith('h_') for k in expected))
  with self.assertRaises(ValueError):infer([{'profile_hash':'invalid'}])
 def test_boundary(self):
  v=np.arange(8).reshape(-1,1)
  out=window(v,np.arange(8)%4,np.ones(8,bool))
  assert (out[4]==4).all()
if __name__=='__main__':unittest.main()
