from ml.generate_datasets import *
d=build('session','normal',2,11,1,10)
sensors=['DS18B20','YF-S201','LDR proxy','HC-SR04','analog RMS','pot 1','pot 2']
def explain(k):
 if k in R:
  i=R.index(k)
  return ['1/16 °C','pulse/s','ADC','µs','count','ADC','ADC'][i],sensors[i],'raw',str((S['raw_min'][i],S['raw_max'][i])),1,'UNO'
 for i,s in enumerate(F):
  if k==s or k.startswith(s+'_'):
   return S['units'][i]+('/s' if k.endswith('_rate') else ''),sensors[i],'excavator equivalent',str([A[s][0][1],A[s][-1][1]]) if k==s else 'derived','mapped raw LSB','profile'
 if k.startswith('h_') or '_within_' in k:return 'fraction','simulation','label','0–1','binary' if '_within_' in k else 'continuous','trajectory'
 if k.endswith('_h') or k=='operating_hours':return 'INR/h' if k=='downtime_inr_h' else 'h','simulation','label','-1 censored or >=0','continuous','trajectory'
 if 'inr' in k:return 'INR','estimate','cost','>=0','1','price table'
 if k in ['oil_level_cm','bench_temp_c','pressure_ripple','ambient_c','turbidity_pct']:return dict(oil_level_cm='cm',bench_temp_c='°C',pressure_ripple='bar',ambient_c='°C',turbidity_pct='%')[k],'derived','bench' if k in ['bench_temp_c','turbidity_pct'] else 'equivalent','physical','mapped','profile'
 for s,u in [('filter_dp_norm','bar'),('pump_vol_eff_index','index'),('dp_ratio','ratio'),('viscosity_cst','cSt')]:
  if k.startswith(s):return u+('/s' if k.endswith('_rate') else ''),'derived','equivalent','>=0 except rate','mapped','profile'
 return 'UTC' if k=='timestamp' else 'category','simulation','metadata or label','enumerated','discrete','generator'
pd.DataFrame([[k,*explain(k)] for k in d],columns=['column','unit','sensor','domain','range','resolution','source']).to_csv('ml/data_dictionary.csv',index=False)
