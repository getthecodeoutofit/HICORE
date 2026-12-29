// One DynamoDB call for the shared records (api/_records.js), keyless: Vercel's signed ID card is traded for AWS
// credentials that last 15 minutes. RECORDS_ROLE_ARN names a role of its own; without it the dashboard's role is used.
import { awsCreds, awsJson } from './_cloud.js';

let creds = null, at = 0;
// e.g. ddb(request, 'Query', {...}). A refused condition throws an error with code 'taken'.
export async function ddb(request, op, payload) {
  if (!creds || Date.now() - at > 600000) {
    const oidc = request.headers.get('x-vercel-oidc-token') || process.env.VERCEL_OIDC_TOKEN, role = process.env.RECORDS_ROLE_ARN || process.env.AWS_ROLE_ARN;
    if (!oidc || !role) throw Object.assign(new Error('no AWS access'), { code: 'off' });
    creds = await awsCreds(oidc, role); at = Date.now();
  }
  const r = await awsJson(creds, 'dynamodb', 'DynamoDB_20120810.' + op, payload, '1.0');
  if (r.ok) return r.json();
  const why = String((await r.json().catch(() => ({}))).__type || '').split('#').pop(), e = new Error(`dynamodb ${op} ${r.status} ${why}`);
  e.code = why === 'ConditionalCheckFailedException' || why === 'TransactionCanceledException' ? 'taken' : why === 'ResourceNotFoundException' || why === 'AccessDeniedException' ? 'off' : 'failed';
  throw e;
}
