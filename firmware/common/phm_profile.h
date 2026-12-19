#pragma once
#include <math.h>
namespace phm {
struct Profile {
  double rated=110, ratedRpm=1850, idleRpm=1000, dutyMin=45, filterMax=3.5, pumpMax=205;
  double floorMm=105, depthMm=75, baseParticles=180, doubling=4, baseAir=1.5, airGain=2;
  double heat=32, cooling=1.15, gas=8.314462618, kelvin=273.15, v40=46, v100=6.8;
  double CALIBRATE_idle=NAN, CALIBRATE_rise=NAN, CALIBRATE_ambient=NAN, CALIBRATE_idleFlow=NAN, CALIBRATE_fullFlow=NAN;
  double CALIBRATE_dark=NAN, CALIBRATE_white=NAN, CALIBRATE_red=NAN, CALIBRATE_green=NAN, CALIBRATE_flicker=NAN;
  double CALIBRATE_ageGain=NAN, CALIBRATE_Ea=NAN, CALIBRATE_refC=NAN, CALIBRATE_efficiency=NAN;
};
struct Raw { double temp,flow,duty,dist,vib,light,flick,red,green,filter,pump; };
struct Result {
  double temp=NAN,flow=NAN,level=NAN,vib=NAN,particles=NAN,air=NAN,rpm=NAN,filter=NAN,pump=NAN;
  double colour=NAN,viscosity=NAN,drift=NAN,resistance=NAN,eff=NAN,energy=NAN,rate=NAN,loss=NAN;
};
inline double valid(double v,double a,double b) {return v>=a && v<=b?v:NAN;}
inline double walther(double t,const Profile &p) {
  double a=log10(log10(p.v40+.7)), b=log10(log10(p.v100+.7));
  double u=log10((t+p.kelvin)/(40+p.kelvin))/log10((100+p.kelvin)/(40+p.kelvin));
  return pow(10,pow(10,a+u*(b-a)))-.7;
}
inline Result convert(Raw r,int flags,const Profile &p) {
  Result o;
  if((flags&96)||!(r.duty>=p.dutyMin && r.duty<=100))return o;
  double u=(r.duty-p.dutyMin)/(100-p.dutyMin), speed=p.idleRpm+u*(p.ratedRpm-p.idleRpm), ratio=speed/p.ratedRpm;
  o.rpm=speed;
  if(!(flags&8) && p.CALIBRATE_rise>0)
    o.temp=valid(p.CALIBRATE_ambient+(valid(r.temp,-40,125)-p.CALIBRATE_idle)*p.heat/(p.cooling*p.CALIBRATE_rise),-40,130);
  double healthy=p.CALIBRATE_idleFlow+u*(p.CALIBRATE_fullFlow-p.CALIBRATE_idleFlow);
  if(!(flags&1) && healthy>0 && r.flow>0 && r.flow<=30){
    o.flow=valid(r.flow/healthy*p.rated*ratio*p.CALIBRATE_efficiency,0,600);
    o.eff=valid(o.flow/(p.rated*ratio),0,1);
  }
  if(!(flags&4))o.level=valid((p.floorMm-valid(r.dist,20,2000))*100/p.depthMm,0,100);
  if(!(flags&2))o.vib=valid(r.vib,0,50);
  o.filter=valid(r.filter,1,1022)*p.filterMax/1022;
  o.pump=valid(r.pump,1,1022)*p.pumpMax/1023;
  if(!(flags&16) && r.light>1 && r.light<99 && p.CALIBRATE_white>p.CALIBRATE_dark){
    o.loss=valid(100*(p.CALIBRATE_white-r.light)/(p.CALIBRATE_white-p.CALIBRATE_dark),0,100);
    o.particles=valid(round(p.baseParticles*pow(2,o.loss/p.doubling)),0,1e6);
    if(r.flick>0 && isfinite(p.CALIBRATE_flicker))o.air=valid(p.baseAir+p.airGain*fmax(0,r.flick-p.CALIBRATE_flicker),0,100);
    double red=(r.red-p.CALIBRATE_dark)/(p.CALIBRATE_red-p.CALIBRATE_dark);
    double green=(r.green-p.CALIBRATE_dark)/(p.CALIBRATE_green-p.CALIBRATE_dark);
    if(red>0 && green>0 && r.red<99 && r.green<99 && p.CALIBRATE_red>p.CALIBRATE_dark && p.CALIBRATE_green>p.CALIBRATE_dark)
      o.colour=valid(log(red/green),-100,100);
  }
  if(isfinite(o.colour))o.drift=o.colour*p.CALIBRATE_ageGain;
  if(isfinite(o.temp)){
    if(1+o.drift>0)o.viscosity=walther(o.temp,p)*(1+o.drift);
    if(o.viscosity>0 && o.flow>0)o.resistance=o.filter/(o.viscosity*o.flow);
    if(p.CALIBRATE_Ea>0)o.rate=exp(p.CALIBRATE_Ea/p.gas*(1/(p.CALIBRATE_refC+p.kelvin)-1/(o.temp+p.kelvin)));
  }
  if(o.pump>0)o.energy=o.vib*o.vib/(pow(ratio,3)*pow(.6+.4*o.pump/p.pumpMax,2));
  return o;
}
}
