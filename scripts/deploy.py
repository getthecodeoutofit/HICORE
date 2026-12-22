from pathlib import Path
import os,sys,boto3,json,subprocess,secrets,shutil,urllib.request
from botocore.exceptions import ClientError
os.umask(0o077)
def run(*args,data=None):
 subprocess.run(args,input=data,text=True,check=True)
region=boto3.Session().region_name or 'ap-southeast-2'
os.environ['AWS_DEFAULT_REGION']=region
account=boto3.client('sts').get_caller_identity()['Account']
cf=boto3.client('cloudformation');iot=boto3.client('iot');stack='hicore-rig-v2'
vault=Path('certs')/account/region
vault.mkdir(exist_ok=True,parents=True)
def state():
 try:return cf.describe_stacks(StackName=stack)['Stacks'][0]
 except ClientError as e:
  if 'does not exist' in str(e):return None
  raise
def cert(a,policy,delete=False):
 d=vault/a;d.mkdir(exist_ok=True)
 arnfile=d/'arn'
 if not arnfile.exists():
  if delete:return
  if iot.list_thing_principals(thingName=a)['principals']:raise RuntimeError('Restore private material for '+a)
  obj=iot.create_keys_and_certificate(setAsActive=False)
  (d/'private.key').write_text(obj['keyPair']['PrivateKey'])
  (d/'cert.pem').write_text(obj['certificatePem'])
  arnfile.write_text(obj['certificateArn'])
 arn=arnfile.read_text();cid=arn.split('/')[-1]
 if delete:
  if arn in iot.list_thing_principals(thingName=a)['principals']:iot.detach_thing_principal(thingName=a,principal=arn)
  if policy in [p['policyName'] for p in iot.list_attached_policies(target=arn)['policies']]:iot.detach_policy(policyName=policy,target=arn)
  iot.update_certificate(certificateId=cid,newStatus='INACTIVE')
  iot.delete_certificate(certificateId=cid);arnfile.unlink();return
 iot.attach_policy(policyName=policy,target=arn);iot.attach_thing_principal(thingName=a,principal=arn)
 iot.update_certificate(certificateId=cid,newStatus='ACTIVE')
 link=Path('certs')/a
 if link.is_symlink():link.unlink()
 link.symlink_to(d.resolve(),target_is_directory=True)
 return arn
def outputs(s):return {x['OutputKey']:x['OutputValue'] for x in s['Outputs']}
if 'destroy' in sys.argv:
 s=state()
 if s:
  out=outputs(s)
  for i in range(1,6):
   a=out[f'Node{i}']
   arns=iot.list_thing_principals(thingName=a)['principals']
   if not arns:continue
   if len(arns)>1:raise ValueError('Multiple certificates, check ownership')
   cid=arns[0].split('/')[-1];directory=vault/a;directory.mkdir(exist_ok=True)
   if not (directory/'arn').exists():
    if json.loads(Path('cloud-config.json').read_text()).get(f'Cert{i}Arn')!=arns[0]:raise ValueError('Unrecognized certificate')
    (directory/'arn').write_text(arns[0])
   cert(a,out[f'Node{i}Policy'],True)
   if 'DashboardRoleArn' in out:
    ssm=boto3.client('ssm')
    try:ssm.delete_parameter(Name=f'/hicore/rig-v2/devices/{a}/{cid}')
    except ssm.exceptions.ParameterNotFound:pass
  run('sam','delete','--stack-name',stack,'--region',region,'--no-prompts')
 sys.exit()
existing=state()
managed=bool(existing and 'DashboardRoleArn' in outputs(existing))
email=os.environ.get('ALERT_EMAIL','');origin=os.environ.get('ORIGIN','https://hicore.vercel.app')
endpoint=iot.describe_endpoint(endpointType='iot:Data-ATS')['endpointAddress']
sign=vault/'sign'
if not managed and not sign.exists():sign.write_text(secrets.token_hex(32))
if not (Path('.vercel/project.json').exists() or Path('frontend/.vercel/project.json').exists() or (os.environ.get('VERCEL_PROJECT_ID') and os.environ.get('VERCEL_ORG_ID'))):
 raise RuntimeError('Link the existing dashboard first with (cd frontend && vercel link)')
