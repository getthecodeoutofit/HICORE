from torch import nn
class FinalStep(nn.Module):
 def forward(self,x):return x[0][:,-1,:]
class Swap(nn.Module):
 def forward(self,x):return x.transpose(1,2)
