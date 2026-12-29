import boto3,os,time,hmac,logging
from functools import lru_cache
from decimal import Decimal
from boto3.dynamodb.conditions import Key
from boto3.dynamodb.types import TypeSerializer
from botocore.exceptions import ClientError
from cloud.lambdas.clean import *
env=os.environ
db=boto3.resource('dynamodb')
# Reuse connections. A new client for every reading costs more time than the forecast.
@lru_cache(maxsize=None)
def client(name,**kwargs):return boto3.client(name,**kwargs)
def table(k):return db.Table(env[k])
def native(obj):return json.loads(json.dumps(obj,default=lambda v:int(v) if v%1==0 else float(v)))
def item(obj):return json.loads(json.dumps(obj,allow_nan=False),parse_float=Decimal)
def rows(k,a,n=31,before=2**53):
 opts=dict(KeyConditionExpression=Key('asset_id').eq(a)&Key('ts_epoch_ms').between(1,before),ScanIndexForward=False,Limit=n,ConsistentRead=True)
 page=table(k).query(**opts)
 values=page['Items']
 while k=='Features' and len(values)<n and 'LastEvaluatedKey' in page:
  opts.update(ExclusiveStartKey=page['LastEvaluatedKey'],Limit=n-len(values))
  page=table(k).query(**opts)
  values.extend(page['Items'])
 return native(values[::-1])
def reject(event,reason):
 logging.error('Rejected %s',reason)
 client('sqs').send_message(QueueUrl=env['Dead'],MessageBody=json.dumps(dict(reason=reason,event=event))[:120000])
