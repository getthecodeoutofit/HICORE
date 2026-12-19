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
  for i in range(1,6):cert(out[f'Node{i}'],out[f'Node{i}Policy'],True)
  run('sam','delete','--stack-name',stack,'--region',region,'--no-prompts')
 sys.exit()
email=os.environ['ALERT_EMAIL'];origin=os.environ.get('ORIGIN','https://hicore.vercel.app')
endpoint=iot.describe_endpoint(endpointType='iot:Data-ATS')['endpointAddress']
sign=vault/'sign'
if not sign.exists():sign.write_text(secrets.token_hex(32))
if not (Path('frontend/.vercel/project.json').exists() or (os.environ.get('VERCEL_PROJECT_ID') and os.environ.get('VERCEL_ORG_ID'))):
 raise RuntimeError('Link the existing dashboard first with (cd frontend && vercel link)')
for tool in ['vercel','sam','docker','pio','cfn-lint','node']:
 if not shutil.which(tool):raise RuntimeError('Missing tool '+tool)
run('vercel','whoami')
run('docker','info','--format','{{.ServerVersion}}')
run('python','-m','scripts.configure')
run('node','tests/proxy.mjs')
run('python','-m','ml.validate_datasets')
run('python','-m','unittest','tests.test_system')
run('python','cloud/template.py')
run('cfn-lint','template.json')
run('pio','run')
stage=Path('build/runtime')
if stage.exists():shutil.rmtree(stage)
for name in ['config','cloud','ml']:
 for p in Path(name).rglob('*'):
  if p.is_file() and (p.suffix in ('.onnx','.json','.py') and (name!='ml' or p.name in ('__init__.py','infer.py','metadata.json') or p.suffix=='.onnx')):
   (stage/p).parent.mkdir(exist_ok=True,parents=True);shutil.copy(p,stage/p)
shutil.copy('cloud/Dockerfile',stage)
run('sam','build','-t','template.json','--build-dir','.aws-sam/build')
run('sam','deploy','--stack-name',stack,'--region',region,'--resolve-s3','--resolve-image-repos','--capabilities','CAPABILITY_IAM','--no-fail-on-empty-changeset','--no-confirm-changeset','--parameter-overrides','Origin='+origin,'Email='+email,'Endpoint='+endpoint,'Signing='+sign.read_text())
s=state();out=outputs(s);out.update(Account=account,Region=region,StackArn=s['StackId'])
for i in range(1,6):out[f'Cert{i}Arn']=cert(out[f'Node{i}'],out[f'Node{i}Policy'])
Path('certs/root.pem').write_bytes(urllib.request.urlopen('https://www.amazontrust.com/repository/AmazonRootCA1.pem',timeout=20).read())
Path('cloud-config.json').write_text(json.dumps(out,indent=2))
public=dict(HICORE_CLOUD_URL=out['ApiUrl'],HICORE_WS_URL=out['WsUrl'],HICORE_REGION=region,HICORE_MACHINE_IDS=','.join(out[f'Node{i}'] for i in range(1,6)),HICORE_LIVE=out['Live'],HICORE_HISTORY=out['History'],HICORE_PRED=out['Pred'],HICORE_API_ID=out['Rest'])
Path('.env.example').write_text(''.join(k+'='+v+'\n' for k,v in {**out,**public}.items())+'HICORE_CLOUD_TOKEN=\nHICORE_WS_SIGNING=\nAWS_ROLE_ARN=\n')
secret=boto3.client('apigateway').get_api_key(apiKey=out['Access'],includeValue=True)['value']
os.chdir('frontend')
for key,value in dict(public,HICORE_CLOUD_TOKEN=secret,HICORE_WS_SIGNING=sign.read_text()).items():
 run('vercel','env','add',key,'production','--force','--yes',data=value)
run('vercel','deploy','--prod','--yes')
for kind in ['fleet','status&machine=hicore-node-2']:
 with urllib.request.urlopen(origin+'/api/data?kind='+kind,timeout=20) as r:
  body=json.load(r)
  print(kind,'fleet size '+str(len(body)) if isinstance(body,list) else {k:bool(body.get(k)) for k in ('live','history','prediction')})
