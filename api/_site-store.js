// Dedicated partitions in the existing maintenance table. Never write a demo# job or rate here.
import { awsCreds, awsJson } from '../frontend/api/_cloud.js';
import { randomUUID } from 'node:crypto';
const TableName = 'hicore-maintenance-v1';
let session, expires=0;
export async function storage(request) {
  if (!session || Date.now()>=expires) {
    const role=process.env.AWS_ROLE_ARN?.replace(/:role\/.+$/, ':role/hicore-maintenance-vercel-v1');
    const token=request.headers.get('x-vercel-oidc-token')||process.env.VERCEL_OIDC_TOKEN;
    if (!role || !token) throw Error('Shared storage unavailable');
    session=await awsCreds(token,role);
    expires=Date.now()+600000;
  }
  const credentials=session;
  async function call(op,input) {
    const res=await awsJson(credentials,'dynamodb','DynamoDB_20120810.'+op,{TableName,...input},'1.0');
    if (!res.ok) throw Error('Shared storage unavailable');
    return res.json();
  }
  return {
    async list(tenant, limit) {
      const rows=[];
      let ExclusiveStartKey;
      do {
        const page=await call('Query',{KeyConditionExpression:'tenant = :t',
          ExpressionAttributeValues:{':t':{S:tenant}},ConsistentRead:true,ExclusiveStartKey,Limit:limit});
        for (const row of page.Items) {
          if (!row.expires_at || +row.expires_at.N>Date.now()/1000) rows.push(JSON.parse(row.body.S));
        }
        ExclusiveStartKey=page.LastEvaluatedKey;
      } while (ExclusiveStartKey && !limit);
      return rows;
    },
    async save(customer,entry) {
      await call('PutItem',{Item:{tenant:{S:'site#'+customer},record:{S:entry.k+'#'+entry.id},
        body:{S:JSON.stringify(entry)},rev:{S:randomUUID()},expires_at:{N:String(Math.floor(Date.now()/1000)+30*86400)}}});
    }
  };
}
