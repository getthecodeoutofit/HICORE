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
  function enrich(b){
    const p=b?.prediction,l=b?.live
    if(!b?.asset_id)return
    if(/^hicore-7-xgb-lstm-/.test(p?.model_version||'')||p?.model_version==='seven-warmup'){
      const age=Date.now()-l?.ts_epoch_ms
      const valid=age>=-5000&&age<=120000&&p.asset_id===b.asset_id&&l?.asset_id===b.asset_id&&
        p.profile_hash===l.profile_hash&&p.thresholds_hash===l.thresholds_hash&&p.stream===l.source+'/'+l.fw_version&&
        l.pump_on&&l.sensor_ok===127&&!l.can_fault&&!l.issues?.length&&p.observed_ms<=l.ts_epoch_ms&&l.ts_epoch_ms-p.observed_ms<=15000
      if(kind==='forecast'&&!valid)b.prediction=null
      b.hydraulic_outlook=valid&&p.trained&&p.events?{version:p.model_version,synthetic_training:true,observed_ms:p.observed_ms,events:p.events}:null
    }else if(kind==='status')b.hydraulic_outlook=rigOutlook(b,Date.now())
  }
  if(kind==='fleet'&&Array.isArray(data))data.forEach(enrich)
  if((kind==='status'||kind==='forecast')&&data?.asset_id===asset)enrich(data)
  if(kind==='forecast')return json(data.prediction ?? null)
  if(kind==='machines')return json(data.map(machine_id=>({machine_id})))
  return json(data)
}
