// Only presentation of validated telemetry and the cloud's own event / component forecasts.
const events={pump:['pump_failure','pump_wear'],filter:['filter_failure','filter_clogging'],oil:['oil_degradation']}
const parts={temp:'oil',level:'oil',part:'oil',vib:'pump',flow:'pump',rise:'pump',dp:'filter'}
const primary={oil:'part',pump:'vib',filter:'dp'}
const partNames={oil:'Oil',pump:'Pump',filter:'Filter'}
const finite=Number.isFinite
const words={
  temp:'High temperature',level:'Low level',part:'High contamination',vib:'High vibration',
  dp:'High filter pressure drop',flow:'Low flow for pressure',rise:'Low flow for pressure'
}
const num=n=>String(+n.toFixed(2))

function forecastFor(bundle,row,live,now){
  if(!row?.pump_on||row.can_fault||row.sensor_ok!==127||row.issues?.length)return null
  const p=live?bundle.currentForecast:Rig.savedForecast(bundle)?.p
  if(p?.trained!==true||/^persistence/i.test(p.model_version||'')||p.asset_id!==bundle.asset_id||
    p.stream!==row.source+'/'+row.fw_version||p.profile_hash!==row.profile_hash||p.thresholds_hash!==row.thresholds_hash||
    !Number.isSafeInteger(p.observed_ms)||p.observed_ms>row.ts_epoch_ms||
    (live ? row.ts_epoch_ms-p.observed_ms>15000||now-p.observed_ms>30000 : row.ts_epoch_ms!==p.observed_ms))return null
  return p
}
function instrument(c,r,rules){
  const index=rules.spec.fields.indexOf(c.field)
  const keys=[c.field,rules.spec.raw[index]]
  const issue=(r.issues||[]).find(s=>/^(flat|invalid|spike):/.test(s)&&keys.includes(s.split(':')[1]))?.split(':')[0]
  if(issue==='flat')return 'The signal is stuck. Check the sensor and its connection.'
  if(issue==='spike')return 'A sudden spike made this reading unreliable. Check the connection.'
  if(issue==='invalid'||Number.isInteger(r.sensor_ok)&&!(r.sensor_ok&(1<<index)))
    return 'The device flagged this signal as invalid. Check the wiring and power.'
  return ''
}
function measurement(c,r,rules,fields){
  const flow=c.key==='flow'||c.key==='rise'
  const field=flow?'pump_vol_eff_index':c.field
  const rule=rules.thresholds[field]
  const val=flow?r[field]:fields[field]
  if(!rule||!finite(val))return
  if(flow&&(!r.pump_on||!(fields.pump_dp_bar>=80)||!finite(fields.flow_lpm)))return
  if(c.key==='dp'&&(!r.pump_on||!(fields.oil_temp_c>=40||val>=rules.profile.bypass)))return
  const [warn,critical,sign]=rule
  const rank=(val-critical)*sign>=0?2:(val-warn)*sign>=0?1:0
  const bound=rank===2?critical:warn
  const reason=flow?'Flow was '+num(val*100)+'% of expected at '+num(r.pump_dp_bar)+' bar. '+(rank===2?'Critical':'Warning')+' limit '+num(bound*100)+'%.':
    c.name+' '+num(val)+' '+c.unit+' · '+(rank===2?'critical':'warning')+' limit '+num(bound)+' '+c.unit+'.'
  return {rank,reason,field}
}
function outlook(p,key,past){
  const component=p?.components?.[key]
  const list=events[key].map(id=>({...p?.events?.[id],id})).filter(e=>Object.hasOwn(Hydraulics.stateNames,e.state)&&finite(e.hours)&&e.hours>0)
  const indicated=list.find(e=>e.state==='indicated')
  const future=list.find(e=>e.state==='elevated')||list.find(e=>e.state==='watch')||list.find(e=>e.state==='low'&&(!indicated||e.id.endsWith('_failure')))
  const timing=e=>Hydraulics.eventNames[e.id]+' · '+Hydraulics.stateNames[e.state].toLowerCase()+' over '+e.hours+' operating h'
  const shortRisk=component?.probabilities?.[8]??component?.probability
  const urgent=component?.status==='critical'||component?.inspect_now===true
  const alert=urgent||component?.status==='warning'||indicated||list.some(e=>e.state!=='low')||(finite(shortRisk)&&shortRisk>=.5&&shortRisk<=1)
  const reported=indicated?'Signs of '+Hydraulics.eventNames[indicated.id].toLowerCase()+(past?' recorded.':'.'):''
  const estimate=Hydraulics.serviceTime(p,component)
  let remaining='Unavailable'
  if(estimate)remaining=estimate.mid===0?(past?'Service was due':'Service due now'):estimate.short==='Under 1 min'?estimate.short:!estimate.planned&&(estimate.over||estimate.life===null)?estimate.lifeText:'About '+estimate.short
  const probability=finite(shortRisk)&&shortRisk>=0&&shortRisk<=1?
    (shortRisk<.01?'<1':shortRisk>.99?'>99':Math.round(100*shortRisk))+'% service risk within 8 h':''
  return {alert,urgent,reported,remaining,planned:estimate?.planned,faultWindow:estimate?.faultWindow,range:estimate?.rangeText,
    future:future?timing(future):probability||'No future risk estimate',
    probability:future?probability:''}
}
export function assess(channels,bundle,row,fields,live,now){
  const rules=Rig.rules, past=!live
  const forecast=forecastFor(bundle,row,live,now)
  const complete=forecast&&channels.every(c=>finite(fields[c.field]))
  const available=complete?forecast:null
  const byPart={}
  const readings=Object.fromEntries(channels.map(c=>[c.key,row&&rules?measurement(c,row,rules,fields):null]))
  for(const key of Object.keys(events)){
    const result=outlook(available,key,past)
    const diagnosis=Hydraulics.diagnostic(available,row,key,past)
    const signals=channels.filter(c=>parts[c.key]===key)
    const hit=available?.patterns?.[key]?.find?.(item=>item.active)
    const trigger=signals.find(c=>c.field===hit?.field)?.key||(hit?.field==='pump_vol_eff_index'?'flow':null)
    const strongest=signals.find(c=>readings[c.key]?.rank===2)||signals.find(c=>readings[c.key]?.rank===1)
    byPart[key]={...result,diagnosis,marker:trigger||strongest?.key||primary[key]}
  }
  return channels.map(c=>{
    const key=parts[c.key], part=partNames[key], a=byPart[key]
    const status={part,tone:'',label:'',reason:'',future:'Forecast unavailable',remaining:'Unavailable',past}
    if(!row||!rules)return {...status,reason:bundle?.mismatch?'Sensor profile mismatch. Readings are paused.':'Waiting for readings from this node.'}
    if(row.can_fault)return {...status,label:'CAN fault',reason:'Communication with the sensor board failed. Check the CAN connection.'}
    const fault=instrument(c,row,rules)
    if(fault)return {...status,tone:'fault',label:'Sensor fault',reason:fault,action:'Restore a valid signal before relying on the forecast.'}
    if(!finite(fields[c.field]))return {...status,label:'No reading',reason:'No valid reading for this channel.'}
    const measured=readings[c.key]
    const significant=measured?.rank>0
    const related=a.marker===c.key
    const pattern=available?.patterns?.[key]?.find?.(p=>p.field===measured?.field&&p.active)
    const duration=pattern?.longest_s>0&&finite(pattern.longest_s)?' Longest spell outside range '+num(pattern.longest_s)+' s.':''
    if(significant){
      status.tone=measured.rank===2||related&&a.urgent?'critical':'warning'
      status.label=words[c.key]
      status.reason=measured.reason+duration
    }else if(a.alert&&related){
      status.tone=a.urgent?'critical':'risk'
      status.label=part+(a.urgent?' alert':' risk')
    }
    if(!available){
      const gap=!row.pump_on?'Pump stopped. Forecasting requires operation under load.':
        row.sensor_ok!==127||row.issues?.length||channels.some(x=>!finite(fields[x.field]))?'Sensor checks pending. The component forecast is paused.':
        'No matching trained forecast for this reading.'
      status.reason=status.reason||gap
      if(significant)status.future=gap
      return status
    }
    const explain=a.diagnosis?.reason||a.reported||(a.alert?'The cloud flagged the combined readings. No single cause was identified.':'No abnormal pattern reported for this component.')
    status.reason=status.reason||explain
    if(a.reported&&!status.reason.includes(a.reported))status.reason+=' '+a.reported
    if((a.alert||significant)&&!past)status.action=Hydraulics.actionFor(key,a.urgent||measured?.rank===2)+'.'
    return {...status,future:a.future,probability:a.probability,remaining:a.remaining,planned:a.planned,faultWindow:a.faultWindow,range:a.range,trained:true}
  })
}