for tool in ['vercel','sam','docker','pio','cfn-lint','node']:
 if not shutil.which(tool):raise RuntimeError('Missing tool '+tool)
run('vercel','whoami')
run('docker','info','--format','{{.ServerVersion}}')
run('python','-m','scripts.configure')
run('node','tests/proxy.mjs')
run('python','-m','ml.validate_datasets')
run('python','-m','unittest','tests.test_system','tests.leakage')
run('python','cloud/template.py')
run('cfn-lint','template.json')
run('pio','run')
if managed:
 from scripts.release import deploy
 deploy(cf,stack,region,account)
else:
 if not email:raise ValueError('Set ALERT_EMAIL')
 stage=Path('build/runtime')
 if stage.exists():shutil.rmtree(stage)
 for name in ['config','cloud','ml']:
  for p in Path(name).rglob('*'):
   if p.is_file() and p.suffix in ('.onnx','.json','.py') and (name!='ml' or p.name in ('__init__.py','infer.py','features.py','trend.py') or p.parent==Path('ml/models/active') and (p.name=='metadata.json' or p.suffix=='.onnx')):
    (stage/p).parent.mkdir(exist_ok=True,parents=True);shutil.copy(p,stage/p)
 from scripts.release import stage_predictor
 stage_predictor(stage)
 shutil.copy('cloud/Dockerfile',stage)
 run('sam','build','-t','template.json','--build-dir','.aws-sam/build')
 run('sam','deploy','--stack-name',stack,'--region',region,'--resolve-s3','--resolve-image-repos','--capabilities','CAPABILITY_IAM','--no-fail-on-empty-changeset','--no-confirm-changeset','--parameter-overrides','Origin='+origin,'Email='+email,'Endpoint='+endpoint,'Signing='+sign.read_text())
s=state();out=outputs(s);out.update(Account=account,Region=region,StackArn=s['StackId'])
for k,v in out.items():
 if k.endswith('ErrorsArn') and not v.startswith('arn:'):out[k]=f'arn:aws:cloudwatch:{region}:{account}:alarm:{v}'
for i in range(1,6):
 a=out[f'Node{i}']
 arns=iot.list_thing_principals(thingName=a)['principals']
 out[f'Cert{i}Arn']=arns[0] if managed and len(arns)==1 else cert(a,out[f'Node{i}Policy'])
Path('certs/root.pem').write_bytes(urllib.request.urlopen('https://www.amazontrust.com/repository/AmazonRootCA1.pem',timeout=20).read())
Path('cloud-config.json').write_text(json.dumps(out,indent=2))
public=dict(HICORE_CLOUD_URL=out['ApiUrl'],HICORE_WS_URL=out['WsUrl'],HICORE_REGION=region,HICORE_MACHINE_IDS=','.join(out[f'Node{i}'] for i in range(1,6)),HICORE_FEATURES=out['Features'],HICORE_LIVE=out['Live'],HICORE_HISTORY=out['History'],HICORE_PRED=out['Pred'],HICORE_API_ID=out['Rest'])
if managed:public['AWS_ROLE_ARN']=out['DashboardRoleArn']
Path('.env.example').write_text(''.join(k+'='+v+'\n' for k,v in {**out,**public}.items())+'HICORE_CLOUD_TOKEN=\nHICORE_WS_SIGNING=\n')
if not managed:public.update(HICORE_CLOUD_TOKEN=boto3.client('apigateway').get_api_key(apiKey=out['Access'],includeValue=True)['value'],HICORE_WS_SIGNING=sign.read_text())
if not Path('index.html').exists():os.chdir('frontend')
for key,value in public.items():
 run('vercel','env','add',key,'production','--force','--yes',data=value)
run('vercel','deploy','--prod','--yes')
for kind in ['fleet','status&machine=hicore-node-2']:
 with urllib.request.urlopen(origin+'/api/data?kind='+kind,timeout=20) as r:
  body=json.load(r)
  print(kind,'fleet size '+str(len(body)) if isinstance(body,list) else {k:bool(body.get(k)) for k in ('live','history','prediction')})
