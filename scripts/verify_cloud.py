import time,os,threading,urllib.request
from simulator.physics import *
import paho.mqtt.client as mqtt
from playwright.sync_api import sync_playwright
cfg=json.loads(Path('cloud-config.json').read_text())
origin=os.environ.get('ORIGIN','https://hicore.vercel.app')
a='hicore-node-2'
rig=Rig(a,'filter_clogging')
root=Path('certs')/a
mqttc=mqtt.Client(mqtt.CallbackAPIVersion.VERSION2,client_id=a)
mqttc.tls_set('certs/root.pem',str(root/'cert.pem'),str(root/'private.key'))
subscribed=threading.Event();received=threading.Event()
start=int(time.time()*1000)
def listen(client,userdata,message):
 d=json.loads(message.payload)
 if d['ts_epoch_ms']>=start:received.set()
def ready(client,userdata,mid,codes,props):
 if not any(c.is_failure for c in codes):subscribed.set()
mqttc.on_subscribe=ready;mqttc.on_message=listen
mqttc.connect(cfg['Endpoint'],8883);mqttc.loop_start()
try:
 mqttc.subscribe(f'hicore/{a}/alerts',1)
 if not subscribed.wait(15):raise TimeoutError('Subscribe failed')
 for i in range(35):
  d=rig.row(17500+i*10,int(time.time()*1000),i)
  result=mqttc.publish(f'hicore/{a}/telemetry',json.dumps(d),qos=1)
  result.wait_for_publish(10)
  if not result.is_published():raise TimeoutError('PUBACK')
  time.sleep(1)
 if not received.wait(100):raise TimeoutError('Prediction alert')
 with urllib.request.urlopen(origin+'/api/data?kind=status&machine='+a,timeout=20) as response:status=json.load(response)
 assert status['live']['ts_epoch_ms']>=start
 assert len([r for r in status['history'] if r['ts_epoch_ms']>=start])>=6
 assert status['prediction']['observed_ms']>=start and status['prediction']['curve']
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=os.environ.get('CHROME'))
  page=browser.new_page()
  page.add_init_script("sessionStorage.setItem('hicore-session','admin@hicore.example')")
  page.goto(origin+'/#m-'+a)
  page.wait_for_selector('#hc polygon',timeout=45000)
  assert page.locator('#rig-cards div').count()==3
  print(page.locator('#cht').inner_text(),status['prediction']['model_version'])
  browser.close()
finally:
 mqttc.disconnect();mqttc.loop_stop()
