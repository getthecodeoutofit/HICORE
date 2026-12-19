// Shared by the flow site's server functions: keyless AWS access and the HICORE cloud address.
//
// Nobody copies an AWS key into Vercel. Vercel gives each running function a short-lived signed ID card (an OIDC,
// OpenID Connect, token) that says "I am project hicore-flow, production". AWS trusts that card for exactly one role
// (hicore-flow-vercel), and that role may do only these things:
//   - read the cloud API token in AWS Systems Manager Parameter Store (/hicore/api-token), for the flow data;
//   - read the connection record (/hicore/control), to show whether the cloud is connected;
//   - run the hicore-switch function, for connect/disconnect (only ever after the password check in switch.js);
//   - read and write the simulator state table (hicore_sim_state) and read the write key (/hicore/push-token),
//     for the outside sender (sender.js), which only sends while the cloud is connected with source "outside".
// The function trades the ID card for AWS credentials that last 15 minutes (STS AssumeRoleWithWebIdentity) and signs
// each AWS call with them (AWS Signature Version 4). Credentials and the token are kept in memory for 10 minutes.
import { createHash, createHmac } from 'node:crypto';

export const REGION = 'ap-southeast-2';
const TOKEN_PARAM = '/hicore/api-token';
const sha = d => createHash('sha256').update(d).digest('hex');
const hmac = (k, d) => createHmac('sha256', k).update(d).digest();

let creds = null, credsAt = 0, token = null, tokenAt = 0;
export const forgetToken = () => { token = null; params.delete(TOKEN_PARAM); };

async function awsCreds(request) {
  if (creds && Date.now() - credsAt < 600000) return creds;
  const oidc = request.headers.get('x-vercel-oidc-token') || process.env.VERCEL_OIDC_TOKEN;
  if (!oidc || !process.env.AWS_ROLE_ARN) return null;
  const q = new URLSearchParams({ Action: 'AssumeRoleWithWebIdentity', Version: '2011-06-15', RoleArn: process.env.AWS_ROLE_ARN,
    RoleSessionName: 'hicore-flow', WebIdentityToken: oidc, DurationSeconds: '900' });
  const r = await fetch(`https://sts.${REGION}.amazonaws.com/?${q}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error('sts ' + r.status);
  creds = (await r.json()).AssumeRoleWithWebIdentityResponse.AssumeRoleWithWebIdentityResult.Credentials;
  credsAt = Date.now();
  return creds;
}

// One signed AWS call. extra = additional headers that are part of the signature (e.g. x-amz-target).
async function signed(c, service, method, host, path, body, extra = {}) {
  const amz = new Date().toISOString().replace(/[-:]|\.\d{3}/g, ''), day = amz.slice(0, 8);
  const h = { host, 'x-amz-date': amz, 'x-amz-security-token': c.SessionToken, ...extra };
  const names = Object.keys(h).sort(), signedNames = names.join(';');
  const canon = [method, path, '', names.map(n => `${n}:${h[n]}\n`).join(''), signedNames, sha(body)].join('\n');
  const scope = `${day}/${REGION}/${service}/aws4_request`;
  const key = hmac(hmac(hmac(hmac('AWS4' + c.SecretAccessKey, day), REGION), service), 'aws4_request');
  const sig = createHmac('sha256', key).update(['AWS4-HMAC-SHA256', amz, scope, sha(canon)].join('\n')).digest('hex');
  return fetch(`https://${host}${path}`, { method, body, signal: AbortSignal.timeout(8000),
    headers: { ...Object.fromEntries(Object.entries(h).filter(([k]) => k !== 'host')),
      Authorization: `AWS4-HMAC-SHA256 Credential=${c.AccessKeyId}/${scope}, SignedHeaders=${signedNames}, Signature=${sig}` } });
}

const params = new Map();      // name -> [value, read at]
export async function ssmParam(request, name) {
  const hit = params.get(name);
  if (hit && Date.now() - hit[1] < 600000) return hit[0];
  const c = await awsCreds(request);
  if (!c) return null;
  const body = JSON.stringify({ Name: name, WithDecryption: true });
  const r = await signed(c, 'ssm', 'POST', `ssm.${REGION}.amazonaws.com`, '/', body,
    { 'content-type': 'application/x-amz-json-1.1', 'x-amz-target': 'AmazonSSM.GetParameter' });
  if (!r.ok) throw new Error('ssm ' + r.status);
  const v = (await r.json()).Parameter.Value;
  params.set(name, [v, Date.now()]);
  return v;
}
export const forgetParam = name => params.delete(name);

// The connection record written by hicore-switch: {connected, source, since, until}. Read fresh every 10 s at most,
// and treated as disconnected once "until" has passed (AWS stops the schedules at that time on its own).
let ctrl = null, ctrlAt = 0;
export async function readControl(request) {
  if (!ctrl || Date.now() - ctrlAt > 10000) {
    params.delete('/hicore/control');
    let v = {};
    try { v = JSON.parse(await ssmParam(request, '/hicore/control') || '{}'); } catch { v = {}; }
    ctrl = { connected: !!v.connected, source: v.source === 'cloud' ? 'cloud' : 'outside', since: v.since || null, until: v.until || null };
    if (ctrl.connected && ctrl.until && Date.parse(ctrl.until) <= Date.now()) ctrl.connected = false;
    ctrlAt = Date.now();
  }
  return ctrl;
}
export const forgetControl = () => { ctrl = null; };

async function apiToken(request) {
  if (token && Date.now() - tokenAt < 600000) return token;
  token = await ssmParam(request, TOKEN_PARAM);
  tokenAt = Date.now();
  return token;
}

// One DynamoDB call (JSON protocol), e.g. ddb(request, 'BatchGetItem', {...}).
export async function ddb(request, op, payload) {
  const c = await awsCreds(request);
  if (!c) throw new Error('no AWS access');
  const r = await signed(c, 'dynamodb', 'POST', `dynamodb.${REGION}.amazonaws.com`, '/', JSON.stringify(payload),
    { 'content-type': 'application/x-amz-json-1.0', 'x-amz-target': `DynamoDB_20120810.${op}` });
  if (!r.ok) throw new Error(`dynamodb ${op} ${r.status}`);
  return r.json();
}

// The cloud API address must be HTTPS on AWS API Gateway in Sydney, so a mistyped setting can never send the
// token anywhere else. Returns null (not set up), 'invalid', or { base, token }.
export async function cloud(request) {
  const url = process.env.HICORE_CLOUD_URL;
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || u.username || u.password || !u.hostname.endsWith(`.execute-api.${REGION}.amazonaws.com`)) return 'invalid';
  } catch { return 'invalid'; }
  let t = null;
  try { t = await apiToken(request); } catch { t = null; }
  return t ? { base: url.replace(/\/$/, ''), token: t } : null;
}

// Run the hicore-switch function with {"action", "source", "hours"} and return its answer.
export async function runSwitch(request, event) {
  const c = await awsCreds(request);
  if (!c) throw new Error('no AWS access');
  const fn = process.env.SWITCH_FUNCTION || 'hicore-switch';
  const r = await signed(c, 'lambda', 'POST', `lambda.${REGION}.amazonaws.com`, `/2015-03-31/functions/${fn}/invocations`,
    JSON.stringify(event), { 'content-type': 'application/json' });
  if (!r.ok || r.headers.get('x-amz-function-error')) throw new Error('switch ' + r.status);
  return r.json();
}
