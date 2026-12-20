"""Seven and only seven measured quantities. No fleet or outcome features."""
import numpy as np
from config.core import F, P, A, interp, viscosity, HASH, TH

PARTS=['pump','filter','oil']
TIMES=[8,50,250,1000]
EVENTS={'pump_wear':(0,1,250),'pump_failure':(0,3,250),'filter_clogging':(1,1,50),'filter_failure':(1,3,50),'oil_degradation':(2,1,250)}
WINDOW=19
NAMES=['relative_flow','temp','restriction','pressure','level','vibration','contamination','flow','filter_dp','loss_at_load','pressure_median_minus_min','vibration_mad','low_flow','oil_temp_range']
LIMITS=np.array([[A[k][0][1],A[k][-1][1]] for k in F])
def summary(x,mask):
    t,q,c,l,v,f,p=np.moveaxis(x.astype(float),2,0)
    qual=mask & (t>=40)&(q>=60)&(p>=80)
    if (qual.sum(1)<6).any(): raise ValueError('Insufficient warm, loaded readings')
    rel=q/np.maximum(1,interp(p,P['expected_flow']))
    adjusted=f*46*P['flow_ref']/(np.maximum(1,q)*viscosity(t))
    z=v-.5*p/350
    def med(y):
        return np.nanmedian(np.where(qual,y,np.nan),axis=1)
    def span(y):
        return np.nanmax(np.where(qual,y,np.nan),axis=1)-np.nanmin(np.where(qual,y,np.nan),axis=1)
    def low(y):return np.nanmin(np.where(qual,y,np.nan),axis=1)
    return np.column_stack([med(rel),med(t),med(adjusted),med(p),med(l),med(z),med(c),med(q),med(f),
        med((1-rel)*350/np.maximum(1,p)),med(p)-low(p),med(abs(z-med(z)[:,None])),low(rel),span(t)]).astype('f')
