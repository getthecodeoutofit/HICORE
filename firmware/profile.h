#pragma once
#include "spec.h"
#include <math.h>
const char* raw[]={"temp_ticks", "flow_pulses_per_s", "turbidity_raw", "echo_us", "vibration_raw_rms", "filter_dp_raw", "pump_dp_raw"};
const char* fields[]={"oil_temp_c", "flow_lpm", "oil_cleanliness_iso4um", "oil_level_pct", "vibration_rms_mms", "filter_dp_bar", "pump_dp_bar", "bench_temp_c", "turbidity_pct", "oil_level_cm", "viscosity_cst", "filter_dp_norm", "pump_vol_eff_index", "dp_ratio"};
const double a0[][2]={{20, 25}, {35, 60}, {45, 80}, {55, 95}, {65, 110}};
const double a1[][2]={{0, 0}, {30, 450}};
const double a2[][2]={{0, 14}, {20, 16}, {40, 18}, {60, 20}, {80, 22}, {100, 24}};
const double a3[][2]={{0, 0}, {100, 100}};
const double a4[][2]={{0, 0}, {0.7, 2.8}, {1.8, 4.5}, {4.5, 7.1}, {10, 15}};
const double a5[][2]={{0, 0}, {4, 6}};
const double a6[][2]={{0, 0}, {10, 400}};
const double a7[][2]={{0, 0}, {25, 80}, {40, 94}, {80, 380}, {200, 330}, {320, 260}, {350, 230}, {400, 220}};
const double curve[]={46, 23, 6.8};

template<int N> double lerpEq(double x,const double (&p)[N][2]){
 if(x<=p[0][0])return p[0][1];
 for(int i=1;i<N;i++)if(x<=p[i][0])return p[i-1][1]+(x-p[i-1][0])*(p[i][1]-p[i-1][1])/(p[i][0]-p[i-1][0]);
 return p[N-1][1];
}
int calc(const int *r,int mask,bool on,double *x){
 double t=r[0]/16.,l=INVERT?1023-r[2]:r[2],dist=r[3]*(331.3+.606*t)/20000;
 double b[]={t,r[1]/HZ_FLOW,(CLEAR_RAW-l)*100./(CLEAR_RAW-OPAQUE_RAW),(GAP+HEIGHT_CM-dist)*100/HEIGHT_CM,r[4]*VIB_SCALE,r[5]*FILTER_FS/1023.,r[6]*PUMP_FS/1023.};
 x[0]=lerpEq(b[0],a0);
 x[1]=lerpEq(b[1],a1);
 x[2]=lerpEq(b[2],a2);
 x[3]=lerpEq(b[3],a3);
 x[4]=lerpEq(b[4],a4);
 x[5]=lerpEq(b[5],a5);
 x[6]=lerpEq(b[6],a6);

 x[7]=t;x[8]=fmax(0.,fmin(100.,b[2]));x[9]=x[3]*EQ_HEIGHT/100;
 x[10]=x[0]<=60?curve[0]*pow(curve[1]/curve[0],(x[0]-40)/20):curve[1]*pow(curve[2]/curve[1],(x[0]-60)/40);
 x[11]=x[1]?x[5]*curve[0]*QREF/(x[10]*x[1]):0;
 double q=lerpEq(x[6],a7);
 x[12]=q?x[1]/q:0;x[13]=x[6]?x[5]/x[6]:0;
 int risk=0;
 for(int i=0;i<14;i++)x[i]=round(x[i]*1e6)/1e6;
 if((mask&1)){if((x[0]-95)*1>=0)return 2;if((x[0]-85)*1>=0)risk=1;}
 if((mask&4)){if((x[2]-21)*1>=0)return 2;if((x[2]-19)*1>=0)risk=1;}
 if((mask&8)){if((x[3]-25)*-1>=0)return 2;if((x[3]-35)*-1>=0)risk=1;}
 if((mask&16)){if((x[4]-7.1)*1>=0)return 2;if((x[4]-4.5)*1>=0)risk=1;}
 if((mask&32)&&on&&(x[0]>=40||x[5]>=BYPASS)){if((x[5]-3.5)*1>=0)return 2;if((x[5]-2)*1>=0)risk=1;}
 if((mask&66)==66&&x[6]>=80){if((x[12]-0.85)*-1>=0)return 2;if((x[12]-0.9)*-1>=0)risk=1;}
 return risk;
}
