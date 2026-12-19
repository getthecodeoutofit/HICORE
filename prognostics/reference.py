import re, math, sys
from pathlib import Path
import numpy as np
BASE=Path(__file__).resolve().parent
ML=BASE.parent/'cloud/lambdas/ml'
sys.path.insert(0,str(ML))
import hicore_ml as legacy
SPEC=BASE.parent/'firmware/common/phm_profile.h'
def defaults():
    s=SPEC.read_text().split('struct Profile {')[1].split('};')[0]
    return {k:float(v) for k,v in re.findall(r'(\w+)=([.\d]+|NAN)',s)}
P=defaults()
RAW='temp flow duty dist vib light flick red green filter pump'.split()
FIELDS='oil_temperature_c oil_flow_lpm oil_level_pct pump_vibration_rms_mm_s oil_particles_ge_4um_per_ml oil_air_index engine_speed_rpm filter_inlet_pressure_bar_g pump_outlet_pressure_bar_g oil_colour_index viscosity_cst viscosity_drift filter_resistance volumetric_efficiency vibration_energy dose_rate light_loss_pct'.split()
def scenario():
    return dict(P,CALIBRATE_idle=25,CALIBRATE_rise=10,CALIBRATE_ambient=30,CALIBRATE_idleFlow=4.2*.45,CALIBRATE_fullFlow=4.2,CALIBRATE_dark=5,CALIBRATE_white=75,CALIBRATE_red=70,CALIBRATE_green=72,CALIBRATE_flicker=.3,CALIBRATE_ageGain=.2,CALIBRATE_Ea=80000,CALIBRATE_refC=60,CALIBRATE_efficiency=1-10/110)

def valid(x,a,b):return np.where((x>=a)&(x<=b),x,np.nan)
def convert(raw,flags,p):
    t,q,d,dist,v,w,k,r,g,f,b=np.asarray(raw,dtype=float).T
    flags=np.asarray(flags,dtype=int)
    def ok(bit):return (flags&bit)==0
    u=(d-p['dutyMin'])/(100-p['dutyMin'])
    rpm=p['idleRpm']+u*(p['ratedRpm']-p['idleRpm'])
    ratio=rpm/p['ratedRpm']
    temp=valid(p['CALIBRATE_ambient']+(valid(t,-40,125)-p['CALIBRATE_idle'])*p['heat']/(p['cooling']*p['CALIBRATE_rise']),-40,130)
    temp=np.where(ok(8)&(p['CALIBRATE_rise']>0),temp,np.nan)
    healthy=p['CALIBRATE_idleFlow']+u*(p['CALIBRATE_fullFlow']-p['CALIBRATE_idleFlow'])
    flow=np.where(ok(1)&(q>0)&(q<=30)&(healthy>0),valid(q/np.where(healthy>0,healthy,np.nan)*p['rated']*ratio*p['CALIBRATE_efficiency'],0,600),np.nan)
    eta=valid(flow/(p['rated']*ratio),0,1)
    level=np.where(ok(4),valid((p['floorMm']-valid(dist,20,2000))*100/p['depthMm'],0,100),np.nan)
    vib=np.where(ok(2),valid(v,0,50),np.nan)
    dp=valid(f,1,1022)*p['filterMax']/1022
    rise=valid(b,1,1022)*p['pumpMax']/1023
    dark=p['CALIBRATE_dark']
    good=ok(16)&(w>1)&(w<99)&(p['CALIBRATE_white']>dark)
    loss=np.where(good,valid(100*(p['CALIBRATE_white']-w)/(p['CALIBRATE_white']-dark),0,100),np.nan)
    parts=valid(np.floor(p['baseParticles']*2**(loss/p['doubling'])+.5),0,1e6)
    air=np.where(good&(k>0),valid(p['baseAir']+p['airGain']*np.maximum(0,k-p['CALIBRATE_flicker']),0,100),np.nan)
    with np.errstate(invalid='ignore',divide='ignore'):
        col=np.where(good&(r>dark)&(g>dark)&(r<99)&(g<99)&(p['CALIBRATE_red']>dark)&(p['CALIBRATE_green']>dark),valid(np.log((r-dark)/(p['CALIBRATE_red']-dark)*(p['CALIBRATE_green']-dark)/(g-dark)),-100,100),np.nan)
        drift=col*p['CALIBRATE_ageGain']
        visc=np.where(1+drift>0,legacy.viscosity_cst(temp)*(1+drift),np.nan)
        res=dp/(visc*flow)
        energy=vib**2/(ratio**3*(.6+.4*rise/p['pumpMax'])**2)
        rate=np.exp(p['CALIBRATE_Ea']/p['gas']*(1/(p['CALIBRATE_refC']+p['kelvin'])-1/(temp+p['kelvin']))) if p['CALIBRATE_Ea']>0 else temp*np.nan
    vals=np.stack([temp,flow,level,vib,parts,air,rpm,dp,rise,col,visc,drift,res,eta,energy,rate,loss],axis=-1)
    return np.where((ok(96)&(d>=p['dutyMin'])&(d<=100))[...,None],vals,np.nan)

