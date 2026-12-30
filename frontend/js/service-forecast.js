/* Shared, read-only presentation of the AWS and offline seven-channel response. */
window.Hydraulics = (() => {
  const keys=['pump','filter','oil']
  const names={pump:'Hydraulic pump',filter:'Return filter',oil:'Hydraulic oil'}
  const label={healthy:'Healthy',warning:'Plan service',critical:'Act now'}
  const hours=[8,50,250,1000]
  const valid=n=>Number.isFinite(n)&&n>=0
  const roundHours=h=>Math.round(h)
  const hourNumber=n=>n.toLocaleString('en-IN',{maximumFractionDigits:n<1?2:0})
  function fmt(n){
    if(n===0)return 'Due now'
    if(n>=24)return roundHours(n).toLocaleString('en-IN')+' h'
    const mins=Math.round(n*60),h=Math.floor(mins/60)
    return mins<1?'Under 1 min':[h&&h+' h',mins%60&&mins%60+' min'].filter(Boolean).join(' ')
  }
  function scoreLabel(score){
    return '<span class="pf-health">Condition score <strong>'+(valid(score)?score:'—')+'</strong> / 100</span>'
  }
  function scores(c){
    const pc=v=>!valid(v)||v>1?'—':v<.01?'&lt;1%':v>.99?'&gt;99%':Math.round(v*100)+'%'
    return '<div class="pf-caption">Risk of reaching the service limit by</div><dl class="pf-risk">'+
      hours.map(h=>'<div class="pf-tile"><dt>'+h.toLocaleString('en-IN')+' h</dt><dd>'+pc(c?.probabilities?.[h])+'</dd></div>').join('')+'</dl>'
  }
  function actionFor(key,urgent){
    return urgent?({pump:'Inspect the pump now',filter:'Inspect the filter now',oil:'Check the oil now'})[key]||'Inspect now':
      ({pump:'Plan a pump inspection',filter:'Plan a filter inspection',oil:'Arrange an oil test'})[key]||'Plan an inspection'
  }
  function render(time,c,rank,past=false,key){
    const urgent=rank===2||c?.inspect_now
    const remaining=time?.lifeText||'—'
    const title=time?.planned?'Next inspection':'Estimated range'
    const check=time?.planned?(urgent?'0 h':time.short):time?.rangeText||'—'
    const action=past?'':urgent?actionFor(key,true)+' · 0 h to inspection':rank>0?actionFor(key,false):'Continue routine checks'
    return '<div class="pf-card"><dl class="pf-estimates">'+
      '<div class="pf-tile"><dt>Est. remaining life</dt><dd class="pf-hours">'+remaining+'</dd>'+(time?.rough?'<dd class="pf-rough">Likely '+time.rough+'</dd>':'')+'</div>'+
      '<div class="pf-tile"><dt>'+title+'</dt><dd>'+check+'</dd></div></dl>'+
      scores(c)+(action?'<div class="pf-action'+(rank===2?' urgent':'')+'">'+action+'</div>':'')+'</div>'
  }
  function healthBand(rank,comps,p){
    if(rank<0)return null
    const parts=Object.values(comps)
    const scores=parts.map(c=>c?.health_score).filter(x=>valid(x)&&x<=100)
    if(scores.length)return Math.round(Math.min(...scores))
    if(p?.health_score!=null)return null
    // Older archives have no calibrated score. Never infer wear from browser history.
    if(rank===2)return 0
    const estimates=parts.map(c=>hours.map(h=>c?.probabilities?.[h]))
      .filter(r=>r.every(x=>valid(x)&&x<=1))
      .map(([a,b,c,d])=>Math.round(100*(1-.45*a-.30*b-.20*c-.05*d)))
    if(estimates.length)return Math.min(rank===1?50:100,...estimates)
    // Older saved forecasts may only have short-term risk bands.
    const likely=h=>Object.values(comps).some(c=>{
      const v=c?.probabilities?.[h]
      return valid(v)&&v<=1&&v>=.5
    })
    if(likely(8))return 25
    if(rank===1||likely(50))return 50
    return likely(250)?75:100
  }
  const eventNames={pump_wear:'Pump wear',pump_failure:'Pump failure',filter_clogging:'Filter clogging',
    filter_failure:'Filter failure',oil_degradation:'Hydraulic oil quality decline'}
  const stateNames={low:'Low risk',watch:'Watch',elevated:'Elevated risk',indicated:'Signs now'}
  const eventState=(state,past)=>past&&state==='indicated'?'Signs recorded':stateNames[state]
  const eventTiming=(state,h,past)=>state==='indicated'?(past?'At last assessment':'Latest readings'):
    (past?'Following ':'Next ')+h+' operating h'
  function eventView(p,id,past=false){
    const e=p?.events?.[id],c=p?.components?.[id.split('_')[0]]
    if(!e||!Object.hasOwn(stateNames,e.state)||!valid(e.hours))return null
    if(c?.evidence?.conflict)return {state:'watch',text:'Unconfirmed',when:'Conflicting readings'}
    const score=e.by_horizon_score
    const scored=valid(score)&&score<=1
    const value=scored?(score<.01?'&lt;1':score>.99?'&gt;99':String(Math.round(100*score))):''
    const when=scored?(past?'Following ':'Next ')+e.hours+' h · risk score '+value+'/100':eventTiming(e.state,e.hours,past)
    return {state:e.state,text:eventState(e.state,past),when}
  }
  function readingIssue(row,config){
    if(!row||!config?.profile)return ''
    const p=row.pump_dp_bar,q=row.flow_lpm
    if(!valid(p)||!valid(q))return ''
    if(p>config.profile.relief)return 'Pressure exceeds the machine profile. Check pressure, flow and units'
    if(p===0&&q>=60)return 'Flow with zero pump pressure. Check both readings'
    const expected=reference('flow_lpm',row,config)?.value
    if(expected>0&&q>1.2*expected)return 'Flow exceeds the pressure profile. Check both readings and units'
    return ''
  }
  const signals={
    pump:['pump_dp_bar','flow_lpm','vibration_rms_mms'],
    filter:['filter_dp_bar','flow_lpm','oil_cleanliness_iso4um'],
    oil:['oil_temp_c','oil_level_pct','oil_cleanliness_iso4um']
  }
  const measurements={
    pump_dp_bar:['Pump pressure difference','bar',2],flow_lpm:['Oil flow','L/min',1],
    vibration_rms_mms:['Pump vibration','mm/s',2],filter_dp_bar:['Filter pressure drop','bar',2],
    oil_cleanliness_iso4um:['Oil contamination','ISO (est.)',1],oil_temp_c:['Oil temperature','°C',1],
    oil_level_pct:['Hydraulic oil level','%',1]
  }
  // Reference flow is interpolated at the observed pressure using the active machine profile.
  function reference(field,row,config){
    if(!config||!row)return null
    if(field==='flow_lpm'){
      const p=row.pump_dp_bar,curve=config.profile?.expected_flow
      if(!(p>=80)||!Array.isArray(curve))return null
      for(let i=1;i<curve.length;i++){
        const [x,y]=curve[i-1],[x1,y1]=curve[i]
        if(x<=p&&p<=x1)return {value:y+(y1-y)*(p-x)/(x1-x),kind:'expected'}
      }
      return null
    }
    const limit=config.thresholds?.[field]
    if(field==='filter_dp_bar'&&(!row.pump_on||row.oil_temp_c<40&&row.filter_dp_bar<config.profile?.bypass))return null
    return limit?{value:limit[0],kind:limit[2]>0?'below':'above'}:null
  }
  function why(key,row,config,past=false){
    const readings=signals[key].map(field=>{
      const [name,unit,dp]=measurements[field], value=row?.[field]
      const ref=reference(field,row,config)
      const known=Number.isFinite(value)
      const current=known?value.toFixed(dp)+' <small>'+unit+'</small>':'—'
      let comparison='',warning=''
      if(known&&ref?.value>0){
        const expected=ref.kind==='expected'
        const prefix=expected?'Expected':ref.kind==='below'?'Limit &lt;':'Limit &gt;'
        comparison=prefix+' '+ref.value.toFixed(dp)+' '+unit
        if(expected){
          if(value>1.2*ref.value)warning='Check flow'
          else if(value/ref.value<=config.thresholds?.pump_vol_eff_index?.[0])warning='Low flow'
        }else if(ref.kind==='below'&&value>=ref.value)warning='High'
        else if(ref.kind==='above'&&value<=ref.value)warning='Low'
      }
      if(field==='pump_dp_bar'&&known&&value>config?.profile?.relief){
        warning='Check pressure'
        comparison='Profile limit '+config.profile.relief+' bar'
      }
      return '<div class="pf-tile pf-reading'+(warning?' flagged':'')+'"><dt>'+name+'</dt>'+
        '<dd><strong>'+current+'</strong>'+(comparison?'<span>'+comparison+'</span>':'')+'</dd>'+
        (warning?'<dd class="pf-flag">'+warning+'</dd>':'')+'</div>'
    }).join('')
    return '<div><div class="pf-caption">'+(past?'Recorded':'Latest')+' readings</div><dl class="pf-readings">'+readings+'</dl></div>'
  }
  // These are measured associations and candidate checks, not causal attributions.
  const checks = {
    vibration_rms_mms:['Pump vibration','mm/s','Verify the sensor mount, then check pump bearings and coupling alignment.'],
    pump_vol_eff_index:['Flow vs expected','×','Check inlet restriction and pump leakage at comparable load.'],
    filter_dp_bar:['Filter pressure drop','bar','Compare the pressure drop at similar flow and temperature. Check the filter and bypass valve.'],
    oil_level_pct:['Oil level','%','Verify level and sensor calibration. Look for leaks.'],
    oil_temp_c:['Oil temperature','°C','Verify the temperature probe and cooler airflow.'],
    oil_cleanliness_iso4um:['Contamination','ISO est.','Confirm with an oil sample. Check the breather and filter.']
  }
  const targets={pump:['pump_failure','pump_wear'],filter:['filter_failure','filter_clogging'],oil:['oil_degradation']}
  const fallback={pump:'vibration_rms_mms',filter:'filter_dp_bar',oil:'oil_cleanliness_iso4um'}
  const num=v=>Number.isFinite(v)?String(+v.toFixed(2)):'—'
  const safe=t=>String(t).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  function patternText(e,past){
    const subject={vibration_rms_mms:'High pump vibration',pump_vol_eff_index:'Low flow for the pump pressure',
      filter_dp_bar:'High pressure drop across the filter',oil_level_pct:'Low oil level',
      oil_temp_c:'High oil temperature',oil_cleanliness_iso4um:'High oil contamination'}[e.field]
    const span=e.episodes>1?e.episodes+' times in '+num(e.window_s)+' s':
      e.longest_s>0?'for '+num(e.longest_s)+' s':e.hits===1?'on one reading':'on repeated readings'
    return subject+' '+span+(e.active?'':past?' · back in range at that reading':' · now back in range')
  }
  function patternHits(p,key){
    return (Array.isArray(p.patterns?.[key])?p.patterns[key]:[]).filter(e=>Object.hasOwn(checks,e.field)&&
      [e.current,e.limit,e.extreme,e.hits,e.episodes,e.longest_s,e.total_s,e.window_s].every(Number.isFinite))
  }
  function diagnostic(p,row,key,past=false){
    if(!p||!row||!targets[key])return null
    const hits=patternHits(p,key)
    const primary=hits.find(e=>e.active&&e.persistent)||hits.find(e=>e.active)||hits[0]
    const event=targets[key].find(id=>p.trained&&['indicated','elevated'].includes(p.events?.[id]?.state))
    const component=p.components?.[key]
    const facts=component?.evidence
    const signalText={flow_loss:'falling flow under load',heat:'excess heat',vibration:'higher vibration',
      contamination:'rising contamination',level_loss:'falling oil level',restriction:'higher filter resistance'}
    const observed=(facts?.signals||[]).filter(k=>Object.hasOwn(signalText,k)).map(k=>signalText[k])
    const duration=facts?.trend?.seconds||facts?.seconds
    const pattern=facts?.watch&&observed.length?observed.join(' and ')+(duration>=1?' over '+Math.round(duration)+' s':''):''
    const risk=component?.status==='critical'||component?.status==='warning'
    if(!primary&&!event&&!risk)return null
    const field=primary?.field||fallback[key]
    const [name,unit,step]=checks[field]
    const state=event&&p.events[event]
    const current=targets[key].find(id=>p.trained&&p.events?.[id]?.state==='indicated')
    const future=targets[key].find(id=>p.trained&&p.events?.[id]?.state==='elevated'&&Number.isFinite(p.events[id].hours)&&p.events[id].hours>0)
    const title=facts?.service?.scheduled_due&&!primary&&!event&&!pattern?names[key]+' scheduled check due':current==='oil_degradation'?'Signs of oil degradation':current?'Signs of '+eventNames[current].toLowerCase():
      primary?.field==='pump_vol_eff_index'?'Low flow for the pump pressure':
      primary?name+(primary.active?' outside normal range':' back in range'):
      pattern&&!future?names[key]+' condition changing':
      future?eventNames[future]+' risk':names[key]+' needs attention'
    const forecast=future?'Elevated risk of '+eventNames[future].toLowerCase()+
      (past?' in the following ':' within ')+num(p.events[future].hours)+' operating hours':''
    const deficit=primary?.field==='pump_vol_eff_index'&&primary.extreme>=0&&primary.extreme<1?
      'Up to '+num((1-primary.extreme)*100)+'% below expected flow':''
    const reason=[primary&&patternText(primary,past),deficit,pattern&&pattern[0].toUpperCase()+pattern.slice(1)].filter(Boolean).join(' · ')
    const evidence=hits.map(e=>{
      const [label,u]=checks[e.field]
      const dir=['oil_level_pct','pump_vol_eff_index'].includes(e.field)?'lowest':'peak'
      return {label,reading:dir+' '+num(e.extreme)+' '+u+' · warning at '+num(e.limit)+' '+u,
        pattern:patternText(e,past)}
    })
    if(pattern)evidence.push({label:'Compared with normal operation',reading:pattern,pattern:'Check under a similar load.'})
    if(!evidence.length)evidence.push({label:names[key],reading:'Combined readings',pattern:facts?.watch?'Recent change under review.':'No recent limit crossing recorded.'})
    const generated=row.filter_dp_source==='random'||row.pump_dp_source==='random'
    const replay=row.fw_version==='wroom-v6-replay'
    const origin=replay?'Reference sequence':generated?'Generated pressure · '+[row.filter_dp_source==='random'?'filter':'',row.pump_dp_source==='random'?'pump':''].filter(Boolean).join(' and '):row.fw_version?.startsWith('wroom-v6-')?'Pressure from controls':''
    const confirm=primary&&!primary.persistent&&!risk&&!event
    const first=confirm?'Check for another crossing under similar load.':step
    return {key,title,forecast,reason,evidence,first,origin,priority:(component?.status==='critical'?8:0)+(event?.includes('failure')?4:event?3:primary?.persistent?2:risk?1:0),
      token:key+'-'+(event||field)+'-'+(state?.state||(primary?.persistent?'pattern':'limit'))+'-'+component?.status,
      notify:!!event||hits.some(e=>e.persistent)||component?.status==='critical'||(risk&&p.trained&&!primary)}
  }
  function relationship(key,row,history){
    const good=r=>r?.pump_on&&r.sensor_ok===127&&!r.can_fault&&!r.issues?.length
    if(!good(row))return ''
    const {filter_dp_norm:drop,pump_vol_eff_index:flow,oil_temp_c:temp,oil_level_pct:level,
      vibration_rms_mms:vib,oil_cleanliness_iso4um:oil,pump_dp_bar:pressure}=row
    let first=row
    for(let i=history.length-1;i>=0;i--){
      const prior=history[i]
      if(prior.ts_epoch_ms>=first.ts_epoch_ms)continue
      if(!good(prior)||first.ts_epoch_ms-prior.ts_epoch_ms>15000||row.ts_epoch_ms-prior.ts_epoch_ms>32000||
        ['asset_id','source','fw_version','profile_hash','thresholds_hash'].some(k=>row[k]!==prior[k]))break
      first=prior
    }
    const seconds=Math.round((row.ts_epoch_ms-first.ts_epoch_ms)/1000)
    const span=seconds>=10?'Over '+seconds+' s · ':''
    const pair=(field,factor=1)=>((span&&valid(first[field]))?num(first[field]*factor)+' → ':'')+num(row[field]*factor)
    if(key==='filter'&&valid(drop)&&valid(temp)&&temp>=40&&row.flow_lpm>0)
      return span+'Adjusted pressure drop '+pair('filter_dp_norm')+' bar. A sustained rise after correcting for flow and oil temperature points to filter restriction.'
    if(key==='pump'&&valid(flow)&&pressure>=80&&valid(vib)&&valid(temp))
      return span+'Flow vs expected at load '+pair('pump_vol_eff_index',100)+'%. Vibration '+pair('vibration_rms_mms')+' mm/s. Oil '+pair('oil_temp_c')+' °C. Check for falling flow alongside rising vibration or heat.'
    if(key==='oil'&&valid(oil)&&valid(level)&&valid(temp))
      return span+'Contamination ISO '+pair('oil_cleanliness_iso4um')+', temperature '+pair('oil_temp_c')+' °C, level '+pair('oil_level_pct')+'%. Look for sustained contamination or heat together with falling level.'
    return ''
  }
  function pumpObservation(e,past){
    const flow=e.field==='pump_vol_eff_index'
    const label=flow?'Oil flow':'Vibration'
    const condition=flow?'Low':'High'
    const duration=s=>s<1?'under a second':Math.round(s)===1?'1 second':Math.round(s)===60?'1 minute':Math.round(s)+' seconds'
    const reading=past?'the last reading':'the latest reading'
    const span=e.episodes>1?e.episodes+' times in '+duration(e.window_s):
      e.longest_s>0?'for '+duration(e.longest_s):e.hits===1?'on one reading':'on several readings'
    const detail=!e.active?span+(past?', then back in range':', now back in range'):
      e.hits===1?'on '+reading:span+', including '+reading
    return '<div class="pf-finding"><b>'+label+'</b><span>'+condition+' '+detail+'.</span></div>'
  }
  function pumpGuidance(p,row,x,past,checksHtml){
    const c=p.components?.pump
    const urgent=c?.inspect_now||c?.status==='critical'
    const inspect=urgent||c?.status==='warning'||x.notify
    const hits=patternHits(p,'pump').filter(e=>['vibration_rms_mms','pump_vol_eff_index'].includes(e.field))
    const wear=p.trained&&p.events?.pump_wear?.state==='indicated'&&p.events?.pump_failure?.state!=='indicated'
    let action='Check again under a similar load.'
    if(inspect)action=!past?actionFor('pump',urgent)+'.':urgent?
      'An urgent inspection was advised. Confirm it was done.':
      'Book a pump inspection if it hasn’t been checked since this alert.'
    const id=String(row.asset_id||p.asset_id||'').replace(/[^a-z0-9-]/gi,'')
    return '<section class="pf-inspect pf-pump'+(urgent?' urgent':'')+'"><strong>'+safe(x.title)+'</strong>'+
      (wear?'<span>Wear can slow lifting and digging under load.</span>':'')+
      (x.forecast?'<span>'+safe(x.forecast)+'.</span>':'')+
      (!hits.length&&x.reason?'<span>'+safe(x.reason)+'.</span>':'')+
      hits.map(e=>pumpObservation(e,past)).join('')+
      '<div class="pf-finding"><b>Next step</b><span>'+action+'</span></div>'+
      (x.origin?'<small>'+safe(x.origin)+'</small>':'')+
      '<details data-part="'+id+'-pump-checks"><summary>Details for the mechanic</summary>'+
      '<div><b>First check</b> · '+safe(x.first)+'</div>'+checksHtml+'</details></section>'
  }
  function guidance(p,row,key,past=false,history=[]){
    const x=diagnostic(p,row,key,past)
    const link=relationship(key,row,history)
    const comparison=link?'<div class="mut sm">'+safe(link)+'</div>':''
    if(!x)return comparison
    const evidence=x.evidence.map(e=>'<div><b>'+safe(e.label)+'</b> · '+safe(e.reading)+'<br>'+safe(e.pattern)+'</div>').join('')
    if(key==='pump')return pumpGuidance(p,row,x,past,evidence+comparison)
    return '<section class="pf-inspect"><strong>'+safe([x.title,x.forecast].filter(Boolean).join(' · '))+'</strong>'+comparison+evidence+
      '<div><b>First check</b> · '+safe(x.first)+'</div>'+(x.origin?'<small>'+safe(x.origin)+'</small>':'')+'</section>'
  }
  function brief(m,now){
    const b=m?.bundle,p=b?.currentForecast,r=b?.live
    if(!b?.online||m.sensor||!p||!r?.pump_on||r.sensor_ok!==127||r.can_fault||r.issues?.length||
      m.id!==p.asset_id||r.asset_id!==p.asset_id||p.stream!==r.source+'/'+r.fw_version||
      !Number.isFinite(p.observed_ms)||p.observed_ms>r.ts_epoch_ms||r.ts_epoch_ms-p.observed_ms>15000||
      now-p.observed_ms>30000||p.observed_ms>now+5000)return
    const results=keys.map(k=>diagnostic(p,r,k)).filter(Boolean).sort((a,b)=>b.priority-a.priority)
    if(!results.length)return
    const top=results[0],at=new Date(p.observed_ms).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'medium'})+' IST'
    const sections=results.map(x=>[x.title,x.forecast,...x.evidence.map(e=>e.label+' · '+e.reading+' · '+e.pattern),'First check · '+x.first].filter(Boolean).join('\n'))
    const text=[at,top.origin,...sections].filter(Boolean).join('\n')
    return {title:top.title,summary:[top.title,top.reason,top.forecast,top.origin].filter(Boolean).join(' · '),key:top.key,notify:results.some(x=>x.notify),
      token:results.filter(x=>x.notify).map(x=>x.token).sort().join('|'),text,observed:p.observed_ms}
  }
  const bandHelp='Operating hours · Dot shows the estimate · Band shows the range'
  const scoreHelp='Condition scores reflect sustained changes and service risk. Follow inspection warnings first. Field accuracy is unverified.'
  function helpFor(p){
    const plan=keys.map(k=>p?.components?.[k]?.evidence?.service).find(Boolean)
    if(!plan)return scoreHelp
    // The cloud adds used_h only for the simulated machines, from example hours.
    const worked=keys.map(k=>{
      const used=p.components?.[k]?.evidence?.service?.used_h
      return valid(used)?({oil:'Oil',pump:'Pump',filter:'Filter'})[k]+' '+hourNumber(used)+' h':''
    }).filter(Boolean)
    const start=worked.length?'':plan.verified_start?'since recorded service':'from monitored runtime only · prior hours unknown'
    const cycles=keys.map(k=>{
      const target=p.components[k]?.evidence?.service?.target_h
      return valid(target)?({oil:'Oil',pump:'Pump',filter:'Filter'})[k]+' '+num(target)+' h':''
    }).filter(Boolean)
    const upper=p.components?.oil?.evidence?.service?.upper_h
    const oil=valid(upper)?' Check the oil by '+num(upper)+' h at the latest.':''
    return 'Check intervals · '+cycles.join(' · ')+'.'+oil+(worked.length?' Hours already worked (example values) · '+worked.join(' · ')+'. ':' Hours '+start+'. ')+'These are times to check a part, not how long it lasts. The model forecasts up to 1,000 h. Field accuracy is unverified.'
  }
  const pending=message=>'<div class="pf-pending">'+safe(message)+'</div>'
  // The component order is fixed. Keep tabs, focus and unchanged readings
  // mounted across polls. Only replace a subtree when its structure changes.
  function updateCards(container, next){
    if(typeof next==='string'){
      const template=document.createElement('template')
      template.innerHTML=next
      next=template.content
    }
    function sync(target, source){
      if(target.isEqualNode(source))return
      if(target.nodeType===Node.TEXT_NODE){
        target.data=source.data
        return
      }
      if(target.attributes){
        for(const attr of [...target.attributes]){
          if(!source.hasAttribute(attr.name))target.removeAttribute(attr.name)
        }
        for(const {name,value} of source.attributes){
          if(target.getAttribute(name)!==value)target.setAttribute(name,value)
        }
      }
      const fresh=[...source.childNodes]
      fresh.forEach((child,i)=>{
        const current=target.childNodes[i]
        if(!current)target.append(child)
        else if(current.nodeName!==child.nodeName)current.replaceWith(child)
        else sync(current,child)
      })
      while(target.childNodes.length>fresh.length)target.lastChild.remove()
    }
    // A fragment describes the children only. The container owns its attributes.
    const shell=container.cloneNode(false)
    shell.append(next)
    const checks=container.querySelector('.pf-pump details[open]')
    const replacement=shell.querySelector('.pf-pump details')
    if(checks&&replacement&&checks.dataset.part===replacement.dataset.part)replacement.open=true
    sync(container,shell)
  }
  function serviceTime(p,c){
    if(!p?.trained)return null
    const plan=c?.evidence?.service
    const planned=valid(plan?.hours)&&['inspection','scheduled','model'].includes(plan.basis)
    const mid=planned?plan.hours:(c?.rul_h??c?.rul?.q50),lo=c?.rul?.q10,hi=c?.rul?.q90
    if(!Number.isFinite(mid)||mid<0)return null
    const key=keys.find(k=>p.components?.[k]===c)
    if(c?.evidence?.conflict)return null
    const noDeadline=!!c?.inspect_now||c?.status==='critical'||['inspect','withheld'].includes(c?.evidence?.timing)||
      mid>hours.at(-1)||(c?.status==='warning'&&mid>(key==='filter'?50:250))
    const range=!planned&&valid(lo)&&valid(hi)&&lo<=mid&&mid<=hi&&hi>lo&&hourNumber(lo)!==hourNumber(hi)?[lo,hi]:null
    const rangeText=range?hourNumber(lo)+'–'+hourNumber(hi)+' h':''
    const n=roundHours(mid),short=mid?fmt(mid):'0 h'
    const estimate=short.endsWith('min')?short:n.toLocaleString('en-IN')+(n===1?' hour':' hours')
    const median=c.rul_h??c.rul?.q50
    const faultWindow=c.evidence?.confirmed===true&&c.evidence.timing==='estimate'&&
      valid(lo)&&valid(hi)&&valid(median)&&lo<=median&&median<=hi&&lo<hi&&hi<=hours.at(-1)&&hourNumber(lo)!==hourNumber(hi)
        ?hourNumber(lo)+'–'+hourNumber(hi)+' h':''
    const target=planned&&valid(plan.target_h)?plan.target_h:null
    // Show hours only where the model stands by them. It forecasts up to 1,000 h, and it withholds
    // the timing of a fault that is still developing, so neither case may show an exact figure.
    const cap=hours.at(-1),timing=c?.evidence?.timing
    const urgent=!!c?.inspect_now||c?.status==='critical'||timing==='inspect'
    const over=!urgent&&c?.status!=='warning'&&valid(median)&&median>cap
    const unsure=!urgent&&!over&&(!valid(median)||timing==='withheld'||(c?.status==='warning'&&median>cap))
    const near=n=>n<100?n:Math.round(n/10)*10
    const life=urgent||unsure?null:over?cap:near(median)
    // Once wear shows, the model spreads its range nine times either way to stay safe. In simulated
    // slow wear the true life was within half to twice the pump and filter estimate, and .7 to 3.5
    // times the oil one. Show that likely range. Alarms and inspections keep the model's own numbers.
    const [least,most]=key==='oil'?[.7,3.5]:[.5,2]
    const ranged=valid(median)&&valid(lo)&&valid(hi)&&lo<=median&&median<=hi
    const likely=ranged?[near(Math.max(lo,median*least)),near(Math.min(hi,median*most))]:null
    const rough=unsure&&likely&&likely[0]<likely[1]?hourNumber(likely[0])+'–'+hourNumber(likely[1])+' h':''
    const lifeText=urgent?'Inspect now':rough?'About '+fmt(near(median)):unsure?'Not certain yet':over?'Over '+hourNumber(cap)+' h':life===0?'0 h':fmt(life)
    const lifeNote=urgent?'':rough?'Rough estimate, likely '+rough+'.':unsure?'Remaining life is not certain yet.':'Estimated part life '+lifeText.replace(/^Over/,'over')+'.'
    const bounds=life!==null&&!over&&likely&&likely[0]<likely[1]?likely:null
    return {life,lifeText,lifeNote,rough,over,bounds,mid,target,faultWindow,planned,basis:planned?plan.basis:null,range,rangeText,short,noDeadline:!planned&&noDeadline,when:!mid?'now':short==='Under 1 min'?'in under a minute':'in about '+estimate}
  }
  function recentRun(rows,time){
    if(!rows.length)return []
    let i=rows.length-1
    const end=time(rows[i])
    while(i>0&&end-time(rows[i-1])<=180000&&time(rows[i])-time(rows[i-1])<=15000)i--
    return rows.slice(i)
  }
  function chartRows(history,last){
    if(!last)return []
    const rows=new Map()
    for(const r of [...history,last]){
      if(r.asset_id===last.asset_id&&r.source===last.source&&r.fw_version===last.fw_version&&
        r.profile_hash===last.profile_hash&&(!r.thresholds_hash||r.thresholds_hash===last.thresholds_hash)&&
        Number.isSafeInteger(r.ts_epoch_ms)&&r.ts_epoch_ms<=last.ts_epoch_ms)rows.set(r.ts_epoch_ms,r)
    }
    return recentRun([...rows.values()].sort((a,b)=>a.ts_epoch_ms-b.ts_epoch_ms),r=>r.ts_epoch_ms)
  }
  function sensorValid(r,k,spec){
    const i=spec.fields.indexOf(k)
    return i>=0&&!!r&&Number.isFinite(r[k])&&!r.can_fault&&
      (!Number.isInteger(r.sensor_ok)||!!(r.sensor_ok&(1<<i)))&&
      !(r.issues||[]).some(s=>/^(flat|invalid|spike):/.test(s)&&[k,spec.raw[i]].includes(s.split(':')[1]))
  }
  function projectedReadings(p,latest,fields){
    return (!latest||!p?.trained||!Array.isArray(p.curve)?[]:p.curve)
      .filter(d=>hours.includes(d?.hours))
      .sort((a,b)=>a.hours-b.hours)
      .map(d=>({h:d.hours,v:Object.fromEntries(fields.map(k=>{
        const a=d[k]
        return [k,latest.v[k]!=null&&Array.isArray(a)&&a.length===3&&a.every(Number.isFinite)&&
          a[0]<=a[1]&&a[1]<=a[2]?a[1]:null]
      }))})).filter(d=>Object.values(d.v).some(Number.isFinite))
  }
  const lifeChannels=keys.map(k=>[k,names[k],'h',1,k])
  const timelines=new Map()
  function lifeHistory(p,ready){
    if(!p?.trained||!/^hicore-node-[1-5]$/.test(p.asset_id)||!p.stream||!p.profile_hash||
       !p.thresholds_hash||!p.model_version||!Number.isSafeInteger(p.observed_ms)||p.observed_ms<=0)return []
    const scope=row=>JSON.stringify([row.asset_id,row.stream,row.profile_hash,row.thresholds_hash,row.model_version,keys.map(k=>row.components?.[k]?.evidence?.service?.target_h)])
    const key=scope(p)
    let entry=timelines.get(key)
    if(!entry){
      if(timelines.size>=10)timelines.delete(timelines.keys().next().value)
      entry={rows:new Map(),next:0}
      timelines.set(key,entry)
    }
    const add=row=>{
      const v=Object.fromEntries(keys.map(k=>{
        const time=serviceTime(row,row.components?.[k])
        return [k,time?.life??null]
      }))
      entry.rows.set(row.observed_ms,{t:row.observed_ms,v})
    }
    add(p)
    if(ready&&entry.pending)entry.refresh=ready
    if(ready&&!entry.pending&&performance.now()>=entry.next){
      entry.refresh=ready
      entry.pending=true
      const query=new URLSearchParams({kind:'predictions',machine:p.asset_id,before:p.observed_ms})
      fetch('/api/data?'+query,{cache:'no-store',signal:AbortSignal.timeout(9000)})
        .then(r=>r.ok?r.json():null).then(rows=>{
          if(!Array.isArray(rows))throw Error()
          for(const row of rows){
            if(row?.trained===true&&scope(row)===key&&row.ts_epoch_ms===row.observed_ms&&
               Number.isSafeInteger(row.observed_ms)&&row.observed_ms>0&&row.observed_ms<p.observed_ms)add(row)
          }
          entry.next=performance.now()+60000
        }).catch(()=>{entry.next=performance.now()+15000}).finally(()=>{
          entry.pending=false
          const refresh=entry.refresh
          entry.refresh=null
          if(timelines.get(key)===entry)refresh()
        })
    }
    const rows=[...entry.rows.values()].sort((a,b)=>a.t-b.t)
    for(const row of rows.slice(0,-120))entry.rows.delete(row.t)
    return recentRun(rows.filter(r=>r.t<=p.observed_ms).slice(-120),r=>r.t)
  }
  function lifeChange(rows){
    if(rows.length<2)return ''
    const last=rows.at(-1)
    let start=rows.length-1
    while(start>0&&rows[start].t-rows[start-1].t<=15000)start--
    if(start===rows.length-1)return ''
    const first=rows[start],seconds=Math.round((last.t-first.t)/1000)
    const changes=keys.map((key,i)=>{
      if(!valid(first.v[key])||!valid(last.v[key]))return ''
      const delta=+(last.v[key]-first.v[key]).toFixed(1)
      if(!delta)return ''
      return ['Pump','Filter','Oil'][i]+' '+(delta>0?'+':'')+delta.toLocaleString('en-IN')+' h'
    }).filter(Boolean)
    return changes.length?'Change in estimated life over '+(seconds<60?seconds+' s':Math.round(seconds/60)+' min')+' · '+changes.join(' · '):''
  }
  function collecting(prediction){
    if(prediction?.model_version==='seven-warmup'){
      const reason=String(prediction.reason||'')
      const learning=reason.match(/^Learning normal operation \((\d+)\/(\d+)\)$/)
      if(learning)return 'Calibrating · '+learning[1]+' of '+learning[2]+' windows accepted'
      if(reason.startsWith('Drift during calibration'))return 'Calibration restarted · readings changed during learning'
      if(reason.startsWith('Waiting for stable'))return 'Calibration paused · waiting for stable, healthy readings'
      if(reason.startsWith('Waiting for neutral'))return 'Calibration paused · return both pressure controls to neutral'
      if(reason)return reason.slice(0,150)
    }
    const seconds=prediction?.window_s
    return Number.isSafeInteger(seconds)?'Collecting '+seconds+' s under load':'Collecting readings under load'
  }
  function phase(p){
    if(!p?.trained)return collecting(p)
    return /-cal\d+$/.test(p.model_version)?'Calibrated':'Forecast ready'
  }
  function bindFlow(box){
    box.addEventListener('click',e=>{
      const button=e.target.closest('.flow-toggle')
      if(button)button.setAttribute('aria-pressed',String(box.classList.toggle('flow-paused')))
    })
  }
  function partRank(key,row,config){
    if(!row||!config)return -1
    const fields={pump:['vibration_rms_mms','pump_vol_eff_index'],filter:['filter_dp_bar'],
      oil:['oil_temp_c','oil_level_pct','oil_cleanliness_iso4um']}
    let rank=-1
    for(const field of fields[key]){
      const rule=config.thresholds[field],value=row[field]
      if(!rule||!Number.isFinite(value))continue
      if(field==='pump_vol_eff_index'&&!(row.pump_dp_bar>=80))continue
      if(field==='filter_dp_bar'&&(!row.pump_on||row.oil_temp_c<40&&value<config.profile.bypass))continue
      const [warn,critical,sign]=rule
      rank=Math.max(rank,(value-critical)*sign>=0?2:(value-warn)*sign>=0?1:0)
    }
    return rank
  }
  function hydraulicOverview({parts,events,flow,level,stopped,archived,demo,paused,parked}){
    const unavailable=stopped&&!parked&&!archived
    const tones=['ok','plan','act']
    const rows=parts.map(part=>{
      const flags=targets[part.key].map(k=>events?.[k]).filter(e=>Number.isFinite(e?.hours))
      const watch=flags.some(e=>['watch','elevated','indicated'].includes(e.state))
      const rank=Math.max(part.rank,part.reading??-1,watch?1:-1)
      const label=rank===2?'Act now':rank===1?(part.rank>0||part.reading>0?'Plan service':'Watch'):
        rank===0?(part.rank<0?'Normal':'Healthy'):'Waiting'
      return {...part,tone:tones[rank]||'nd',label}
    })
    const moving=!stopped&&!archived&&Number.isFinite(flow)&&flow>0
    const speed=moving&&!demo?Math.max(.42,Math.min(1.6,125/flow)).toFixed(2):'.65'
    const gear='<circle r="9" stroke-width="4" stroke-dasharray="3.53 3.54"/><circle r="7.5" stroke-width="1.5"/><circle r="3" fill="currentColor" stroke-width="1"/>'
    const surface=Number.isFinite(level)?12-24*Math.min(100,Math.max(0,level))/100:null
    const icons={
      pump:`<rect x="-25" y="-14" width="50" height="28" rx="6" fill="currentColor" fill-opacity=".2"/>
        <circle r="20" fill="var(--sf)"/><circle r="17" fill="currentColor" fill-opacity=".24" stroke="none"/>
        <rect x="-21" y="-12" width="42" height="24" rx="12" fill="var(--sf)"/>
        <g transform="translate(-9 0)"><g class="flow-gear">${gear}</g></g>
        <g transform="translate(9 0) rotate(22.5)"><g class="flow-gear reverse">${gear}</g></g>`,
      filter:`<rect x="-13" y="-16" width="26" height="35" rx="4" fill="currentColor" fill-opacity=".22"/>
        <rect x="-17" y="-19" width="34" height="7" rx="2" fill="var(--sf)"/>
        <path d="M-8-11V13H8V-11Z" fill="var(--sf)"/><path d="M-7-10L7-7 -7-4 7-1 -7 2 7 5 -7 8 7 11M-9 15H9"/>`,
      oil:`<path d="M-18-13V-18H-8V-13"/><rect x="-26" y="-14" width="52" height="31" rx="4" fill="var(--sf)"/>
        ${Number.isFinite(surface)&&level>0?`<path d="M-23 ${surface}q6 -2 12 0t11 0t11 0t12 0V14H-23Z" fill="currentColor" fill-opacity=".55" stroke="none"/>`:''}
        <path d="M-21-9h8m-8 6h5m-5 6h8m-8 6h5M2-9Q9 1 9 4a7 7 0 1 1-14 0Q-5 1 2-9Z" fill="var(--sf)"/>`
    }
    const positions=[[59,48],[313,48],[186,166]]
    const labels=['Pump','Oil filter','Oil tank']
    const boxes=rows.map(({key,label,tone},i)=>{
      const status=unavailable?'Paused':label
      return `<g class="loop-part ${unavailable?'nd':tone}" data-part="${key}" transform="translate(${positions[i].join(' ')})">
        <rect x="-57" y="-46" width="114" height="92" rx="12" fill="var(--sf)" stroke="currentColor" stroke-width="1.5"/>
        <rect x="-56" y="-45" width="112" height="90" rx="11" fill="currentColor" opacity=".07"/>
        <g transform="translate(0 -19)" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${icons[key]}</g>
        <text y="19" fill="var(--ink)" font-weight="700" font-size="15">${labels[i]}</text>
        <text y="36" font-size="13" font-weight="600" fill="currentColor">${status}</text></g>`
    }).join('')
    const pipes=['M116 48H256','M313 94V148Q313 166 295 166H243','M129 166H77Q59 166 59 148V94']
    const arrows=['M179 42l7 6-7 6','M307 123l6 7 6-7','M53 130l6-7 6 7']
    const pipe=pipes.map((d,i)=>`<g class="oil-line line-${i}"><path d="${d}" stroke="var(--sf)" stroke-width="15"/>
      <path d="${d}" stroke="currentColor" stroke-width="12"/><path class="oil-stream" d="${d}" stroke="#fff" stroke-opacity=".56" stroke-width="3" stroke-dasharray="5 23"/>
      <path d="${arrows[i]}" stroke="currentColor" stroke-width="6"/><path d="${arrows[i]}" stroke="#fff" stroke-width="2.5"/></g>`).join('')
    const info=archived&&Number.isFinite(flow)?'Last '+(+flow.toFixed(1))+' L/min':parked?'Parked':stopped?'Flow paused':Number.isFinite(flow)?+flow.toFixed(1)+' L/min':'Flow unavailable'
    const loop=`<div class="oil-loop${moving?' flowing':''}" style="--flow-speed:${speed}s"><svg viewBox="0 0 372 214" text-anchor="middle" role="img" aria-label="Pump to filter to oil tank and back. ${info}. ${rows.map((r,i)=>labels[i]+' '+(unavailable?'paused':r.label)).join('. ')}">
      <g fill="none" stroke-linejoin="round" stroke-linecap="round">${pipe}</g>${boxes}
      <text x="186" y="30" fill="var(--mut)" font-size="13" font-weight="600">${info}</text></svg>
      ${moving?'<button type="button" class="flow-toggle" aria-label="Pause flow animation" aria-pressed="'+!!paused+'"></button>':''}</div>`
    if(demo)return loop
    const cap=Math.max(1,...rows.map(x=>Math.max(x.time?.planned?x.time.mid:0,x.time?.bounds?.[1]??x.time?.life??0)))
    const step=10**Math.max(0,Math.floor(Math.log10(cap))-1)
    const end=Math.ceil(cap/step)*step
    const pc=n=>(100*n/end).toFixed(3)+'%'
    const number=n=>Math.round(n).toLocaleString('en-IN')
    const ready=rows.some(x=>x.time)
    const planned=rows.some(x=>x.time?.planned)
    const tracks=rows.map(({key,tone,time,rank},i)=>{
      const value=time?.life
      const [low,high]=time?.bounds||[]
      const check=time?.planned?(rank===2?0:time.mid):null
      const marker=(valid(value)?`<i class="life-line" style="width:${pc(value)}"></i>
        ${valid(low)?`<i class="life-interval" style="left:${pc(low)};width:${pc(high-low)}"></i>`:''}
        <i class="life-point" style="left:${pc(value)}"></i>`:'')+
        (valid(check)?`<i class="life-check" style="left:${pc(check)}"></i>`:'')
      const main=time?.lifeText||'—'
      const detail=valid(check)?check===0?(archived?'Check due':'Check now'):'Check '+fmt(check):time?.rangeText
      return `<div class="life-row ${tone}" data-part="${key}">
        <span>${['Pump','Filter','Oil'][i]}</span><div class="life-track" aria-hidden="true">${marker}</div>
        <div class="life-value"><b>${main}</b>${detail?`<small>${detail}</small>`:''}</div></div>`
    }).join('')
    return loop+`<div class="life-chart"><div class="life-heading"><h3>Estimated remaining life</h3>
      <small>${ready?(planned?'Operating hours · Dot = life estimate · Band = range · Tick = inspection':bandHelp):stopped?'No current forecast':'Waiting for a forecast'}</small></div>
      ${tracks}${ready?`<div class="life-row"><div class="life-axis"><span>${archived?'At reading':'Now'}</span><span>${number(end)} h</span></div></div>`:''}</div>`
  }
  const hourX=(h,end,left,right)=>left+(right-left)*h/end
  const drawings=new WeakMap()
  function combinedPlot(svg,tip,channels,history,future,marker){
    const w=Math.round(svg.getBoundingClientRect().width)
    if(!w||!history.length){
      tip.hidden=true
      svg.onpointermove=svg.onpointerdown=svg.onpointerleave=svg.onblur=svg.onkeydown=null
      svg.removeAttribute('tabindex')
      svg.setAttribute('aria-label','No valid readings')
      svg.replaceChildren()
      return
    }
    const life=channels===lifeChannels
    const live=marker==='Latest'||marker==='Now'
    const signature=JSON.stringify([w,channels,history,future,marker])
    if(drawings.get(svg)===signature&&svg.querySelector('.signal-cursor'))return
    drawings.set(svg,signature)
    const narrow=w<540,h=narrow?230:280,left=life?54:38,right=w-(future.length?26:6),bottom=h-30
    const split=future.length?Math.max(left+56,Math.round(w*(narrow ? .48 : .66))):right
    const start=history[0].t,last=history.at(-1).t
    const xs=history.map(d=>start===last?split:left+(split-left)*(d.t-start)/(last-start))
      .concat(future.map(d=>hourX(d.h,future.at(-1).h,split,right)))
    const points=history.concat(future),latest=history.length-1
    const ix=x=>+x.toFixed(2)
    const tx=(x,y,s,anchor='middle')=>`<text x="${ix(x)}" y="${y}" text-anchor="${anchor}" fill="var(--mut)" font-size="12">${s}</text>`
    const clock=t=>new Date(t).toLocaleTimeString('en-GB',{hour12:false,timeZone:'Asia/Kolkata'})
    let html=future.length?`<rect x="${split}" y="15" width="${w-split}" height="${bottom-15}" fill="var(--lk)" opacity=".06"/>`:''
    const ceiling=life?Math.max(1,Math.ceil(Math.max(...history.flatMap(row=>Object.values(row.v).filter(valid)))/50)*50):1
    const scale=life?[[0,hourNumber(ceiling)],[.5,hourNumber(ceiling/2)],[1,'0']]:[[0,'High'],[.5,'Mid'],[1,'Low']]
    for(const [fraction,name] of scale){
      const y=20+(bottom-20)*fraction
      html+=tx(left-6,y+4,name,'end')+`<path d="M${left} ${y}H${right}" stroke="var(--line)"/>`
    }
    if(last>start&&split-left>86)html+=tx(left,h-7,clock(start),'start')
    if(split-left>310&&last>start)html+=tx((split+left)/2,h-7,clock((start+last)/2))
    html+=tx(split,h-7,marker,future.length?'middle':'end')
    if(future.length){
      html+=`<path d="M${split} 14V${bottom}" stroke="var(--mut)" stroke-dasharray="3 4"/>`
      html+=tx(left,11,live?'Readings':'Recorded','start')+tx(right,11,live?'Forecast · operating h':'Saved forecast · operating h','end')
      let next=right+60
      for(let i=future.length-1;i>=0;i--){
        const x=xs[history.length+i]
        if(x-split<44||next-x<49)continue
        html+=tx(x,h-7,'+'+future[i].h+'h')
        next=x
      }
    }
    if(life)html+=channels.map(([,name],i)=>'<text class="signal signal-'+i+'" x="'+ix(left+(right-left)*i/3)+'" y="11" fill="currentColor" font-size="11">'+['Pump','Filter','Oil'][i]+'</text>').join('')
    const series=channels.map(([key,name,unit,dp,k],i)=>{
      const values=points.map(d=>d.v[k])
      const finite=values.filter(Number.isFinite)
      if(!finite.length)return ''
      const low=Math.min(...finite),high=Math.max(...finite)
      const y=v=>ix(life?bottom-v/ceiling*(bottom-20):high===low?(bottom+20)/2:bottom-5-(v-low)*(bottom-30)/(high-low))
      let path='',forecast='',dots=''
      values.forEach((v,j)=>{
        if(!Number.isFinite(v))return
        const xy=ix(xs[j])+' '+y(v)
        const gap=!j||!Number.isFinite(values[j-1])||j<=latest&&history[j].t-history[j-1].t>(life?15000:120000)
        if(j<=latest)path+=(gap?'M':'L')+xy
        if(future.length&&j>=latest)forecast+=(j===latest||gap?'M':'L')+xy
        if(j>=latest||gap)dots+=`<circle class="${live&&j===latest?'sample-now':''}" cx="${ix(xs[j])}" cy="${y(v)}" r="2.8" fill="currentColor" stroke="var(--sf)" stroke-width="1"/>`
      })
      return `<g class="signal signal-${i}" data-series="${key}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <title>${name} · ${+low.toFixed(dp)}–${+high.toFixed(dp)} ${unit}</title><path d="${path}"/>
        ${forecast?`<path class="${live?'forecast-motion':''}" d="${forecast}" stroke-dasharray="5 5"/>`:''}${dots}</g>`
    })
    svg.setAttribute('viewBox',`0 0 ${w} ${h}`)
    svg.style.height=h+'px'
    svg.setAttribute('tabindex','0')
    svg.setAttribute('aria-label',life?'Estimated remaining life in operating hours. Use arrow keys to compare forecasts.':'All readings, each scaled to its own range. Use arrow keys for measured values'+(future.length?' and forecasts.':'.'))
    const keepTime=!tip.hidden&&svg.dataset.selectedTime
    svg.innerHTML=html+series.join('')+`<path class="signal-cursor" d="M0 12V${bottom}" stroke="var(--mut)" visibility="hidden"/>`
    const cursor=svg.lastElementChild
    let selected=latest
    tip.hidden=true
    tip.setAttribute('role','status')
    function inspect(index){
      selected=Math.max(0,Math.min(index,points.length-1))
      const x=xs[selected],point=points[selected]
      cursor.setAttribute('transform',`translate(${x} 0)`)
      cursor.setAttribute('visibility','visible')
      svg.dataset.selectedTime=point.h?'h'+point.h:String(point.t)
      const at=point.h?'Forecast · +'+point.h+' operating h':new Date(point.t).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'medium'})+' IST'
      tip.innerHTML='<b>'+at+'</b>'+channels.map(([,name,unit,dp,field],i)=>{
        const v=point.v[field],value=!Number.isFinite(v)?(life?'No firm estimate':'—'):life&&v>=hours.at(-1)?'Over '+hourNumber(v)+' h':+v.toFixed(dp)+' '+unit
        return `<span class="signal-value signal-${i}">${name}<b>${value}</b></span>`
      }).join('')
      tip.hidden=false
      const half=tip.offsetWidth/2
      tip.style.left=Math.min(w-half,Math.max(half,x+(x>w/2?-1:1)*(half+12)))+'px'
      tip.style.top='0'
    }
    if(keepTime){
      const match=points.findIndex(d=>(d.h?'h'+d.h:String(d.t))===keepTime)
      if(match>=0)inspect(match)
    }
    const hide=()=>{tip.hidden=true;cursor.setAttribute('visibility','hidden')}
    svg.onpointermove=svg.onpointerdown=e=>{
      const x=e.clientX-svg.getBoundingClientRect().left
      inspect(xs.reduce((a,v,i)=>Math.abs(x-v)<Math.abs(x-xs[a])?i:a,0))
    }
    svg.onpointerleave=svg.onblur=hide
    svg.onkeydown=e=>{
      if(e.key==='Escape')return hide()
      const i={ArrowLeft:selected-1,ArrowRight:selected+1,Home:0,End:points.length-1}[e.key]
      if(Number.isInteger(i)){e.preventDefault();inspect(i)}
    }
  }
  return {hourX,chartRows,sensorValid,eventView,readingIssue,safe,lifeChannels,lifeHistory,lifeChange,phase,scoreHelp,helpFor,collecting,bindFlow,serviceTime,projectedReadings,combinedPlot,partRank,hydraulicOverview,guidance,brief,keys,names,label,render,valid,scoreLabel,pending,healthBand,why,bandHelp,eventNames,stateNames,eventState,eventTiming,diagnostic,actionFor,updateCards}
})()
