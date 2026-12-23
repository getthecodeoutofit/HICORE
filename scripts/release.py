from config.core import *
import subprocess,boto3,os,zipfile,shutil

def stage_predictor(stage):
 weights=Path(os.environ.get('HICORE_MODEL_PATH','hydraulic/weights'))
 sources={Path('verify.py'):Path('verify.py')}
 for filename in ('__init__.py','runtime.py','signals.py','context.py','adaptive.py'):
  path=Path('hydraulic')/filename
  sources[path]=path
 for filename in ('meta.json','lstm.npz','trees.json.gz','parity.npz'):
  sources[Path('hydraulic/weights')/filename]=weights/filename
 missing=[str(src) for src in sources.values() if not src.is_file()]
 if missing:raise FileNotFoundError('Incomplete hydraulic prediction bundle: '+', '.join(missing))
 digest=hashlib.sha256()
 for relative,src in sorted(sources.items()):
  dest=stage/relative
  dest.parent.mkdir(parents=True,exist_ok=True)
  shutil.copyfile(src,dest)
  digest.update(str(relative).encode())
  digest.update(hashlib.sha256(dest.read_bytes()).digest())
 return digest.digest()

def deploy(cf,stack,region,account):
 get=cf.get_template(StackName=stack,TemplateStage='Original')['TemplateBody']
 t=json.loads(get) if isinstance(get,str) else get
 r=t['Resources']
 if 'Features' not in r:raise ValueError('Upgrade the feature stream first')
 from cloud.upgrade import calibration_read
 statements=r['Predict']['Properties']['Policies'][0]['Statement']
 state_read=calibration_read({'Fn::GetAtt':['Pred','Arn']})
 if state_read not in statements:statements.append(state_read)
 stage=Path('build/runtime')
 if stage.exists():shutil.rmtree(stage)
 model=Path('ml/models/active')
 meta=model/'metadata.json'
 selected=[]
 if meta.is_file():
  m=json.loads(meta.read_text())
  pilot=m.get('version')=='hicore-synthetic-v2-725e0e0b7708'
  if m.get('profile_hash')==HASH and m.get('thresholds_hash')==TH and (pilot or m.get('smoke') is False):
   tasks=[f'{c}_{s}' for c in C for s in ['state','q10','q50','q90']+['within_'+str(h) for h in H]]+[f'{s}_at_{h}' for s in K for h in H]
   assert set(tasks)==set(m['models'])
   selected=[meta]+[model/(k+'.onnx') for k in tasks]
   if pilot:
    check=hashlib.sha256()
    for f in sorted(selected):
     check.update(f.name.encode());check.update(f.read_bytes())
    if check.hexdigest()!='5507dfab610ebcecad132d3a256e156a488d9c43595efcd077ffeffb4d224a0f':raise ValueError('Pilot model files differ from the reviewed export')
  elif m.get('version') and 'features' in m:raise ValueError('Unusable model. Archive obsolete metadata before deploying baseline')
 files=[Path('cloud/Dockerfile'),Path('cloud/__init__.py'),Path('ml/__init__.py'),Path('ml/features.py'),Path('ml/trend.py'),Path('ml/infer.py'),*selected]
 for folder in ['config','cloud/lambdas']:
  files.extend(p for p in Path(folder).glob('*') if p.suffix in ('.json','.py'))
 h=hashlib.sha256()
 for p in sorted(files):
  dest=stage/'ml/models'/p.name if p in selected else (stage/p if p.name!='Dockerfile' else stage/'Dockerfile')
  dest.parent.mkdir(exist_ok=True,parents=True)
  shutil.copy(p,dest)
  h.update(str(p).encode());h.update(p.read_bytes())
 h.update(stage_predictor(stage))
 rev=h.hexdigest()[:32]
 uri=r['Predict']['Properties']['ImageUri'].rsplit(':',1)[0]
 registry=uri.split('/')[0]
 assert registry.startswith(account+'.dkr.ecr.'+region+'.') and uri.endswith('/hicore-rig-v2-inference')
 key=r['Ingest']['Properties']['CodeUri'].rsplit('/',1)[0]+'/'+rev+'.zip'
 bucket,object_key=key.removeprefix('s3://').split('/',1)
 with zipfile.ZipFile('build/runtime.zip','w',compression=zipfile.ZIP_DEFLATED) as z:
  for p in files:
   if p.parts[0] in ['cloud','config'] and p.name!='Dockerfile':z.write(p)
 boto3.client('s3').upload_file('build/runtime.zip',bucket,object_key,ExtraArgs={'ExpectedBucketOwner':account})
 ecr=boto3.client('ecr')
 try:ecr.describe_images(repositoryName=uri.split('/',1)[1],imageIds=[{'imageTag':rev}])
 except ecr.exceptions.ImageNotFoundException:
  token=subprocess.check_output(['aws','ecr','get-login-password','--region',region])
  subprocess.run(['docker','login','--username','AWS','--password-stdin',registry],input=token,check=True)
  subprocess.run(['docker','build','--platform','linux/amd64','--provenance=false','-t',uri+':'+rev,str(stage)],check=True)
  subprocess.run(['docker','push',uri+':'+rev],check=True)
 for k in ['Ingest','Read','Aggregate','Push','Socket']:r[k]['Properties']['CodeUri']=key
 r['Predict']['Properties']['ImageUri']=uri+':'+rev
 from botocore.exceptions import ClientError
 try:cf.update_stack(StackName=stack,TemplateBody=json.dumps(t),Parameters=[dict(ParameterKey=k,UsePreviousValue=True) for k in t['Parameters']],Capabilities=['CAPABILITY_NAMED_IAM','CAPABILITY_AUTO_EXPAND'])
 except ClientError as e:
  if 'No updates' in str(e):return
  raise
 cf.get_waiter('stack_update_complete').wait(StackName=stack)
