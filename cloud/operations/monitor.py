import os, json, time, boto3, datetime
from botocore.exceptions import ClientError
table=boto3.resource('dynamodb').Table(os.environ['TABLE'])
cw=boto3.client('cloudwatch')
sq=boto3.client('sqs')
queue=os.environ['QUEUE']
names=json.loads(os.environ['ALARMS'])
def archive():
    # Copy once. Do not acknowledge work until it has been resolved.
    remaining=int(sq.get_queue_attributes(QueueUrl=queue,AttributeNames=['ApproximateNumberOfMessages'])['Attributes']['ApproximateNumberOfMessages'])
    if remaining:
        for _ in range(min(12,1+remaining//10)):
            batch=sq.receive_message(QueueUrl=queue,MaxNumberOfMessages=10,VisibilityTimeout=60,WaitTimeSeconds=1,MessageSystemAttributeNames=['SentTimestamp']).get('Messages',[])
            if not batch:break
            for m in batch:
                body=m['Body']
                try: d=json.loads(body)
                except ValueError: d={}
                if not isinstance(d,dict): d={}
                ctx=d.get('requestContext',{})
                info=d.get('DDBStreamBatchInfo',{})
                kind='prediction' if ctx.get('functionArn','').split(':function:')[-1].split(':')[0]==os.environ['PREDICT'] and info.get('streamArn')==os.environ['STREAM'] else 'other'
                key={'pk':'archive','sk':m['MessageId']}
                try:
                    table.put_item(Item=dict(key,body=body,kind=kind,sent=int(m['Attributes']['SentTimestamp']),records=int(info.get('batchSize',1)),resolution='open'),ConditionExpression='attribute_not_exists(pk)')
                except ClientError as e:
                    if e.response['Error']['Code']!='ConditionalCheckFailedException': raise
                    original=table.get_item(Key=key,ConsistentRead=True)['Item']
                    if original['body']==body and original['resolution'] in ('recovered','quarantined'):
                        sq.delete_message(QueueUrl=queue,ReceiptHandle=m['ReceiptHandle'])
    counts={'open':0,'recovered':0,'quarantined':0}
    kwargs=dict(KeyConditionExpression='pk=:p',ExpressionAttributeValues={':p':'archive'},ProjectionExpression='resolution',ConsistentRead=True)
    while True:
        page=table.query(**kwargs)
        for i in page['Items']:counts[i['resolution']]+=1
        if 'LastEvaluatedKey' not in page:break
        kwargs['ExclusiveStartKey']=page['LastEvaluatedKey']
    return counts
def handler(event,context):
    moment=int(time.time()*1000)
    if 'Records' in event:
        if not all(r.get('Sns',{}).get('TopicArn')==os.environ['TOPIC'] for r in event['Records']):raise ValueError('unexpected source')
        table.update_item(Key={'pk':'ui','sk':'lastPush'},UpdateExpression='SET received=:n',ExpressionAttributeValues={':n':moment})
    states=cw.describe_alarms(AlarmNames=list(names))['MetricAlarms']
    entries=[dict(id=names[a['AlarmName']],state=a['StateValue'],changed=int(a['StateUpdatedTimestamp'].timestamp()*1000)) for a in states if a['AlarmName'] in names]
    if len(entries)!=len(names):raise RuntimeError('missing alarm')
    def snapshot(k,**data):
        try: table.put_item(Item=dict(pk='ui',sk=k,checked=moment,**data),ConditionExpression='attribute_not_exists(pk) OR checked < :m',ExpressionAttributeValues={':m':moment})
        except ClientError as e:
            if e.response['Error']['Code']!='ConditionalCheckFailedException':raise
    snapshot('alarms',entries=entries)
    if 'Records' not in event:
        counts=archive()
        snapshot('queue',**counts)
        return counts
    return {'states':len(entries)}
