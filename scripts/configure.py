from config.core import *
assert 100<=S['interval_ms']<=1000
fields={'PROFILE':json.dumps(S['profile']),'CADENCE':S['interval_ms'],'HZ_FLOW':S['hz'],'CLEAR_RAW':S['clear'],'OPAQUE_RAW':S['opaque'],'INVERT':int(S['invert']),'HEIGHT_CM':S['height'],'GAP':S['full_gap'],'VIB_SCALE':S['mm_s'],'FILTER_FS':S['filter_fs'],'PUMP_FS':S['pump_fs'],'PHASH':json.dumps(HASH),'THASH':json.dumps(TH),'EQ_HEIGHT':P['tank_height_cm'],'QREF':P['flow_ref'],'BYPASS':P['bypass']}
header='#pragma once\n'+''.join(f'#define {k} {v}\n' for k,v in fields.items())
Path('firmware/spec.h').write_text(header)
def arr(v):return json.dumps(v).replace('[','{').replace(']','}')
extra=['bench_temp_c','turbidity_pct','oil_level_cm','viscosity_cst','filter_dp_norm','pump_vol_eff_index','dp_ratio']
h='#pragma once\n#include "spec.h"\n#include <math.h>\n'
h+='const char* raw[]='+arr(R)+';\nconst char* fields[]='+arr(F+extra)+';\n'
for i,k in enumerate(F+['expected_flow']):
 a=A[k] if k in A else P[k]
 assert all(x[0]<y[0] and (i==7 or x[1]<y[1]) for x,y in zip(a,a[1:]))
 h+=f'const double a{i}[][2]='+arr(a)+';\n'
h+='const double curve[]='+arr(P['viscosity'])+';\n'
h+="""
template<int N> double lerpEq(double x,const double (&p)[N][2]){
 if(x<=p[0][0])return p[0][1];
 for(int i=1;i<N;i++)if(x<=p[i][0])return p[i-1][1]+(x-p[i-1][0])*(p[i][1]-p[i-1][1])/(p[i][0]-p[i-1][0]);
 return p[N-1][1];
}
int calc(const int *r,int mask,bool on,double *x){
 double t=r[0]/16.,l=INVERT?1023-r[2]:r[2],dist=r[3]*(331.3+.606*t)/20000;
 double b[]={t,r[1]/HZ_FLOW,(CLEAR_RAW-l)*100./(CLEAR_RAW-OPAQUE_RAW),(GAP+HEIGHT_CM-dist)*100/HEIGHT_CM,r[4]*VIB_SCALE,r[5]*FILTER_FS/1023.,r[6]*PUMP_FS/1023.};
"""
for i in range(7):h+=f' x[{i}]=lerpEq(b[{i}],a{i});\n'
h+="""
 x[7]=t;x[8]=fmax(0.,fmin(100.,b[2]));x[9]=x[3]*EQ_HEIGHT/100;
 x[10]=x[0]<=60?curve[0]*pow(curve[1]/curve[0],(x[0]-40)/20):curve[1]*pow(curve[2]/curve[1],(x[0]-60)/40);
 x[11]=x[1]?x[5]*curve[0]*QREF/(x[10]*x[1]):0;
 double q=lerpEq(x[6],a7);
 x[12]=q?x[1]/q:0;x[13]=x[6]?x[5]/x[6]:0;
 int risk=0;
 for(int i=0;i<14;i++)x[i]=round(x[i]*1e6)/1e6;
"""
for key,(w,c,s) in T.items():
 i=(F+extra).index(key)
 ok={12:'(mask&66)==66&&x[6]>=80',5:'(mask&32)&&on&&(x[0]>=40||x[5]>=BYPASS)'}.get(i,f'(mask&{1<<i})')
 h+=f' if({ok}){{if((x[{i}]-{c})*{s}>=0)return 2;if((x[{i}]-{w})*{s}>=0)risk=1;}}\n'
Path('firmware/profile.h').write_text(h+' return risk;\n}\n')
Path('frontend/spec.json').write_text(json.dumps(dict(spec=S,thresholds=T,profile=P,profile_hash=HASH,thresholds_hash=TH,costs={k:costs(k)[2] for k in C})))
