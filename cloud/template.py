import json
ref=lambda n:{'Ref':n}
attr=lambda n,k='Arn':{'Fn::GetAtt':[n,k]}
sub=lambda v:{'Fn::Sub':v}
res={};outs={}
def add(id,kind,**kw):
 res[id]=dict(Type='AWS::'+kind,Properties=kw)
def export(k,v):outs[k]=dict(Value=v)
def grant(act,*arn):return dict(Effect='Allow',Action=act.split(),Resource=list(arn))
def param(**kwargs):return dict(Type='String',**kwargs)
params=dict(Endpoint=param(),Origin=param(),Signing=param(NoEcho=True),Email=param())
for k,name in [('Live','live_readings'),('History','history_readings'),('Pred','predictions'),('Clients','connections')]:
 keys=[('id','S')] if k=='Clients' else [('asset_id','S'),('ts_epoch_ms','N')]
 opt=dict(TimeToLiveSpecification=dict(AttributeName='expires',Enabled=True)) if k in ['Clients','Live'] else {}
 if k in ['History','Live','Pred']:opt.update(StreamSpecification=dict(StreamViewType='KEYS_ONLY'))
 add(k,'DynamoDB::Table',TableName=sub('${AWS::StackName}-'+name),BillingMode='PAY_PER_REQUEST',AttributeDefinitions=[dict(AttributeName=x,AttributeType=t) for x,t in keys],KeySchema=[dict(AttributeName=x,KeyType=y) for (x,_),y in zip(keys,['HASH','RANGE'])],**opt)
 export(k,ref(k));export(k+'Arn',attr(k))
add('Dead','SQS::Queue',MessageRetentionPeriod=1209600)
# System alarms are delivered to the dashboard monitor. Budget settings are separate.
add('Notify','SNS::Topic')
add('AlertDelivery','SNS::TopicPolicy',Topics=[ref('Notify')],PolicyDocument=dict(Version='2012-10-17',Statement=[
 dict(Sid='DashboardAlarms',Effect='Allow',Principal=dict(Service='cloudwatch.amazonaws.com'),Action='sns:Publish',Resource=ref('Notify'),
      Condition={'StringEquals':{'aws:SourceAccount':ref('AWS::AccountId')},'ArnLike':{'aws:SourceArn':sub('arn:${AWS::Partition}:cloudwatch:${AWS::Region}:${AWS::AccountId}:alarm:${AWS::StackName}-*')}}),
 dict(Sid='BudgetService',Effect='Allow',Principal=dict(Service='budgets.amazonaws.com'),Action='sns:Publish',Resource=ref('Notify'),
      Condition={'StringEquals':{'aws:SourceAccount':ref('AWS::AccountId')}})]))
add('Budget','Budgets::Budget',Budget=dict(BudgetType='COST',TimeUnit='MONTHLY',BudgetLimit=dict(Amount=40,Unit='USD')),NotificationsWithSubscribers=[dict(Notification=dict(NotificationType='ACTUAL',ComparisonOperator='GREATER_THAN',Threshold=80),Subscribers=[dict(SubscriptionType='EMAIL',Address=ref('Email'))])])
add('Rest','Serverless::Api',StageName='prod',Auth=dict(ApiKeyRequired=True,AddApiKeyRequiredToCorsPreflight=False),Cors=dict(AllowOrigin=sub("'${Origin}'"),AllowMethods="'GET,OPTIONS'",AllowHeaders="'Content-Type,X-Api-Key'"))
add('Access','ApiGateway::ApiKey',Enabled=True)
add('Plan','ApiGateway::UsagePlan',ApiStages=[dict(ApiId=ref('Rest'),Stage='prod')],Throttle=dict(RateLimit=20,BurstLimit=40))
res['Plan']['DependsOn']='RestprodStage'
add('Bind','ApiGateway::UsagePlanKey',KeyId=ref('Access'),KeyType='API_KEY',UsagePlanId=ref('Plan'))
add('Ws','ApiGatewayV2::Api',Name=ref('AWS::StackName'),ProtocolType='WEBSOCKET',RouteSelectionExpression='$request.body.action')
ws='${Ws}.execute-api.${AWS::Region}.amazonaws.com/prod'
def stream(k,delay):
 return dict(Type='DynamoDB',Properties=dict(Stream=attr(k,'StreamArn'),StartingPosition='LATEST',BatchSize=100,MaximumBatchingWindowInSeconds=delay,MaximumRetryAttempts=3,DestinationConfig=dict(OnFailure=dict(Type='SQS',Destination=attr('Dead')))))
def fn(id,handler,vars,policies,events={},image=False):
 env={k:ref(k) for k in vars.split()}
 if id=='Push':env['WsHttp']=sub('https://'+ws)
 props=dict(PackageType='Image',ImageConfig=dict(Command=['cloud.lambdas.app.predict'])) if image else dict(CodeUri='build/runtime',Runtime='python3.12',Handler='cloud.lambdas.app.'+handler)
 add(id,'Serverless::Function',Timeout=45 if image else 15,MemorySize=1024 if image else 256,Environment=dict(Variables=env),Events=events,Policies=[dict(Statement=policies)],**props)
 if image:res[id]['Metadata']=dict(DockerContext='build/runtime',Dockerfile='Dockerfile',DockerTag='forecast')
 add(id+'Logs','Logs::LogGroup',LogGroupName=sub('/aws/lambda/${'+id+'}'),RetentionInDays=14)
 export(id+'Arn',attr(id))
