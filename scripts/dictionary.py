from config.core import *
import csv
headers=next(csv.reader(open('ml/datasets/normal_operation.csv')))
with open('ml/data_dictionary.csv','w') as f:
 out=csv.writer(f);out.writerow(['column','unit','sensor','kind','range','resolution','source'])
 for k in headers:
  i=next((i for i,x in enumerate(F) if k.startswith(x)),None)
  if k in R:
   i=R.index(k);out.writerow([k,['ticks','pulse/s','count','us','count','count','count'][i],F[i],'raw',str(S['raw_min'][i])+'..'+str(S['raw_max'][i]),1,'synthetic sensor'])
  elif i!=None:
   out.writerow([k,S['units'][i]+('/s' if k.endswith('_rate') else ''),F[i],'engineering' if k in F else 'derived',['-55..125','0..30','0..100','0..30','0..25.6','0..4','0..10'][i]+' bench' if k in F else 'window dependent',S['resolution'][i] if k in F else .000001,'config.core'])
  else:
   unit='INR/h' if k=='downtime_per_hour' else 'INR' if k.endswith(('price','replacement','cost')) else 'h' if k.endswith('_h') else 'ms' if k.endswith('_ms') else 'cSt' if k.startswith('viscosity') else 'UTC' if k=='timestamp' else 'ratio' if k.startswith('h_') or k in ('load_level','dp_ratio') else 'category or scalar'
   bounds='0..1' if k.startswith('h_') or 'horizon' in k else '-1 censored or >=0' if 'rul' in k else 'healthy/warning/critical' if k.endswith('status') else '0..127' if k=='sensor_ok' else '0..255' if k=='seq' else '0.6..1' if k=='load_level' else 'scenario dependent'
   out.writerow([k,unit,'none','label' if k.startswith('h_') or k.endswith(('status','horizon','rul_h')) else 'metadata or derived',bounds,'1' if unit in ('INR','ms','INR/h') else 'as generated','simulator.physics'])
with open('config/prices.csv','w') as f:
 out=csv.writer(f);out.writerow(['component','currency','price','labor','downtime_hours','assumption'])
 for k,v in S['prices'].items():out.writerow([k,S['currency'],*v,'Illustrative parts and labor, unverified local rates'])
