from config.core import *
import numpy as np,pandas as pd
inputs=F+['pump_vol_eff_index','filter_dp_norm','pressure_ripple','viscosity_cst','dp_ratio']
def features(frame):
 d=frame[inputs].astype(float).copy()
 d['cold']=(d.oil_temp_c<40).astype(float)
 d['loaded']=(d.pump_dp_bar>=80).astype(float)
 d.loc[(d.cold>0)|(d.flow_lpm<60),'filter_dp_norm']=np.nan
 d.loc[d.loaded==0,'pump_vol_eff_index']=np.nan
 d=d.ffill().fillna({'filter_dp_norm':P['clean_dp'],'pump_vol_eff_index':.96}).fillna(0)
 parts=[d]
 for w in [12,96,600]:
  r=d[K].rolling(w,min_periods=1)
  parts.extend([x.add_suffix(f'_{key}_{w}') for key,x in [('avg',r.mean()),('std',r.std(ddof=0)),('slope',d[K].diff(w)*12/w),('change',d[K]-r.mean()),('ewma',d[K].rolling(w,min_periods=1).mean().ewm(span=6,adjust=False).mean())]])
 return pd.concat(parts,axis=1).fillna(0).astype('float32')
def sequences(x,n=12):
 return np.lib.stride_tricks.sliding_window_view(np.pad(x,((n-1,0),(0,0)),mode='edge'),n,axis=0).transpose(0,2,1)
