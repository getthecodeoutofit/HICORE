from config.core import *
import json,sys
from urllib.request import urlopen
root=sys.argv[1] if len(sys.argv)>1 else 'https://hicore.vercel.app'
def response(q):
 with urlopen(root+'/api/data?kind='+q,timeout=20) as r:return json.load(r)
fleet=response('fleet')
assert len(fleet)==5
for row in fleet:
 if row['live']:
  assert row['live']['profile_hash']==HASH
  result=response('status&machine='+row['asset_id'])
  assert result['history'] and result['prediction']['profile_hash']==HASH
  assert [x['hours'] for x in result['prediction']['curve']]==H
  print(row['asset_id'],result['prediction']['model_version'])
