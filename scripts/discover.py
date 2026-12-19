import boto3,json,os
from pathlib import Path
region=os.getenv('AWS_DEFAULT_REGION','ap-southeast-2')
stack=boto3.client('cloudformation',region_name=region).describe_stacks(StackName='hicore-rig-v2')['Stacks'][0]
out={v['OutputKey']:v['OutputValue'] for v in stack['Outputs'] if v['OutputKey'] not in ('Access','Signing','ApiSecret')}
out.update(Region=region,StackArn=stack['StackId'],Account=stack['StackId'].split(':')[4])
for k,v in out.items():
 if k.endswith('ErrorsArn') and not v.startswith('arn:'):out[k]=f"arn:aws:cloudwatch:{region}:{out['Account']}:alarm:{v}"
iot=boto3.client('iot',region_name=region)
for n in range(1,6):
 arns=iot.list_thing_principals(thingName=out[f'Node{n}'])['principals']
 if len(arns)!=1:raise ValueError('Expected one principal for each node')
 out[f'Cert{n}Arn']=arns[0]
Path('cloud-config.json').write_text(json.dumps(out,indent=2))
public=dict(HICORE_CLOUD_URL=out['ApiUrl'],HICORE_WS_URL=out['WsUrl'],HICORE_REGION=region,HICORE_MACHINE_IDS=','.join(out[f'Node{i}'] for i in range(1,6)),HICORE_LIVE=out['Live'],HICORE_HISTORY=out['History'],HICORE_PRED=out['Pred'],HICORE_FEATURES=out['Features'],HICORE_API_ID=out['Rest'],AWS_ROLE_ARN=out.get('DashboardRoleArn',''))
Path('.env.example').write_text(''.join(k+'='+v+'\n' for k,v in {**out,**public}.items())+'HICORE_CLOUD_TOKEN=\nHICORE_WS_SIGNING=\nORIGIN=https://hicore.vercel.app\nALERT_EMAIL=\n')