def ingest(e,ctx):
 try:
  if e['topic_asset'] not in assets:raise ValueError('topic')
  limit=e.get('ts_epoch_ms')
  if type(limit)!=int:raise ValueError('ts_epoch_ms')
  from cloud.lambdas.seven import pc_clock
  before=e['received']-1 if pc_clock(e) or abs(limit-e['received'])>300000 else limit-1
  d=clean(e,rows('History',e['topic_asset'],21,max(1,before)))
 except (ValueError,TypeError,KeyError,OverflowError) as exc:
  reject(e,str(exc));return 'rejected'
 history=d
 if d['asset_id']==assets[0] and d['fw_version'] in V12:
  # Keep bounded bench evidence in the existing history-only original field.
  extra={k:e[k] for k in ('bench_original','bench_inputs','physical_ok_mask','input_mode','simulation_only','bench_only','filter_dp_source','pump_dp_source') if k in e}
  try:
   if len(json.dumps(extra,allow_nan=False))<=2600:history=dict(d,original=extra)
  except (ValueError,TypeError):pass
 writes=[]
 for k,data in [('History',history),('Live',dict(d,expires=e['received']//1000+86400))]:
  writes.append({'Put':dict(TableName=env[k],Item={key:TypeSerializer().serialize(val) for key,val in item(data).items()},ConditionExpression='attribute_not_exists(asset_id)')})
 if 'device_ms' in d:
  writes.append({'Put':dict(TableName=env['Live'],Item={'asset_id':{'S':'dedup#'+d['asset_id']+'#'+str(d['seq'])},'ts_epoch_ms':{'N':str(d['device_ms'])},'expires':{'N':str(e['received']//1000+86400)}},ConditionExpression='attribute_not_exists(asset_id)')})
 try:client('dynamodb').transact_write_items(TransactItems=writes)
 except ClientError as ex:
  if any(x.get('Code')=='ConditionalCheckFailed' for x in ex.response.get('CancellationReasons',[])):return 'duplicate'
  raise
 return 'stored'
def changed(event):
 return {r['dynamodb']['Keys']['asset_id']['S'] for r in event['Records'] if r['eventName'] in ('INSERT','MODIFY') and r['dynamodb']['Keys']['asset_id']['S'] in assets}
def aggregate(e,ctx):
 from cloud.lambdas.aggregate import summarize
 keys={(r['dynamodb']['Keys']['asset_id']['S'],int(r['dynamodb']['Keys']['ts_epoch_ms']['N'])//300000*300000) for r in e['Records'] if r['eventName']=='INSERT'}
 for a,t in sorted(keys):
  opts=dict(KeyConditionExpression=Key('asset_id').eq(a)&Key('ts_epoch_ms').between(t,t+299999),ConsistentRead=True)
  values=[]
  while True:
   res=table('History').query(**opts);values.extend(native(res['Items']))
   if 'LastEvaluatedKey' not in res:break
   opts['ExclusiveStartKey']=res['LastEvaluatedKey']
  f=summarize(values)
  if not f:continue
  try:table('Features').put_item(Item=item(f),ConditionExpression='attribute_not_exists(#n) OR #n < :n',ExpressionAttributeNames={'#n':'count'},ExpressionAttributeValues={':n':f['count']})
  except ClientError as err:
   if err.response['Error']['Code']!='ConditionalCheckFailedException':raise
def score_asset(a):
 from hydraulic.adaptive import live_forecast
 pred=table('Pred')
 key=dict(asset_id='calibration#'+a,ts_epoch_ms=0)
 for attempt in range(3):
  old=native(pred.get_item(Key=key,ConsistentRead=True).get('Item',{}))
  batch=rows('Features',a,3)
  if not batch or 'window7' not in batch[-1]:return
  state,result=live_forecast(batch,env.get('HICORE_MODEL_PATH','/var/task/hydraulic/weights'),old.get('state'))
  if result is None:return
  ts=result['ts_epoch_ms']
  def put(row,condition,**kwargs):
   return {'Put':dict(TableName=env['Pred'],Item={k:TypeSerializer().serialize(v) for k,v in item(row).items()},
                      ConditionExpression=condition,**kwargs)}
  guard='attribute_not_exists(asset_id)'
  values={}
  if old:
   guard='observed_ms = :old'
   values=dict(ExpressionAttributeValues={':old':{'N':str(old['observed_ms'])}})
  writes=[put(dict(key,state=state,observed_ms=ts),guard,**values),
          put(result,'attribute_not_exists(asset_id)'),
          put(dict(result,ts_epoch_ms=0),'attribute_not_exists(observed_ms) OR observed_ms < :ts',
              ExpressionAttributeValues={':ts':{'N':str(ts)}})]
  try:
   # Use the low-level client. Resource transformations would re-encode the attributes.
   client('dynamodb').transact_write_items(TransactItems=writes)
  except ClientError as ex:
   reasons=ex.response.get('CancellationReasons',[])
   if any(r.get('Code') in ('ConditionalCheckFailed','TransactionConflict') for r in reasons):
    if len(reasons)>1 and any(r.get('Code')=='ConditionalCheckFailed' for r in reasons[1:]):return
    continue
   raise
  return batch[-1],result
 raise RuntimeError('Concurrent updates to live calibration')


def predict(e,ctx):
 for a in changed(e):
  scored=score_asset(a)
  if not scored:continue
  last,result=scored
  ts=result['ts_epoch_ms']
  # Calibrated advisories cannot downgrade measured alerts on any node.
  severity = ['healthy','warning','critical']
  measured = last.get('measured_status','warning')
  sensor = result.get('evidence',{}).get('kind') == 'sensor_check'
  status = max(measured,result['status'],'warning' if sensor else 'healthy',key=severity.index)
  alert=dict(profile_hash=HASH,status=status,components=result['components'],ts_epoch_ms=ts,
             evidence=dict(measured=measured,forecast=result['status'],sensor_check=sensor,
                           field_validated=False))
  if 'health_score' in result:alert['health_score']=result['health_score']
  client('iot-data',endpoint_url='https://'+env['Endpoint']).publish(topic='hicore/'+a+'/alerts',qos=1,payload=json.dumps(alert).encode())
def latest(a):
 x=table('Pred').get_item(Key=dict(asset_id=a,ts_epoch_ms=0),ConsistentRead=True).get('Item')
 return native(x) if x else None
def current_rows(a,observed=0):
 # A concurrent write can leave an empty first page. Never promote an archived reading.
 for attempt in range(2):
  live=rows('Live',a,1)
  if live and live[-1]['ts_epoch_ms']>=observed:break
 return [r for r in live if r['expires']>time.time()]
def bundle(a,n):
 prediction=latest(a)
 live=current_rows(a,(prediction or {}).get('observed_ms',0))
 if not live and not n:n=1
 return dict(asset_id=a,live=live[-1] if live else None,history=rows('History',a,n) if n else [],prediction=prediction)
def reply(body,code=200):
 return dict(statusCode=code,headers={'Access-Control-Allow-Origin':env['Origin'],'Content-Type':'application/json'},body=json.dumps(body))
def api(e,ctx):
 path=e['path'].split('/')[-1];q=e.get('queryStringParameters') or {};a=q.get('asset',assets[0])
 if a not in assets:return reply({},400)
 if path=='assets':return reply(assets)
 if path=='thresholds':return reply(dict(thresholds=T,spec=S,profile_hash=HASH))
 if path=='fleet':return reply([bundle(k,0) for k in assets])
 if path=='status':return reply(bundle(a,90))
 if path=='live':return reply(current_rows(a))
 if path in ['history','predictions']:
  return reply(rows(dict(live='Live',history='History',predictions='Pred')[path],a,1 if path=='live' else 120,int(q.get('before',2**53))))
 return reply({},404)
def socket(e,ctx):
 rc=e['requestContext'];cid=rc['connectionId']
 if rc['routeKey']=='$disconnect':table('Clients').delete_item(Key={'id':cid})
 else:
  q=e.get('queryStringParameters') or {};t=q.get('t','')
  if not t.isdecimal() or abs(time.time()-int(t))>60 or not hmac.compare_digest(hmac.new(env['Signing'].encode(),t.encode(),'sha256').hexdigest(),q.get('sig','')):return reply({},403)
  table('Clients').put_item(Item={'id':cid,'expires':int(time.time())+7300})
 return reply({})
def push(e,ctx):
 ids=changed(e)
 if not ids:return
 ws=client('apigatewaymanagementapi',endpoint_url=env['WsHttp'])
 for row in table('Clients').scan()['Items']:
  try:ws.post_to_connection(ConnectionId=row['id'],Data=json.dumps(sorted(ids)).encode())
  except ws.exceptions.GoneException:table('Clients').delete_item(Key={'id':row['id']})
