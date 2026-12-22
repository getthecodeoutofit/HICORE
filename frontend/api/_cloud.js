// Shared by api/data.js and api/flow.js: the HICORE cloud address and its token.
import { createHash, createHmac } from 'node:crypto';

// ---------- Keyless token: nobody copies the secret ----------
// Vercel gives each running function a short-lived signed ID card (an OIDC token) that says "I am project
// hicore-preview, production". AWS trusts that card for exactly one role, and that role may read exactly one
// thing: the API token in AWS Systems Manager Parameter Store. So the function:
//   1. trades the ID card for AWS credentials that last 15 minutes (STS AssumeRoleWithWebIdentity, no signing needed),
//   2. reads /hicore/api-token with them (SSM GetParameter, signed with AWS Signature Version 4),
//   3. keeps the token in memory for 10 minutes so most requests skip steps 1 and 2.
const REGION = process.env.HICORE_REGION || 'ap-southeast-2', TOKEN_PARAM = process.env.HICORE_WS_URL ? '/hicore/rig-v2/vercel' : '/hicore/api-token';
let cachedToken = null, cachedAt = 0;
// Called when the cloud refuses the token, so a changed token is read again on the next request.
export const forgetToken = () => { cachedToken = null; };
const sha = d => createHash('sha256').update(d).digest('hex');
const hmac = (k, d) => createHmac('sha256', k).update(d).digest();

export async function awsCreds(oidc, role = process.env.AWS_ROLE_ARN) {
  const q = new URLSearchParams({ Action: 'AssumeRoleWithWebIdentity', Version: '2011-06-15', RoleArn: role,
    RoleSessionName: 'hicore-preview', WebIdentityToken: oidc, DurationSeconds: '900' });
  const r = await fetch(`https://sts.${REGION}.amazonaws.com/`, { method:'POST', body:q, headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error('sts ' + r.status);
  return (await r.json()).AssumeRoleWithWebIdentityResponse.AssumeRoleWithWebIdentityResult.Credentials;
}

export async function awsJson(c, service, target, input, version = '1.1') {
  const host = `${service}.${REGION}.amazonaws.com`, body = JSON.stringify(input);
  const amz = new Date().toISOString().replace(/[-:]|\.\d{3}/g, ''), day = amz.slice(0, 8);
  const h = { 'content-type': 'application/x-amz-json-' + version, host, 'x-amz-date': amz, 'x-amz-security-token': c.SessionToken, 'x-amz-target': target };
  const names = Object.keys(h).sort(), signed = names.join(';');
  const canon = ['POST', '/', '', names.map(n => `${n}:${h[n]}\n`).join(''), signed, sha(body)].join('\n');
  const scope = `${day}/${REGION}/${service}/aws4_request`;
  const key = hmac(hmac(hmac(hmac('AWS4' + c.SecretAccessKey, day), REGION), service), 'aws4_request');
  const sig = createHmac('sha256', key).update(['AWS4-HMAC-SHA256', amz, scope, sha(canon)].join('\n')).digest('hex');
  return fetch(`https://${host}/`, { method: 'POST', body, signal: AbortSignal.timeout(5000),
    headers: { ...Object.fromEntries(Object.entries(h).filter(([k]) => k !== 'host')), Authorization: `AWS4-HMAC-SHA256 Credential=${c.AccessKeyId}/${scope}, SignedHeaders=${signed}, Signature=${sig}` } });
}

async function ssmGet(c) {
  const r = await awsJson(c, 'ssm', 'AmazonSSM.GetParameter', { Name: TOKEN_PARAM, WithDecryption: true });
  if (!r.ok) throw new Error('ssm ' + r.status);   // (fetch sends the same host header itself)
  return (await r.json()).Parameter.Value;
}

export async function cloudToken(request) {
  if (process.env.HICORE_CLOUD_TOKEN) return process.env.HICORE_CLOUD_TOKEN;
  if (!process.env.AWS_ROLE_ARN) return null;
  if (cachedToken && Date.now() - cachedAt < 600000) return cachedToken;
  const oidc = request.headers.get('x-vercel-oidc-token') || process.env.VERCEL_OIDC_TOKEN;
  if (!oidc) return null;
  try { cachedToken = await ssmGet(await awsCreds(oidc)); cachedAt = Date.now(); return cachedToken; }
  catch { return null; }
}

// The cloud address must be HTTPS (HyperText Transfer Protocol Secure) on AWS API Gateway in Sydney,
// so a mistyped setting can never send the token anywhere else.
export async function cloud(request) {
  const url = process.env.HICORE_CLOUD_URL, token = url ? await cloudToken(request) : null;
  if (!url || !token) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || u.username || u.password || !u.hostname.endsWith('.execute-api.ap-southeast-2.amazonaws.com')) return 'invalid';
    return { base: url.replace(/\/$/, ''), token };
  } catch { return 'invalid'; }
}
