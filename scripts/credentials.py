import boto3,json,os,sys,urllib.request
from pathlib import Path
def fetch(config,nodes):
 os.umask(0o077)
 region=config['Region']
 if boto3.client('sts',region_name=region).get_caller_identity()['Account']!=config['Account']:raise ValueError('Wrong AWS profile')
 root=Path('certs');root.mkdir(exist_ok=True)
 iot=boto3.client('iot',region_name=region)
 ssm=boto3.client('ssm',region_name=region)
 for n in nodes:
  name=config['Node'+str(n)]
  arns=iot.list_thing_principals(thingName=name)['principals']
  if len(arns)!=1:raise ValueError('Expected one certificate for '+name)
  arn=arns[0];cid=arn.split('/')[-1]
  if config.get(f'Cert{n}Arn',arn)!=arn:raise ValueError('Unexpected certificate for '+name)
  cert=iot.describe_certificate(certificateId=cid)['certificateDescription']
  assert cert['status']=='ACTIVE'
  d=root/config['Account']/region/name
  d.mkdir(exist_ok=True,parents=True)
  if not (d/'arn').exists() or (d/'arn').read_text().strip()!=arn or not (d/'private.key').exists():
   key=ssm.get_parameter(Name=f'/hicore/rig-v2/devices/{name}/{cid}',WithDecryption=True)['Parameter']['Value']
   (d/'private.key').write_text(key)
   (d/'private.key').chmod(0o600)
   (d/'arn').write_text(arn)
  (d/'cert.pem').write_text(cert['certificatePem'])
  link=root/name
  if link.is_symlink():link.unlink()
  link.symlink_to(d.resolve(),target_is_directory=True)
  print(name,'ready')
 (root/'root.pem').write_bytes(urllib.request.urlopen('https://www.amazontrust.com/repository/AmazonRootCA1.pem',timeout=25).read())
if __name__=='__main__':fetch(json.loads(Path('cloud-config.json').read_text()),[int(k) for k in sys.argv[1:]] or range(1,6))
