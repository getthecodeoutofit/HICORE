import numpy as np
from sklearn.linear_model import Ridge
from sklearn.ensemble import RandomForestRegressor,ExtraTreesRegressor,VotingRegressor
from ml.features import sequences
def make(name,n,depth,seed=42,q=None):
 tree=dict(n_estimators=n,max_depth=depth,random_state=seed,n_jobs=2)
 if name=='linear' or name=='aft':return Ridge(alpha=10.)
 if name in ['forest','extra']:return (RandomForestRegressor if name=='forest' else ExtraTreesRegressor)(**tree)
 if name=='ensemble':return VotingRegressor([('linear',Ridge(alpha=10.)),('extra',ExtraTreesRegressor(**tree))],weights=[1,3])
 if name=='xgb':
  from xgboost import XGBRegressor
  return XGBRegressor(**tree,learning_rate=.08)
 if name=='cat':
  from catboost import CatBoostRegressor
  return CatBoostRegressor(iterations=n,depth=min(8,depth),random_seed=seed,verbose=False,allow_writing_files=False)
 if name=='lgb':
  from lightgbm import LGBMRegressor
  return LGBMRegressor(**tree,verbosity=-1,objective='quantile' if q else 'regression',alpha=q or .9)
 raise ValueError(name)
def neural(name,x,y,val,epochs,seed=42):
 import torch,copy
 from torch import nn
 torch.manual_seed(seed)
 dev='cuda' if torch.cuda.is_available() else 'cpu'
 n=x.shape[-1]
 if name=='tcn':
  net=nn.Sequential(nn.Conv1d(n,32,3),nn.ReLU(),nn.Conv1d(32,16,3,dilation=2),nn.ReLU(),nn.AdaptiveAvgPool1d(1),nn.Flatten(),nn.Linear(16,1))
  net=nn.Sequential(Transpose(),net)
 else:
  net=nn.Sequential((nn.LSTM if name=='lstm' else nn.GRU)(n,32,batch_first=True),Last(),nn.Linear(32,1))
 net.to(dev)
 opt=torch.optim.AdamW(net.parameters(),lr=.003)
 best=float('inf');stall=0
 for epoch in range(epochs):
  net.train()
  for ids in torch.randperm(len(x)).split(256):
   pred=net(torch.as_tensor(x[ids.numpy()],device=dev)).flatten()
   loss=nn.functional.smooth_l1_loss(pred,torch.tensor(y[ids.numpy()],device=dev,dtype=torch.float32))
   opt.zero_grad();loss.backward();opt.step()
  net.eval()
  with torch.no_grad():score=np.mean(np.abs(predict(net,val[0])-val[1]))
  if score<best:best=score;state=copy.deepcopy(net.state_dict());stall=0
  else:stall+=1
  if stall>=3:break
 net.load_state_dict(state)
 return net.cpu().eval()
def Last():
 from ml.network import FinalStep
 return FinalStep()
def Transpose():
 from ml.network import Swap
 return Swap()
def predict(model,x):
 if hasattr(model,'predict'):return model.predict(x)
 import torch
 with torch.no_grad():return np.concatenate([model(torch.tensor(b,device=next(model.parameters()).device)).cpu().numpy().ravel() for b in np.array_split(x,max(1,len(x)//512))])
