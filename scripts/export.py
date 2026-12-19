import json,sys,boto3,pandas as pd
from boto3.dynamodb.conditions import Key
cfg=json.load(open('cloud-config.json'))
table=boto3.resource('dynamodb',region_name=cfg['Region']).Table(cfg['History'])
options={'KeyConditionExpression':Key('asset_id').eq(sys.argv[1])}
rows=[]
while True:
 page=table.query(**options);rows.extend(page['Items'])
 if not page.get('LastEvaluatedKey'):break
 options['ExclusiveStartKey']=page['LastEvaluatedKey']
if not rows:raise ValueError("No history for this asset")
from pathlib import Path
Path(sys.argv[2]).parent.mkdir(exist_ok=True,parents=True)
df=pd.DataFrame(json.loads(json.dumps(rows,default=float)))
if sys.argv[2].endswith('.parquet'):df.to_parquet(sys.argv[2],index=False)
else:df.to_csv(sys.argv[2],index=False)
