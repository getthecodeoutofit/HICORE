import { randomUUID } from 'node:crypto';
import { awsCreds, awsJson } from './_cloud.js';

const TableName = 'hicore-maintenance-v1';
const customers = ['SEM', 'SMN', 'SIP', 'HCL'];
const rates = ['down', 'oil', 'filter', 'ovh', 'rep', 'cool', 'top'];
const faults = ['filter', 'pump', 'oil', 'cav', 'heat', 'water', 'contam'];
const reply = (body, status = 200) => Response.json(body, {status, headers:{'Cache-Control':'no-store'}});
let session, renewAt = 0;

async function connect(request) {
  if (!session || Date.now() >= renewAt) {
    const role = process.env.AWS_ROLE_ARN?.replace(/:role\/.+$/, ':role/hicore-maintenance-vercel-v1');
    const token = request.headers.get('x-vercel-oidc-token') || process.env.VERCEL_OIDC_TOKEN;
    if (!role || !token) throw Error('Identity unavailable');
    session = await awsCreds(token, role);
    renewAt = Date.now() + 600000;
  }
  const credentials = session;
  return async (action, input) => {
    const r = await awsJson(credentials, 'dynamodb', 'DynamoDB_20120810.' + action, {TableName, ...input}, '1.0');
    const data = await r.json();
    if (r.ok) return data;
    if (data.__type?.endsWith('ConditionalCheckFailedException')) return {conflict:true};
    throw Error('Maintenance storage unavailable');
  };
}

const decode = row => ({customer:row.tenant.S.slice(5), key:row.record.S, rev:row.rev.S, value:JSON.parse(row.body.S)});
async function list(db, customer) {
  const items = [];
  let ExclusiveStartKey;
  do {
    const page = await db('Query', {KeyConditionExpression:'tenant = :t',
      ExpressionAttributeValues:{':t':{S:'demo#' + customer}}, ConsistentRead:true, ExclusiveStartKey});
    items.push(...page.Items.map(decode));
    ExclusiveStartKey = page.LastEvaluatedKey;
  } while (ExclusiveStartKey);
  return items;
}

const date = v => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) &&
  Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v;
const str = (v, n=500) => typeof v === 'string' && v.length <= n;
const only = (obj, keys) => obj && typeof obj === 'object' && !Array.isArray(obj) && Object.keys(obj).every(k => keys.includes(k));
function valid(entry) {
  if (!only(entry, ['customer','key','rev','value'])) return false;
  const {customer, key, rev, value:j} = entry;
  if (!customers.includes(customer) || !str(key, 64) || (rev != null && !str(rev, 36))) return false;
  if (key.startsWith('rate#')) return rates.includes(key.slice(5)) && Number.isFinite(j) && j >= 0 && j <= Number.MAX_SAFE_INTEGER;
  if (!only(j, ['id','m','s','f','task','mech','who','cert','conf','note','diagnosis','created','due','booked','done','doneAt','fresh','excavator','rep'])) return false;
  if (!str(j.id) || !/^JB-[A-Z0-9-]{1,48}$/.test(j.id) || key !== 'job#' + j.id || !str(j.m) ||
      !(customer === 'SEM' && /^hicore-node-[1-5]$/.test(j.m) || j.m.startsWith(customer) && /^[A-Z]{3}-\d{4}$/.test(j.m))) return false;
  if (!['todo','sched','cx','done'].includes(j.s) || !str(j.task) || j.f != null && !faults.includes(j.f)) return false;
  if (j.mech != null && !(str(j.mech) && /^M-0[1-8]$/.test(j.mech))) return false;
  if (j.s !== 'todo' && !str(j.who) || j.s === 'sched' && (!date(j.due) || !j.mech)) return false;
  if (j.s === 'done' && !date(j.done) || j.due != null && !date(j.due) || j.done != null && !date(j.done)) return false;
  if (['created','booked','doneAt'].some(k => j[k] != null && !(Number.isFinite(j[k]) && j[k]>0 && j[k]<8640000000000000))) return false;
  if (['cert','conf','fresh','excavator'].some(k => k in j && typeof j[k] !== 'boolean')) return false;
  if (['note','diagnosis','who'].some(k => k in j && !str(j[k], k === 'diagnosis' ? 5000 : 500))) return false;
  return j.rep == null || (only(j.rep, ['found','did','parts','fault']) && Object.values(j.rep).every(v => str(v)) &&
    (!j.rep.fault || j.rep.fault === 'none' || faults.includes(j.rep.fault)));
}

async function save(db, {customer, key, rev, value}) {
  const Key = {tenant:{S:'demo#' + customer}, record:{S:key}};
  const current = async () => (await db('GetItem', {Key, ConsistentRead:true})).Item;
  const job = key.startsWith('job#');
  const next = { ...Key, rev:{S:randomUUID()}, body:{S:JSON.stringify(value)} };
  if (rev && job) {
    const row = await current();
    if (!row) return {conflict:true};
    const old = decode(row);
    if (old.rev !== rev || old.value.m !== value.m || ['done','cx'].includes(old.value.s) ||
        value.s === 'todo' || (value.s === 'sched' && old.value.conf && !value.conf)) return {conflict:true};
  }
  const condition = rev ? {ConditionExpression:'rev = :v', ExpressionAttributeValues:{':v':{S:rev}}}
                        : {ConditionExpression:'attribute_not_exists(tenant)'};
  const result = await db('PutItem', {Item:next, ...condition});
  return result.conflict ? {conflict:true} : decode(next);
}

export async function GET(request) {
  try {
    const db = await connect(request);
    return reply((await Promise.all(customers.map(c => list(db, c)))).flat());
  } catch { return reply({error:'Maintenance sync unavailable'}, 503); }
}

export async function POST(request) {
  if (request.headers.get('origin') !== new URL(request.url).origin ||
      !/^application\/json(?:;|$)/i.test(request.headers.get('content-type') || '')) return reply({}, 403);
  if (Number(request.headers.get('content-length')) > 131072) return reply({}, 413);
  const raw = await request.text();
  if (raw.length > 131072) return reply({}, 413);
  let rows;
  try { rows = JSON.parse(raw); } catch { return reply({}, 400); }
  if (!Array.isArray(rows) || !rows.length || rows.length > 16 || !rows.every(valid)) return reply({}, 400);
  try {
    const db = await connect(request);
    return reply(await Promise.all(rows.map(row => save(db, row))));
  } catch { return reply({error:'Maintenance sync unavailable'}, 503); }
}
