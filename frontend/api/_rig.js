import {rigOutlook} from './_hydraulic.js'
import {cloudToken} from './_cloud.js'
import { createHmac } from 'node:crypto'
export async function rig(request, json) {
  const env = process.env
  const token=await cloudToken(request)
  if(!token)return json({error:'Authentication unavailable'},503)
  const auth=token.startsWith('{')?JSON.parse(token):{key:token}
  const key=auth.key||auth.apiKey||auth.api_key||auth.ApiSecret||auth.HICORE_CLOUD_TOKEN||auth.token
  const signing=env.HICORE_WS_SIGNING||auth.signing||auth.Signing||auth.wsSigning||auth.HICORE_WS_SIGNING||auth.ws
  const params = new URL(request.url).searchParams
  const kind = params.get('kind')
  const asset = (params.get('machine') || '').toLowerCase()
  if (kind === 'socket') {
    if(!signing)return json({},503)
    const t = Math.floor(Date.now()/1000).toString()
    const sig = createHmac('sha256', signing).update(t).digest('hex')
    return json({url:env.HICORE_WS_URL+'?t='+t+'&sig='+sig})
  }
  // Cloud forecast uses the same newest snapshot as the fleet and machine pages.
  if (['forecast','live','status','history','predictions'].includes(kind) && !asset) return json({error:'Machine required'},400)
  if (!['forecast','fleet','status','assets','machines','thresholds','live','history','predictions'].includes(kind)) return json({},404)
  if (asset && (!/^hicore-node-[1-5]$/.test(asset) || !(env.HICORE_MACHINE_IDS||'').split(',').includes(asset))) return json({},404)
  if(!key)return json({},503)
  const root = new URL(env.HICORE_CLOUD_URL)
  if(root.protocol!=='https:' || !root.hostname.endsWith('.execute-api.'+env.HICORE_REGION+'.amazonaws.com')) return json({},503)
  const path = kind==='machines'?'assets':kind==='forecast'?'status':kind
  const before=params.get('before')
  if(before!==null && (!['history','predictions'].includes(kind)||!asset||!/^\d{1,16}$/.test(before)||Number(before)<1||!Number.isSafeInteger(Number(before))))return json({error:'Invalid time cursor'},400)
  const query=new URLSearchParams()
  if(asset)query.set('asset',asset)
  if(before!==null)query.set('before',before)
  const r=await fetch(root.href+'/'+path+(query.toString()?'?'+query.toString():''),{headers:{'x-api-key':key},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(9000)})
  if(!r.ok)return json({},502)
  const data=await r.json()
  if(kind==='status' && data?.asset_id===asset) data.hydraulic_outlook=rigOutlook(data,Date.now())
  if(kind==='forecast')return json(data.prediction ?? null)
  if(kind==='machines')return json(data.map(machine_id=>({machine_id})))
  return json(data)
}