def alarm(k,namespace,metric,dimension,val):
 add(k,'CloudWatch::Alarm',Namespace='AWS/'+namespace,MetricName=metric,Dimensions=[dict(Name=dimension,Value=val)],Statistic='Maximum',Period=300,EvaluationPeriods=1,Threshold=1,ComparisonOperator='GreaterThanOrEqualToThreshold',TreatMissingData='notBreaching',AlarmActions=[ref('Notify')])
dlq=grant('sqs:SendMessage',attr('Dead'))
fn('Ingest','ingest','Live History Dead',[grant('dynamodb:PutItem',attr('Live'),attr('History')),grant('dynamodb:Query',attr('History')),dlq])
fn('Predict','predict','History Pred Endpoint',[grant('dynamodb:Query',attr('History')),grant('dynamodb:PutItem',attr('Pred')),grant('iot:Publish',sub('arn:aws:iot:${AWS::Region}:${AWS::AccountId}:topic/hicore/*/alerts')),dlq],dict(Window=stream('History',30)),True)
fn('Read','api','Live History Pred Origin',[grant('dynamodb:Query dynamodb:GetItem',*[attr(k) for k in ['Live','History','Pred']])],dict(Get=dict(Type='Api',Properties=dict(RestApiId=ref('Rest'),Path='/{route}',Method='get'))))
fn('Socket','socket','Clients Signing Origin',[grant('dynamodb:PutItem dynamodb:DeleteItem',attr('Clients'))])
fn('Push','push','Clients',[grant('dynamodb:Scan dynamodb:DeleteItem',attr('Clients')),grant('execute-api:ManageConnections',sub('arn:aws:execute-api:${AWS::Region}:${AWS::AccountId}:${Ws}/prod/POST/@connections/*')),dlq],dict(LiveUpdates=stream('Live',2),Forecast=stream('Pred',1)))
for k in ['Ingest','Predict','Read','Socket','Push']:alarm(k+'Errors','Lambda','Errors','FunctionName',ref(k))
alarm('Rejected','SQS','ApproximateNumberOfMessagesVisible','QueueName',attr('Dead','QueueName'))
add('Integration','ApiGatewayV2::Integration',ApiId=ref('Ws'),IntegrationType='AWS_PROXY',IntegrationUri=sub('arn:aws:apigateway:${AWS::Region}:lambda:path/2015-03-31/functions/${Socket.Arn}/invocations'))
for route in ['connect','disconnect']:add(route.title(),'ApiGatewayV2::Route',ApiId=ref('Ws'),RouteKey='$'+route,Target=sub('integrations/${Integration}'))
add('Stage','ApiGatewayV2::Stage',ApiId=ref('Ws'),StageName='prod',AutoDeploy=True)
add('SocketInvoke','Lambda::Permission',Action='lambda:InvokeFunction',FunctionName=ref('Socket'),Principal='apigateway.amazonaws.com',SourceArn=sub('arn:aws:execute-api:${AWS::Region}:${AWS::AccountId}:${Ws}/*'))
add('Rule','IoT::TopicRule',TopicRulePayload=dict(Sql="SELECT *, topic(2) AS topic_asset, timestamp() AS received FROM 'hicore/+/telemetry'",AwsIotSqlVersion='2016-03-23',RuleDisabled=False,Actions=[{'Lambda':dict(FunctionArn=attr('Ingest'))}]))
add('Invoke','Lambda::Permission',Action='lambda:InvokeFunction',FunctionName=ref('Ingest'),Principal='iot.amazonaws.com',SourceArn=attr('Rule'),SourceAccount=ref('AWS::AccountId'))
for i in range(1,6):
 a='hicore-node-'+str(i);k='Node'+str(i);prefix='arn:aws:iot:${AWS::Region}:${AWS::AccountId}:'
 add(k,'IoT::Thing',ThingName=a)
 def topics(kind,names):return [sub(prefix+kind+'/hicore/'+a+'/'+t) for t in names.split()]
 add(k+'Policy','IoT::Policy',PolicyDocument=dict(Version='2012-10-17',Statement=[grant('iot:Connect',sub(prefix+'client/'+a)),grant('iot:Publish',*topics('topic','telemetry status')),grant('iot:Subscribe',*topics('topicfilter','alerts cmd')),grant('iot:Receive',*topics('topic','alerts cmd'))]))
 export(k,ref(k));export(k+'Policy',ref(k+'Policy'))
for k in ['Access','Rest','Ws','Endpoint']:export(k,ref(k))
for k in ['Notify','Dead','Rule']:export(k+'Arn',ref(k) if k=='Notify' else attr(k))
export('ApiUrl',sub('https://${Rest}.execute-api.${AWS::Region}.amazonaws.com/prod'));export('WsUrl',sub('wss://'+ws))
for name,resource in list(res.items()):
 if resource['Type']=='AWS::IoT::Thing':export(name+'Arn',sub('arn:aws:iot:${AWS::Region}:${AWS::AccountId}:thing/${'+name+'}'))
 if resource['Type']=='AWS::IoT::Policy':export(name+'Arn',sub('arn:aws:iot:${AWS::Region}:${AWS::AccountId}:policy/${'+name+'}'))
 if resource['Type']=='AWS::Serverless::Function':export(name+'RoleArn',attr(name+'Role'))
 if resource['Type']=='AWS::CloudWatch::Alarm':export(name+'Arn',attr(name))
 if resource['Type']=='AWS::Logs::LogGroup':export(name+'Arn',attr(name))
for k in ['History','Pred','Live']:export(k+'StreamArn',attr(k,'StreamArn'))
from upgrade import upgrade
json.dump(upgrade(dict(Transform='AWS::Serverless-2016-10-31',Parameters=params,Resources=res,Outputs=outs)),open('template.json','w'),indent=2)
