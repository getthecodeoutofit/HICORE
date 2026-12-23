def upgrade(t,revision=None):
 import copy
 r=t['Resources']
 def att(k,a='Arn'):return {'Fn::GetAtt':[k,a]}
 def ref(k):return {'Ref':k}
 def allow(ops,*ids):return {'Effect':'Allow','Action':ops.split(),'Resource':[att(k) for k in ids]}
 feature=r['Features']=copy.deepcopy(r['History'])
 feature['Properties']['TableName']={'Fn::Sub':'${AWS::StackName}-features_5min'}
 for k in ['History','Pred','Features']:
  r[k].update(DeletionPolicy='Retain',UpdateReplacePolicy='Retain')
  r[k]['Properties']['DeletionProtectionEnabled']=True
 pred=r['Predict']['Properties']
 agg=r['Aggregate']=copy.deepcopy(r['Ingest'])
 f=agg['Properties']
 f.update(Timeout=60,MemorySize=512,Handler='cloud.lambdas.app.aggregate',Environment={'Variables':{k:ref(k) for k in ['Features','History']}},Policies=[{'Statement':[allow('dynamodb:Query','History'),allow('dynamodb:PutItem','Features'),allow('sqs:SendMessage','Dead')]}],Events=copy.deepcopy(pred['Events']))
 # Both stages must fit the UI's 15-second alignment budget.
 f['Events']['Window']['Properties']['MaximumBatchingWindowInSeconds']=4
 pred['Events']['Window']['Properties'].update(Stream=att('Features','StreamArn'),MaximumBatchingWindowInSeconds=2,MaximumRetryAttempts=8,BisectBatchOnFunctionError=True)
 pred['Environment']['Variables'].pop('History',None)
 pred['Environment']['Variables']['Features']=ref('Features')
 pred['Policies'][0]['Statement'][0]=allow('dynamodb:Query','Features')
 pred['Policies'][0]['Statement'].append(calibration_read(att('Pred')))
 for suffix in ['Logs','Errors']:
  d=r['Aggregate'+suffix]=copy.deepcopy(r['Ingest'+suffix])
  if suffix=='Logs':d['Properties']['LogGroupName']={'Fn::Sub':'/aws/lambda/${Aggregate}'}
  else:d['Properties']['Dimensions'][0]['Value']=ref('Aggregate')
 if revision:
  for k in ['Ingest','Aggregate','Read','Push','Socket']:
   p=r[k]['Properties']
   p['CodeUri']=p['CodeUri'].rsplit('/',1)[0]+'/'+revision+'.zip'
  pred['ImageUri']=pred['ImageUri'].rsplit(':',1)[0]+':'+revision
 for key,val in [('Features',ref('Features')),('FeaturesArn',att('Features')),('FeaturesStreamArn',att('Features','StreamArn')),('AggregateArn',att('Aggregate')),('AggregateLogsArn',att('AggregateLogs')),('AggregateErrorsArn',att('AggregateErrors')),('AggregateRoleArn',att('AggregateRole'))]:t['Outputs'][key]={'Value':val}
 return t



def calibration_read(arn):
 return {'Effect':'Allow','Resource':arn,'Action':'dynamodb:GetItem','Condition':{
  'ForAllValues:StringEquals':{'dynamodb:LeadingKeys':['calibration#hicore-node-'+str(i) for i in range(1,6)]},
  'Null':{'dynamodb:LeadingKeys':'false'}}}
