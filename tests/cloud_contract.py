from config.core import *
import json,sys,time
from urllib.request import urlopen
root=sys.argv[1] if len(sys.argv)>1 else 'https://hicore.vercel.app'
def response(q):
 with urlopen(root+'/api/data?kind='+q,timeout=20) as r:return json.load(r)
fleet=response('fleet')
ids = {'hicore-node-'+str(i) for i in range(1,6)}
assert len(fleet)==5 and {r['asset_id'] for r in fleet}==ids
reporting=0
for row in fleet:
 asset=row['asset_id']
 result=response('status&machine='+asset)
 assert result['asset_id']==asset
 assert all(r['asset_id']==asset for r in result['history'])
 live=result['live']
 if not live:
  print(asset,'offline')
  continue
 assert live['asset_id']==asset and live['profile_hash']==HASH and live['thresholds_hash']==TH
 assert result['history']
 if not -5000 <= time.time()*1000-live['ts_epoch_ms'] <= 120000:
  print(asset,'stale')
  continue
 reporting+=1
 pred=result['prediction']
 if pred is None:
  print(asset,'awaiting first prediction')
  continue
 assert pred['asset_id']==asset and pred['profile_hash']==HASH and pred['thresholds_hash']==TH
 if pred['trained']:
  assert [x['hours'] for x in pred['curve']]==H
 else:
  assert pred['model_version']=='seven-warmup' and not pred['curve'] and pred['reason']
 print(asset,pred['model_version'])
print(reporting,'of 5 reporting')
if not reporting:
 raise SystemExit('No fresh telemetry. Live delivery could not be verified.')
