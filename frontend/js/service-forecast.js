/* Shared, read-only presentation of the AWS and offline seven-channel response. */
window.Hydraulics = (() => {
  const keys=['pump','filter','oil']
  const names={pump:'Hydraulic pump',filter:'Return filter',oil:'Hydraulic oil'}
  const label={healthy:'Healthy',warning:'Plan service',critical:'Act now'}
  const hours=[8,50,250,1000]
  const valid=n=>Number.isFinite(n)&&n>=0
  const fmt=n=>n===0?'Due now':n<.01?'&lt;0.01 h':n.toLocaleString('en-IN',{maximumFractionDigits:2})+' h'
  function scoreLabel(score){
    return '<span class="pf-health">Health <strong>'+(valid(score)?score:'—')+'</strong> / 100</span>'
  }
  function scores(c){
    const pc=v=>!valid(v)||v>1?'—':v===0?'0%':v===1?'100%':v<.01?'&lt;1%':v>.99?'&gt;99%':Math.round(v*100)+'%'
    return '<div class="pf-caption">Service risk by operating hour</div><dl class="pf-risk">'+
      hours.map(h=>'<div class="pf-tile"><dt>'+h.toLocaleString('en-IN')+' h</dt><dd>'+pc(c?.probabilities?.[h])+'</dd></div>').join('')+'</dl>'
  }
  function render(time,c,rank,past=false){
    const remaining=past&&time.mid===0?'Due at reading':fmt(time.mid)
    const range=time.range?time.range.map(n=>n.toLocaleString('en-IN')).join('–')+' h':'—'
    const action=past?'':rank===2?'Inspect now, regardless of hours left':rank===1?'Plan an inspection':'Routine checks'
    return '<div class="pf-card"><dl class="pf-estimates">'+
      '<div class="pf-tile"><dt>Est. remaining</dt><dd class="pf-hours">'+remaining+'</dd></div>'+
      '<div class="pf-tile"><dt>Estimated range</dt><dd>'+range+'</dd></div></dl>'+
      scores(c)+(action?'<div class="pf-action'+(rank===2?' urgent':'')+'">'+action+'</div>':'')+'</div>'
  }
  // The same five condition bands used to prioritise the cloud fleet.
  // Never turn a short-term probability into a percentage of life remaining.
  function healthBand(rank,comps){
    if(rank<0)return null
    if(rank===2)return 0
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
  const stateNames={low:'Low risk',watch:'Watch',elevated:'Elevated risk',indicated:'Indicated now'}
  const eventState=(state,past)=>past&&state==='indicated'?'Indicated':stateNames[state]
  const signals={
    pump:['pump_dp_bar','flow_lpm','vibration_rms_mms'],
    filter:['filter_dp_bar','flow_lpm','oil_cleanliness_iso4um'],
    oil:['oil_temp_c','oil_level_pct','oil_cleanliness_iso4um']
  }
  const measurements={
    pump_dp_bar:['Pump pressure differential','bar',2],flow_lpm:['Oil flow','L/min',1],
    vibration_rms_mms:['Pump vibration','mm/s',2],filter_dp_bar:['Filter pressure differential','bar',2],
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
          if(value/ref.value<=config.thresholds?.pump_vol_eff_index?.[0])warning='Low flow'
        }else if(ref.kind==='below'&&value>=ref.value)warning='High'
        else if(ref.kind==='above'&&value<=ref.value)warning='Low'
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
    filter_dp_bar:['Filter pressure drop','bar','Verify filter ΔP at matched flow and temperature. Check the element and bypass valve.'],
    oil_level_pct:['Oil level','%','Verify level and sensor calibration. Look for leaks.'],
    oil_temp_c:['Oil temperature','°C','Verify the temperature probe and cooler airflow.'],
    oil_cleanliness_iso4um:['Contamination','ISO est.','Confirm with an oil sample. Check the breather and filter.']
  }
  const targets={pump:['pump_failure','pump_wear'],filter:['filter_failure','filter_clogging'],oil:['oil_degradation']}
  const fallback={pump:'vibration_rms_mms',filter:'filter_dp_bar',oil:'oil_cleanliness_iso4um'}
  const num=v=>Number.isFinite(v)?String(+v.toFixed(2)):'—'
  const safe=t=>String(t).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  function diagnostic(p,row,key){
    if(!p||!row||!targets[key])return null
    const hits=(Array.isArray(p.patterns?.[key])?p.patterns[key]:[]).filter(e=>Object.hasOwn(checks,e.field)&&
      [e.current,e.limit,e.extreme,e.hits,e.episodes,e.longest_s,e.total_s,e.window_s].every(Number.isFinite))
    const primary=hits.find(e=>e.active&&e.persistent)||hits.find(e=>e.active)||hits[0]
    const event=targets[key].find(id=>p.trained&&['indicated','elevated'].includes(p.events?.[id]?.state))
    const component=p.components?.[key]
    const risk=component?.status==='critical'||component?.status==='warning'
    if(!primary&&!event&&!risk)return null
    const field=primary?.field||fallback[key]
    const [name,unit,step]=checks[field]
    const state=event&&p.events[event]
    const title=state?(eventNames[event]+(state.state==='elevated'?' risk · next '+num(state.hours)+' operating h':' pattern now')):
      primary?name+' · '+({recurring:'recurring',sustained:'sustained',above_limit:'limit crossed',cleared:'back in range'}[primary.kind]||'check reading'):names[key]+' · service risk'
    const evidence=hits.map(e=>{
      const [label,u]=checks[e.field]
      const dir=['oil_level_pct','pump_vol_eff_index'].includes(e.field)?'low':'peak'
      const count=e.window_s===0?'First observation':e.episodes+' '+(e.episodes===1?'episode':'episodes')+' in '+num(e.window_s)+' s'
      const detail=e.episodes===1&&e.longest_s>0?'observed for '+num(e.longest_s)+' s':e.longest_s>0?'longest '+num(e.longest_s)+' s · total '+num(e.total_s)+' s':e.hits===1?'one reading':'separate readings'
      return {label,reading:dir+' '+num(e.extreme)+' '+u+' · limit '+num(e.limit)+' '+u,
        pattern:count+' · '+detail+(e.active?'':' · now in range')}
    })
    if(!evidence.length)evidence.push({label:name,reading:num(row[field])+' '+unit,pattern:'Model estimate · no recent limit crossing'})
    const generated=row.filter_dp_source==='random'||row.pump_dp_source==='random'
    const replay=row.fw_version==='wroom-v6-replay'
    const origin=replay?'Reference sequence':generated?'Generated pressure · '+[row.filter_dp_source==='random'?'filter':'',row.pump_dp_source==='random'?'pump':''].filter(Boolean).join(' and '):row.fw_version?.startsWith('wroom-v6-')?'Pressure from controls':''
    const confirm=primary&&!primary.persistent&&!risk&&!event
    const first=confirm?'Check for another crossing under similar load.':step
    return {key,title,evidence,first,origin,priority:(component?.status==='critical'?8:0)+(event?.includes('failure')?4:event?3:primary?.persistent?2:risk?1:0),
      token:key+'-'+(event||field)+'-'+(state?.state||(primary?.persistent?'pattern':'limit'))+'-'+component?.status,
      notify:!!event||hits.some(e=>e.persistent)||component?.status==='critical'||(risk&&p.trained&&!primary)}
  }
  function guidance(p,row,key){
    const x=diagnostic(p,row,key)
    if(!x)return ''
    return '<section class="pf-inspect"><strong>'+safe(x.title)+'</strong>'+
      x.evidence.map(e=>'<div><b>'+safe(e.label)+'</b> · '+safe(e.reading)+'<br>'+safe(e.pattern)+'</div>').join('')+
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
    const sections=results.map(x=>[x.title,...x.evidence.map(e=>e.label+' · '+e.reading+' · '+e.pattern),'First check · '+x.first].join('\n'))
    const text=[at,top.origin,...sections].filter(Boolean).join('\n')
    return {title:top.title,summary:[top.title,top.evidence[0].pattern,top.origin].filter(Boolean).join(' · '),notify:results.some(x=>x.notify),
      token:results.filter(x=>x.notify).map(x=>x.token).sort().join('|'),text,observed:p.observed_ms}
  }
  const bandHelp='Estimates in operating hours'
  const pending=message=>'<div class="pf-pending">'+message+'</div>'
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
    sync(container,shell)
  }
  return {guidance,brief,keys,names,label,render,valid,scoreLabel,pending,healthBand,why,bandHelp,eventNames,stateNames,eventState,updateCards}
})()
