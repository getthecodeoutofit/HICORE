from simulator.physics import *
from unittest.mock import patch
from moto import mock_aws
import unittest,boto3,os,time
class Tests(unittest.TestCase):
 def test_profiles(self):
  x=Rig('hicore-node-2',cases[0]).row(1200,100000,1)
  self.assertAlmostEqual(x['flow_lpm'],x[R[1]]*2,4)
  self.assertEqual(x['profile_hash'],HASH)
 def test_pilot(self):
  from ml import infer
  from cloud.lambdas.aggregate import summarize
  from tempfile import TemporaryDirectory
  a='hicore-node-2'
  sample=Rig(a,'normal').row(1100,300000,1)
  row=summarize([sample])
  batch=[dict(row,ts_epoch_ms=i*300000,observed_ms=i*300000+1) for i in range(1,13)]
  meta=dict(version='test',field_validated=False,models={f'{k}_at_{h}':dict(width=.01) for k in K for h in H})
  scores={f'{k}_within_{h}':float(k=='pump' and h>=50)*.8 for k in C for h in H}
  scores.update({f'{k}_state':0 for k in C})
  scores.update({f'{k}_q{q}':(25 if k=='pump' else 500) for k in C for q in [10,50,90]})
  with TemporaryDirectory() as d,patch.object(infer,'root',Path(d)),patch.object(infer,'load',return_value=(meta,{})),patch.object(infer,'scores',return_value=(meta,scores)):
   (Path(d)/'metadata.json').touch()
   def live(b):return infer.infer(b,live=True)
   self.assertEqual(live(batch)['components']['pump']['status'],'warning')
   self.assertEqual(live(batch)['components']['pump']['rul_h'],25)
   self.assertIsNone(live(batch[:-2]+batch[-1:])['components']['pump']['rul_h'])
   scores['pump_q10']=scores['pump_q50']=scores['pump_q90']=987
   self.assertIsNone(live(batch)['components']['pump']['rul_h'])
   critical=live(batch[:-1]+[dict(batch[-1],vibration_rms_mms=9)])['components']['pump']
   self.assertEqual(critical['status'],'critical')
   self.assertIsNone(critical['rul_h'])
   hardware=dict(sample,asset_id='hicore-node-1',source='real')
   self.assertFalse(live([summarize([hardware])])['trained'])
   self.assertTrue(live([summarize([dict(hardware,fw_version='hardcoded-test-1')])])['trained'])
   for flags in [dict(sensor_ok=119),dict(can_fault=True),dict(issues=['flat:flow_lpm']),dict(pump_on=False)]:
    self.assertFalse(live([summarize([dict(sample,**flags)])])['trained'])
 def test_frame(self):
  import struct
  for ticks in range(-880,2001):
   buf=struct.pack('<hHHBB',round(ticks*6.25),1600,120,255,1)
   self.assertEqual(round(struct.unpack_from('<h',buf)[0]*.16),ticks)
 @mock_aws
 def test_pipeline(self):
  os.environ.update(AWS_DEFAULT_REGION='ap-southeast-2',Features='feat',History='hist',Live='live',Pred='pred',Origin='http://localhost',Endpoint='example.invalid')
  db=boto3.resource('dynamodb')
  for name in ['hist','live','pred','feat']:
   db.create_table(TableName=name,KeySchema=[dict(AttributeName='asset_id',KeyType='HASH'),dict(AttributeName='ts_epoch_ms',KeyType='RANGE')],AttributeDefinitions=[dict(AttributeName='asset_id',AttributeType='S'),dict(AttributeName='ts_epoch_ms',AttributeType='N')],BillingMode='PAY_PER_REQUEST')
  os.environ['Dead']=boto3.client('sqs').create_queue(QueueName='reject')['QueueUrl']
  from cloud.lambdas import app
  from ml import infer
  old=infer.root;infer.root=Path('build/no-trained-model');self.addCleanup(setattr,infer,'root',old)
  a='hicore-node-2';rig=Rig(a,cases[1]);ms=int(time.time()*1000)//300000*300000-300000
  for i in range(31):
   e=dict(rig.row(1650+i,ms+1000*i,i),topic_asset=a,received=ms+1000*i)
   self.assertEqual(app.ingest(e,None),'stored')
  self.assertEqual(app.ingest(e,None),'duplicate')
  for field,value in [(R[1],None),(R[2],1024),('asset_id','different')]:
   self.assertEqual(app.ingest({**e,field:value},None),'rejected')
  self.assertEqual(len(app.rows('History',a)),31)
  self.assertIn('expires',app.rows('Live',a,1)[0])
  self.assertIn('clock_skew',app.clean(dict(e,received=ms+800000),[])['issues'])
  records={'Records':[dict(eventName='INSERT',dynamodb=dict(Keys=dict(asset_id={'S':a},ts_epoch_ms={'N':str(ms+30000)})))]}
  real=boto3.client
  from unittest.mock import Mock
  broker=Mock()
  with patch.object(boto3,'client',side_effect=lambda k,**opts:broker if k=='iot-data' else real(k,**opts)):
   app.aggregate(records,None)
   app.aggregate(records,None)
   app.predict(records,None)
  self.assertEqual(broker.publish.call_args.kwargs['topic'],'hicore/'+a+'/alerts')
  status=json.loads(app.api(dict(path='/status',queryStringParameters={'asset':a}),None)['body'])
  self.assertFalse(status['prediction']['trained'])
  self.assertEqual(status['prediction']['curve'],[])
  self.assertEqual(len(app.rows('Features',a)),1)
  self.assertEqual(len(app.rows('Pred',a)),1)
  self.assertEqual(len(status['history']),31)
  from tests.test_adaptive import frame,FOLDER
  if Path(FOLDER,'meta.json').exists():
   with patch.dict(os.environ,HICORE_MODEL_PATH=FOLDER),patch.object(boto3,'client',side_effect=lambda k,**opts:broker if k=='iot-data' else real(k,**opts)):
    for i in range(60):
     t=ms+300000+5000*i
     reading=frame(i,node=2)
     packet=dict({k:reading[k] for k in F},ts_epoch_ms=t-604800000,received=t,topic_asset=a)
     self.assertEqual(app.ingest(packet,None),'stored')
     if i>=8 and ((i-8)%7==0 or i==59):
      records['Records'][0]['dynamodb']['Keys']['ts_epoch_ms']['N']=str(t)
      app.aggregate(records,None)
      app.predict(records,None)
    calibrated=app.latest(a)
    self.assertTrue(calibrated['trained'],calibrated.get('reason'))
    self.assertEqual(len(calibrated['curve']),4)
    self.assertEqual(calibrated['observed_ms'],t)
    self.assertEqual(json.loads(broker.publish.call_args.kwargs['payload'])['components'],calibrated['components'])
  db.create_table(TableName='clients',KeySchema=[dict(AttributeName='id',KeyType='HASH')],AttributeDefinitions=[dict(AttributeName='id',AttributeType='S')],BillingMode='PAY_PER_REQUEST')
  os.environ.update(Clients='clients',Signing=os.urandom(16).hex(),WsHttp='https://socket.invalid')
  ws=dict(requestContext=dict(routeKey='$connect',connectionId='test'))
  self.assertEqual(app.socket(ws,None)['statusCode'],403)
  now=str(int(time.time()))
  ws['queryStringParameters']=dict(t=now,sig=app.hmac.new(os.environ['Signing'].encode(),now.encode(),'sha256').hexdigest())
  self.assertEqual(app.socket(ws,None)['statusCode'],200)
  with patch.object(boto3,'client',return_value=broker):app.push(records,None)
  self.assertEqual(broker.post_to_connection.call_args.kwargs['ConnectionId'],'test')
  ws['requestContext']['routeKey']='$disconnect';app.socket(ws,None)
  self.assertEqual(db.Table('clients').scan()['Count'],0)
  Path('build').mkdir(exist_ok=True)
  Path('build/fixture.json').write_text(json.dumps(status))
if __name__=='__main__':unittest.main()
