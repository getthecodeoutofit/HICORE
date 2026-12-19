import { createHmac } from 'node:crypto'
export async function rig(request, json) {
  const env = process.env
  const params = new URL(request.url).searchParams
  const kind = params.get('kind')
  const asset = (params.get('machine') || '').toLowerCase()
  if (kind === 'socket') {
    const t = Math.floor(Date.now()/1000).toString()
    const sig = createHmac('sha256', env.HICORE_WS_SIGNING).update(t).digest('hex')
    return json({url:env.HICORE_WS_URL+'?t='+t+'&sig='+sig})
  }
  if (!['fleet','status','assets','machines','thresholds','live','history','predictions'].includes(kind)) return json({},404)
  if (asset && (!/^hicore-node-[1-5]$/.test(asset) || !(env.HICORE_MACHINE_IDS||'').split(',').includes(asset))) return json({},404)
  const root = new URL(env.HICORE_CLOUD_URL)
  if(root.protocol!=='https:' || !root.hostname.endsWith('.execute-api.'+env.HICORE_REGION+'.amazonaws.com')) return json({},503)
  const path = kind==='machines'?'assets':kind
  const r=await fetch(root.href+'/'+path+(asset?'?asset='+asset:''),{headers:{'x-api-key':env.HICORE_CLOUD_TOKEN},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(9000)})
  if(!r.ok)return json({},502)
  const data=await r.json()
  if(kind==='machines')return json(data.map(machine_id=>({machine_id})))
  return json(data)
}
