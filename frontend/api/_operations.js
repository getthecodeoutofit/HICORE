import {awsCreds, awsJson} from './_cloud.js'

const ids = ['IngestErrors','AggregateErrors','PredictErrors','ReadErrors','SocketErrors','PushErrors','Rejected']
let cached, loading

export function decode(items, now) {
  const byKey = new Map(items.map(row => [row.sk.S, row]))
  const a = byKey.get('alarms'), q = byKey.get('queue'), r = byKey.get('replay')
  const checked = Number(a?.checked?.N), lastQueue = Number(q?.checked?.N)
  const checks = (a?.entries?.L || []).map(({M}) => ({
    id:M.id.S, state:M.state.S, changed:Number(M.changed.N)
  }))
  const counts = Object.fromEntries(['open','quarantined','recovered'].map(k => [k,Number(q?.[k]?.N)]))
  const recent = ts => Number.isSafeInteger(ts) && now-ts < 360000 && ts <= now+10000
  if (!recent(checked) || !recent(lastQueue) || checks.length !== ids.length ||
      !ids.every(id => checks.some(row => row.id === id)) ||
      checks.some(row => !['ALARM','OK','INSUFFICIENT_DATA'].includes(row.state) || !Number.isSafeInteger(row.changed)) ||
      Object.values(counts).some(n => !Number.isSafeInteger(n) || n < 0)) throw Error('monitor unavailable')
  const replay = r ? {from:Number(r.start.N), to:Number(r.end.N), forecasts:Number(r.forecasts.N), warmup:Number(r.warmup.N)} : null
  return {checked, checks, counts, replay}
}

export async function operations(req,res) {
  try {
    if (!cached || Date.now() - cached.at > 15000) {
      if (!loading) loading = (async () => {
        const credentials = await awsCreds(req.headers['x-vercel-oidc-token'] || process.env.VERCEL_OIDC_TOKEN)
        const response = await awsJson(credentials,'dynamodb','DynamoDB_20120810.Query',{
          TableName:'hicore-rig-v2-operations',KeyConditionExpression:'pk = :ui',
          ExpressionAttributeValues:{':ui':{S:'ui'}},ConsistentRead:true
        },'1.0')
        if (!response.ok) throw Error('monitor read')
        const {Items} = await response.json()
        cached = {at:Date.now(),items:Items}
      })().finally(()=>{loading=null})
      await loading
    }
    return res.status(200).json(decode(cached.items, Date.now()))
  } catch {
    return res.status(503).json({error:'System status unavailable'})
  }
}
