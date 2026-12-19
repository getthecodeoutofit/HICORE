from simulator.physics import *
import argparse,time
def main():
 p=argparse.ArgumentParser()
 p.add_argument('--asset',required=True,choices=['hicore-node-'+str(i) for i in range(2,6)])
 p.add_argument('--scenario',choices=cases+['dropout','spikes','bad-data','maintenance'],default=cases[0])
 for k,v in [('rate',1),('duration',0),('time-compression',1)]:p.add_argument('--'+k,type=float,default=v)
 p.add_argument('--dry-run',action='store_true')
 a=p.parse_args();rig=Rig(a.asset,a.scenario)
 assert 0<a.rate<=1 and a.time_compression>0
 if not a.dry_run:
  import paho.mqtt.client as mqtt
  client=mqtt.Client(mqtt.CallbackAPIVersion.VERSION2,client_id=a.asset)
  root=Path('certs')/a.asset
  client.tls_set('certs/root.pem',str(root/'cert.pem'),str(root/'private.key'))
  client.connect(json.load(open('cloud-config.json'))['Endpoint'],8883);client.loop_start()
 start=time.monotonic();i=0
 while not a.duration or i/a.rate<a.duration:
  time.sleep(max(0,start+i/a.rate-time.monotonic()))
  d=rig.row(i*a.time_compression/a.rate,int(time.time()*1000),i)
  d['time_compression']=a.time_compression
  if a.scenario=='bad-data':
   if i%4==0:d[R[1]]=None
   if i%4==1:d[R[2]]=1400
   if i%4==2:d['ts_epoch_ms']-=600000;d['timestamp']=iso(d['ts_epoch_ms'])
  for _ in range(1+int(a.scenario=='bad-data' and i%4==3)):
   if a.dry_run:print(json.dumps(d),flush=True)
   else:
    receipt=client.publish('hicore/'+a.asset+'/telemetry',json.dumps(d),qos=1);receipt.wait_for_publish(10)
    if not receipt.is_published():raise TimeoutError("Missing MQTT PUBACK")
  i+=1
 if not a.dry_run:client.disconnect();client.loop_stop()
if __name__=='__main__':main()
