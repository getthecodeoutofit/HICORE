from simulator.physics import *
import csv
base=Path('ml/datasets')
def generate():
 base.mkdir(exist_ok=True,parents=True)
 splits={x:[] for x in ('train','val','test')}
 for j,name in enumerate(cases+['node_'+str(i) for i in range(1,6)]+['raw_1s']):
  with (base/(name+'.csv')).open('w',newline='') as out:
   step=1 if j==12 else 10
   for b,split in enumerate(splits):
    seed=200+j*3+b;run=name+'_'+str(seed);splits[split].append(run)
    rig=Rig('hicore-node-'+str((j-7 if j>=7 else j)%5+1),name if j<7 else cases[(j-7+b)%6],seed)
    win=Window()
    for i,s in enumerate(range(0,600 if step==1 else 28800,step)):
     d=win.apply(rig.row(s,1767225600000+(b*30+j)*86400000+s*1000,i,True))
     d.update(run_id=run,seed=seed)
     if not b+i:writer=csv.DictWriter(out,d.keys());writer.writeheader()
     writer.writerow(d)
 for key,ids in splits.items():(base/(key+'.txt')).write_text('\n'.join(ids)+'\n')
 with open('frontend/01_healthy.csv','w') as out:
  out.write('timestamp,oil_temperature_c,oil_flow_lpm,oil_level_pct,pump_vibration_rms_mm_s,dust_contamination_particles_ge_4um_per_ml,filter_inlet_pressure_bar_g,filter_outlet_pressure_bar_g,pump_inlet_pressure_bar_g,pump_outlet_pressure_bar_g,pump_status,filter_status,pump_rul_min,filter_rul_min\n')
  for d in csv.DictReader(open(base/'normal_operation.csv')):
   if d['seed']!='200':break
   print(d['timestamp'],d[F[0]],d[F[1]],round(float(d[F[3]])/S['height']/S[S['profile']][3]*100,3),d[F[4]],'',d[F[5]],0,0,d[F[6]],'Healthy','Healthy',-1,-1,sep=',',file=out)
if __name__=='__main__':generate()
