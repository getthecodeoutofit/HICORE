from simulator.physics import *
from unittest.mock import patch
from moto import mock_aws
import unittest,boto3,os,time
class Tests(unittest.TestCase):
 def test_profiles(self):
  x=Rig('hicore-node-2',cases[0]).row(1200,100000,1)
  self.assertAlmostEqual(x['flow_lpm'],x[R[1]]*2,4)
  self.assertEqual(x['profile_hash'],HASH)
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
  a='hicore-node-2';rig=Rig(a,cases[1]);ms=int(time.time()*1000)-30000
  for i in range(31):
   e=dict(rig.row(1800+i*10,ms+1000*i,i),topic_asset=a,received=ms+1000*i)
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
  self.assertEqual(len(status['prediction']['curve']),4)
  self.assertEqual(len(app.rows('Features',a)),1)
  self.assertEqual(len(app.rows('Pred',a)),1)
  self.assertEqual(len(status['history']),31)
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
