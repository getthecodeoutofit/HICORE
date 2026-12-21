// Shared by the five machine views, the archive and the full forecast page.
window.Assessment = (() => {
  const horizons=[8,50,250,1000]
  const targets=['pump_failure','filter_failure','pump_wear','filter_clogging','oil_degradation']
  const keys=['oil_temp_c','flow_lpm','oil_cleanliness_iso4um','oil_level_pct','vibration_rms_mms','filter_dp_bar','pump_dp_bar']
  const tracked=p=>!!p?.trained && /^hicore-7-xgb-lstm-/.test(p.model_version||'') && Number.isSafeInteger(p.observed_ms) && !!p.events
  const available=p=>tracked(p)&&Array.isArray(p.curve)&&p.curve.some(v=>horizons.includes(v?.hours))
  const loaded=r=>!!r?.pump_on&&r.flow_lpm>=60&&r.oil_temp_c>=40&&r.pump_dp_bar>=80
  const time=t=>new Date(t).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'medium'})
  function matches(p,r,id){
    return available(p)&&p.asset_id===id&&r?.asset_id===id&&r.ts_epoch_ms===p.observed_ms&&
      loaded(r)&&r.sensor_ok===127&&!r.issues?.length&&!r.can_fault&&
      !!p.profile_hash&&r.profile_hash===p.profile_hash&&!!p.thresholds_hash&&r.thresholds_hash===p.thresholds_hash&&
      p.stream===r.source+'/'+r.fw_version&&keys.every(k=>Number.isFinite(r[k]))
  }
  function reason(p,l){
    if(l?.can_fault||l?.issues?.length||l&&l.sensor_ok!==127)return 'Check sensor readings'
    if(l?.pump_on===false||l?.flow_lpm===0)return 'Waiting for flow'
    if(l?.oil_temp_c<40)return 'Oil below 40 °C'
    if(l?.flow_lpm<60)return 'Flow below 60 L/min'
    if(l?.pump_dp_bar<80)return 'Pump differential below 80 bar'
    const msg={'Unchanging readings':'Readings unchanged','Sensor or operating gap':'Gap in operation',
      'Waiting for warm hydraulics under load':'Waiting for warm load','Out-of-profile readings':'Outside model range'}
    return Object.hasOwn(msg,p?.reason)?msg[p.reason]:(p?.window_s===30||!p?'Collecting 30 s of readings':'Insufficient operating data')
  }
  function model(p){
    if(!tracked(p))return 'Awaiting estimate'
    return 'XGBoost + LSTM'+(p.window_s===30||p.model_version.includes('-30s-')?' · 30 s':p.model_version==='hicore-7-xgb-lstm-b88cd780f5da'?' · 90 s':'')
  }
  function risk(p){
    if(!tracked(p))return ''
    const order=['indicated','elevated','watch']
    const ranked=targets.filter(k=>order.includes(p.events[k]?.state)).sort((a,b)=>{
      const rank=k=>(k.endsWith('_failure')&&p.events[k].state!=='watch'?-4:0)+order.indexOf(p.events[k].state)
      return rank(a)-rank(b)
    })
    const key=ranked[0], e=p.events[key]
    if(!e)return targets.every(k=>p.events[k]?.state==='low')?'Low risk':'Awaiting estimate'
    return Hydraulics.eventNames[key]+(e.state==='indicated'?' · indicated':e.state==='watch'?' · watch':' risk')+
      (e.state!=='indicated'&&Number.isFinite(e.hours)?' · '+e.hours+' h':'')
  }
  const fmt=x=>Number.isFinite(x)?Math.round(x).toLocaleString('en-IN'):'—'
  function life(p,k){
    const c=p?.components?.[k],q=c?.rul
    if(!p?.trained||!Number.isFinite(c?.rul_h)||c.rul_h<0)return {text:'—',range:''}
    const text=c.rul_h===0?'Due now':c.rul_h<1?'<1 h':fmt(c.rul_h)+' h'
    const range=Number.isFinite(q?.q10)&&Number.isFinite(q?.q90)&&q.q10>=0&&q.q10<=c.rul_h&&q.q90>=c.rul_h&&Math.round(q.q90)>Math.round(q.q10)
      ?fmt(q.q10)+'–'+fmt(q.q90)+' h':''
    return {text,range}
  }
  function values(p,k){
    return horizons.map(h=>({hours:h,v:p?.curve?.find(x=>x.hours===h)?.[k]})).filter(({v})=>
        Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)&&v[0]<=v[1]&&v[1]<=v[2])
  }
  function future(el,p,key,unit){
    const rows=available(p)?values(p,key):[]
    el.hidden=!rows.length
    const num=x=>Number(x.toFixed(2)).toLocaleString('en-IN',{maximumFractionDigits:2})
    const s=rows.map(({hours,v})=>'<div><span>+'+fmt(hours)+' h</span><strong>'+num(v[1])+' <small>'+unit+'</small></strong><small>'+num(v[0])+' – '+num(v[2])+'</small></div>').join('')
    if(el.innerHTML!==s)el.innerHTML=s
  }
  function service(el,p,past=false){
    const complete=available(p)
    const html=['pump','filter','oil'].map(k=>{
      const {text,range}=life(complete?p:null,k)
      const state=complete?p.components?.[k]?.status:''
      const term=state==='critical'?(past?'Urgent':'Inspect now'):state==='warning'?(past?'Service advised':'Plan service'):state==='healthy'?'Routine':'Pending'
      return '<div class="window-item '+(state==='critical'?'urgent':state==='warning'?'plan':'')+'"><span>'+Hydraulics.names[k]+'</span><b>'+term+'</b><strong>'+text.replace('<','&lt;')+'</strong><small>'+(range?'Range '+range:complete?'Estimated remaining':'No estimate')+'</small></div>'
    }).join('')
    if(el.innerHTML!==html)el.innerHTML=html
  }
  // Only display prior estimates beside their exact input. Never apply
  // previous scores to the current alert, owner banner or booking decision.
  async function saved(id,at,signal,start,progress){
    if(!/^hicore-node-[1-5]$/.test(id))throw Error('Unknown machine')
    async function page(kind,before){
      const q=new URLSearchParams({kind,machine:id,before:String(before)})
      const response=await fetch('/api/data?'+q,{signal:AbortSignal.any([signal,AbortSignal.timeout(12000)]),cache:'no-store'})
      if(!response.ok)throw Error('Unable to load stored observations')
      const rows=await response.json()
      if(!Array.isArray(rows)||rows.some(r=>r.asset_id!==id||!Number.isSafeInteger(r.ts_epoch_ms)||r.ts_epoch_ms>before))throw Error('Mismatched observation')
      return rows.filter(r=>r.ts_epoch_ms>0).sort((a,b)=>b.ts_epoch_ms-a.ts_epoch_ms)
    }
    let cursor=at||start||Math.floor(window.HC?.api?.now?.()||Date.now())+5000
    for(let i=0;i<(at?1:6);i++){
      progress?.(i)
      const preds=await page('predictions',cursor)
      const candidates=preds.filter(p=>available(p)&&p.ts_epoch_ms===p.observed_ms&&(!at||p.observed_ms===at))
      if(candidates.length){
        const rows=await page('history',candidates[0].observed_ms)
        for(const prediction of candidates){
          const live=rows.find(r=>matches(prediction,r,id))
          if(live)return {bundle:{asset_id:id,prediction,live,history:rows.filter(r=>r.ts_epoch_ms<=live.ts_epoch_ms).reverse()}}
        }
      }
      if(at||preds.length<120)return {}
      cursor=preds.at(-1).ts_epoch_ms-1
    }
    return {cursor}
  }
  return {horizons,loaded,tracked,available,matches,reason,model,risk,life,values,service,future,saved,time}
})()
