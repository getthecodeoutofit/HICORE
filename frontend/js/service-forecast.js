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
  return {keys,names,label,render,valid,scoreLabel,pending,healthBand,why,bandHelp,eventNames,stateNames,eventState,updateCards}
})()
