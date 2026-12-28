window.Rig = (() => {
  let spec, config, names
  const cache=new Map()
  const ready=fetch('spec.json').then(r=>r.json()).then(d=>{
    config=d
    spec=d.spec
    const byField=new Map(HC.rigChannels.map(c=>[c[4],c]))
    names=spec.fields.map(k=>byField.get(k)?.[1])
  })
  const states=['healthy','warning','critical']
  const stamp=ms=>new Date(ms).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'medium'})
  const validRisk=v=>Number.isFinite(v)&&v>=0&&v<=1
  const risk=c=>c.probabilities?.[8]??c.probability
  const partName={pump:'Pump',filter:'Filter',oil:'Hydraulic oil'}
  const source=m=>m.bundle?.online?'Reporting':'Offline'
  const hours=n=>n+' '+(n===1?'hour':'hours')
  const serviceTime=window.Hydraulics.serviceTime
  function parts(m){
    const p=m.sensor?null:m.bundle?.currentForecast
    return ['pump','filter','oil'].map(key=>{
      const c=p?.components?.[key]
      const rank=c?.evidence?.conflict?-1:Math.max(states.indexOf(c?.status),p?.trained&&!c?.evidence&&c&&validRisk(risk(c))&&risk(c)>=.5?1:-1)
      return {key,c,name:partName[key],rank,time:serviceTime(p,c)}
    })
  }
  function overviewParts(m,archived){
    const row=archived?.row||m.bundle?.live
    const valid=!m.sensor&&row?.pump_on&&row.sensor_ok===127&&!row.can_fault&&!row.issues?.length
    return parts(archived?{bundle:{currentForecast:archived.p}}:m).map(part=>({
      ...part,reading:valid?Hydraulics.partRank(part.key,row,config):-1
    }))
  }
  function focus(m){
    if(!m.bundle?.online||m.sensor||m.st==='nd')return
    const warning=m.st==='act'||m.st==='plan'
    return parts(m).filter(x=>warning?x.rank>0:x.rank===0&&x.time)
      .sort((a,b)=>b.rank-a.rank||(a.time?.mid??Infinity)-(b.time?.mid??Infinity))[0]
  }
  function outlook(m){
    const x=focus(m)
    if(x?.rank===2)return x.name+' needs inspection now.'
    if(!x?.time)return x?.rank>0?Hydraulics.actionFor(x.key,false)+'.':''
    if(x.time.planned)return x.name+' check '+(x.time.mid?'within '+x.time.short:'due now')+'.'
    if(x.time.noDeadline)return (x.rank?Hydraulics.actionFor(x.key,false)+'. ':x.name+' · ')+'Estimated part life '+x.time.short+'.'
    const {when,rangeText}=x.time
    const bounds=rangeText?' ('+rangeText+')':''
    return x.rank?x.name+' needs service '+when+bounds+'.':'Next service expected '+when+'.'
  }
  const healthBand=window.Hydraulics.healthBand
  // Keep archived records separate from the live assessment and all booking rules.
  function savedForecast(b){
    const p=b?.prediction
    if(!b||(b.online&&!b.staleForecast)||b.mismatch||!p?.trained||!/^hicore-7-xgb-lstm-/.test(p.model_version)||
      p.asset_id!==b.asset_id||p.profile_hash!==config.profile_hash||p.thresholds_hash!==config.thresholds_hash||
      !Number.isSafeInteger(p.observed_ms)||p.observed_ms>HC.api.now()||!p.events)return null
    const row=b.history.find(r=>r.ts_epoch_ms===p.observed_ms&&r.asset_id===b.asset_id)
    if(!row?.pump_on||window.Hydraulics.readingIssue(row,config)||row.can_fault||row.sensor_ok!==127||row.issues?.length||
      row.profile_hash!==p.profile_hash||row.thresholds_hash!==p.thresholds_hash||
      row.source+'/'+row.fw_version!==p.stream||!spec.fields.every(k=>Number.isFinite(row[k])))return null
    const components=p.components||{}
    const rank=Math.max(states.indexOf(row.status),states.indexOf(p.status),
      ...Object.values(components).map(c=>states.indexOf(c?.status)),row.fault_flag?1:-1)
    const score=Object.values(components).some(c=>c&&validRisk(risk(c)))?healthBand(rank,components,p):null
    return {row,p,score}
  }
  function map(b){
    const id=b.asset_id
    const saved=cache.get(id)
    const belongs=r=>r&&(!r.asset_id||r.asset_id===id)&&Number.isSafeInteger(r.ts_epoch_ms)&&r.ts_epoch_ms>0
    let l=belongs(b.live)?b.live:null,p=b.prediction
    // Never let another node, or a clock far in the future, poison this node's cache.
    if(p && ((p.asset_id && p.asset_id!==id) || !Number.isSafeInteger(p.observed_ms) ||
      p.observed_ms>HC.api.now()+5000))p=null
    if(l&&saved?.live?.ts_epoch_ms>l.ts_epoch_ms&&saved.live.ts_epoch_ms<=HC.api.now()+5000)l=saved.live
    if(p&&saved?.prediction?.observed_ms>p.observed_ms&&saved.prediction.stream===p.stream&&
      saved.prediction.profile_hash===p.profile_hash&&saved.prediction.thresholds_hash===p.thresholds_hash&&
      saved.prediction.observed_ms<=l?.ts_epoch_ms)p=saved.prediction
    const mismatch=l && (l.profile_hash!==config.profile_hash||l.thresholds_hash!==config.thresholds_hash)
    const rows=new Map()
    for(const r of [...(saved?.history||[]),...(Array.isArray(b.history)?b.history:[]),l]){
      if(belongs(r)&&r.ts_epoch_ms<=HC.api.now()+5000&&r.profile_hash===config.profile_hash&&(!r.thresholds_hash||r.thresholds_hash===config.thresholds_hash))rows.set(r.ts_epoch_ms,r)
    }
    const history=[...rows.values()].sort((a,b)=>a.ts_epoch_ms-b.ts_epoch_ms).slice(-90)
    const hybrid=/^hicore-7-xgb-lstm-/.test(p?.model_version||'')
    const issue=window.Hydraulics.readingIssue(l,config)
    const complete=l && spec.fields.every(k=>Number.isFinite(l[k]))
    const aligned=complete && !issue && l?.pump_on && l?.sensor_ok===127 && !l?.can_fault && !l?.issues?.length &&
      p?.thresholds_hash===config.thresholds_hash && p?.profile_hash===config.profile_hash &&
      p?.asset_id===id && p?.stream===l.source+'/'+l.fw_version &&
      p?.observed_ms<=l.ts_epoch_ms && l.ts_epoch_ms-p.observed_ms<=15000
    const now=HC.api.now()
    const timely=ts=>Number.isSafeInteger(ts)&&ts<=now+5000&&now-ts<=30000
    const candidate=hybrid ? aligned&&p.trained&&p.events ? {events:p.events,version:p.model_version,synthetic_training:true,observed_ms:p.observed_ms}:null :
      p?.model_version==='seven-warmup'?null:b.hydraulic_outlook
    const outlook=candidate && timely(candidate.observed_ms) && complete && !issue && l.pump_on && l.sensor_ok===127 && !l.can_fault && !l.issues?.length &&
      candidate.observed_ms<=l.ts_epoch_ms &&
      l.ts_epoch_ms-candidate.observed_ms<=15000 ? candidate : null
    cache.set(id,{history,live:l,prediction:p,outlook})
    const recent=ts=>Number.isFinite(ts)&&ts<=now+5000&&now-ts<=120000
    const online=!mismatch && recent(l?.ts_epoch_ms)
    const assessment=online && timely(p?.observed_ms) && p.profile_hash===config.profile_hash &&
      (!p.asset_id||p.asset_id===id) && (hybrid||p.model_version==='seven-warmup'?aligned:
        !/^persistence/i.test(p.model_version||'')&&p.observed_ms<=l.ts_epoch_ms&&l.ts_epoch_ms-p.observed_ms<=15000) ? p : null
    const currentForecast=assessment?.trained===true?assessment:null
    const staleForecast=online&&aligned&&hybrid&&p.trained&&!timely(p.observed_ms)&&now-p.observed_ms>30000
    const bundle={...b,staleForecast,live:l,prediction:p,history,mismatch,assessment,currentForecast,online,outlook:online?outlook:null}
    const result={machine_id:id,condition:'nodata',bundle,last_reading_at:l?.timestamp||history.at(-1)?.timestamp}
    if(!online)return result
    const comps=assessment?.components||{}
    const scores=Object.fromEntries(Object.entries(comps).filter(([k,c])=>currentForecast?.trained&&partName[k]&&c&&validRisk(risk(c))).map(([k,c])=>[k,risk(c)]))
    const part=Object.keys(scores).sort((a,b)=>scores[b]-scores[a])[0]
    const readings=readingsFor(l)
    const issues=(l.issues||[]).filter(x=>/^(flat|invalid|spike):/.test(x))
    const invalid=spec.fields.filter((k,i)=>Number.isInteger(l.sensor_ok)&&!(l.sensor_ok & (1<<i)) ||
      ((hybrid||Object.hasOwn(l,k))&&l.sensor_ok===127&&!Number.isFinite(l[k])) || issues.some(x=>x.endsWith(':'+k)))
    const sensorIssue=issue||invalid.length||l.can_fault
    const rank=Math.max(states.indexOf(l.status),sensorIssue?-1:states.indexOf(assessment?.status),
      ...Object.values(comps).map(c=>sensorIssue?-1:states.indexOf(c?.status)),
      !sensorIssue&&(l.fault_flag||(!currentForecast?.components?.[part]?.evidence&&scores[part]>=.5))?1:-1)
    if(issue)result.sensor_fault={sensor:'Pressure and flow',value:issue,reason:issue}
    else if(l.can_fault)result.sensor_fault={sensor:'CAN',value:'CAN fault',reason:'The gateway lost communication with the sensor board. Check the CAN link.'}
    else if(sensorIssue)result.sensor_fault={
      sensor:invalid.map(k=>names[spec.fields.indexOf(k)]).join(', '),
      value:issues.join(', ')||'Check connection',reason:'Verify the connection and readings. Some values may be held from earlier readings.'}
    const condition=['ok','plan','act'][rank]||'nodata'
    const affected=rank>0&&!sensorIssue?focus({bundle,st:condition}):null
    return Object.assign(result,{readings,part_scores:scores,condition,
      health:currentForecast?.trained&&part&&!result.sensor_fault?healthBand(rank,comps,currentForecast):null,
      assessed_at:l.timestamp,inspect_now:rank===2,problem:affected?.key||null,
      note:''})
  }
  function summary(m){
    if(m.bundle.mismatch)return 'Readings paused. Contact HICORE support.'
    if(!m.bundle.online)return 'Not connected'
    if(m.sensor)return m.sensor==='CAN'?'CAN communication fault':m.sensor+' · Check the sensor'
    if(m.bundle.staleForecast)return 'Waiting for fresh readings'
    if(m.st==='ok'&&!m.bundle.currentForecast)return !m.bundle.live?.pump_on?'Pump stopped':window.Hydraulics.collecting(m.bundle.assessment)
    const label=m.st==='act'?'Act now':m.st==='plan'?'Plan service':m.st==='ok'?'All normal':'Waiting for readings'
    return [label,...parts(m).filter(x=>x.rank>0).map(x=>x.name)].join(' · ')
  }
  function validReading(r,k,index){
    return !!r && !!names[index] && Number.isFinite(r[k]) && !r.can_fault &&
      (!Number.isInteger(r.sensor_ok)||!!(r.sensor_ok&(1<<index))) &&
      !(r.issues||[]).some(s=>/^(flat|invalid|spike):/.test(s)&&[spec.fields[index],spec.raw[index]].includes(s.split(':')[1]))
  }
  function readingsFor(row){
    return Object.fromEntries(HC.rigChannels.map(([,,,,k])=>[k,validReading(row,k,spec.fields.indexOf(k))?row[k]:null]))
  }
  function lastFault(b){
    const row=b?.live || b?.history?.at(-1)
    if(!b?.online && row?.can_fault)
      return 'Last packet ('+stamp(row.ts_epoch_ms)+') reported a CAN communication fault. Check the gateway and sensor board.'
    return ''
  }
  function init(refresh){
    let ws,timer,stopped=false
    const retry=ms=>{if(!stopped)timer=setTimeout(connect,ms)}
    async function connect(){
      try{
        const res=await fetch('/api/data?kind=socket',{cache:'no-store',signal:AbortSignal.timeout(12000)})
        const data=res.ok?await res.json():null
        if(stopped)return
        if(!data?.url){retry(30000);return}
        ws=new WebSocket(data.url)
        ws.onmessage=()=>{if(!stopped)refresh()}
        ws.onclose=()=>retry(15000)
      }catch{retry(30000)}
    }
    connect()
    return ()=>{stopped=true;clearTimeout(timer);ws?.close()}
  }
  return {ready,lastFault,reset:()=>cache.clear(),get rules(){return config},map,overviewParts,init,summary,readingsFor,savedForecast,outlook,source,focus,parts}
})()
