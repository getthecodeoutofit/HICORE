/* Shared, read-only presentation of the AWS and offline seven-channel response. */
window.Hydraulics = (() => {
  const keys=['pump','filter','oil']
  const names={pump:'Hydraulic pump',filter:'Return filter',oil:'Hydraulic oil'}
  const short={pump:'Wear & failure',filter:'Restriction & failure',oil:'Quality decline'}
  const signs={pump:'Compare flow, pressure rise and vibration at similar loads.',filter:'Check filter differential pressure with warm oil at comparable flow.',oil:'Verify the level, temperature and contamination trend. Confirm changes with oil analysis.'}
  const label={healthy:'Healthy',warning:'Plan service',critical:'Act now'}
  const colours={healthy:'ok',warning:'plan',critical:'act'}
  const hours=[8,50,250,1000]
  const valid=n=>Number.isFinite(n)&&n>=0
  const fmt=n=>n===0?'Due now':n<.01?'&lt;0.01 h':n.toLocaleString('en-IN',{maximumFractionDigits:2})+' h'
  function scores(c){
    const values=hours.map(h=>c?.probabilities?.[h])
    if(!values.every(x=>valid(x)&&x<=1))return ''
    const pc=v=>v===0?'0%':v===1?'100%':v<.01?'&lt;1%':v>.99?'&gt;99%':Math.round(v*100)+'%'
    const points=values.map((v,i)=>[26+79*i,71-45*v])
    const path=points.map(p=>p.join(',')).join(' ')
    const desc=values.map((v,i)=>pc(v)+' by '+hours[i]+' h').join(', ')
    return '<div class="pf-label">Service risk by operating hour</div>'+
      '<svg class="pf-risk" role="img" aria-label="'+desc+'" viewBox="0 0 290 101">'+
      '<path d="M26 26H263M26 48.5H263M26 71H263" stroke="var(--line)" stroke-dasharray="2 3"/>'+
      '<polygon fill="currentColor" opacity=".09" points="26,71 '+path+' 263,71"/>'+
      '<polyline fill="none" stroke="currentColor" stroke-width="2.3" stroke-linejoin="round" points="'+path+'"/>'+
      points.map(([x,y],i)=>'<circle cx="'+x+'" cy="'+y+'" r="3.2" fill="currentColor"/>'+
        '<text x="'+x+'" y="'+(y-10)+'" text-anchor="middle" font-weight="650">'+pc(values[i])+'</text>'+
        '<text x="'+x+'" y="94" text-anchor="middle" class="pf-tick">+'+hours[i]+' h</text>').join('')+'</svg>'
  }
  function render(key,c,rank,time,past=false){
    const status=['healthy','warning','critical'][rank]
    const risk=scores(c)
    const range=time.range?'Estimated range '+time.range[0].toLocaleString('en-IN')+'–'+time.range[1].toLocaleString('en-IN')+' h':'Estimated operating hours'
    return '<div class="pf-card" style="--signal:var(--'+colours[status]+')"><div class="pf-label">'+short[key]+'</div>'+
      '<strong class="pf-hours">'+(past&&time.mid===0?'Due at reading':fmt(time.mid))+'</strong>'+(time.mid>0?'<span class="pf-label"> estimated remaining</span>':'')+
      '<div class="pf-label">'+range+'</div>'+risk+
      '<div class="pf-step"><b>'+ (past?'At this assessment. ':rank===2?'Inspection takes priority over the estimate. ':rank===1?'Plan an inspection. ':'Routine check. ')+'</b>'+signs[key]+'</div></div>'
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
  function why(key,p,row,config,past=false){
    const eventText=Object.keys(eventNames).filter(id=>id.startsWith(key+'_')).map(id=>{
      const e=p?.events?.[id]
      if(!e||!Object.hasOwn(stateNames,e.state))return ''
      const duration=e.state!=='indicated'&&valid(e.hours)?' · '+e.hours+' h':''
      return '<li>'+eventNames[id]+' · <b>'+eventState(e.state,past)+duration+'</b></li>'
    }).join('')
    const bars=[],rows=[]
    for(const field of signals[key]){
      const [name,unit,dp]=measurements[field],v=row?.[field]
      const ref=reference(field,row,config)
      const format=x=>Number.isFinite(x)?x.toFixed(dp)+' '+unit:'—'
      const hasRef=ref?.value>0&&Number.isFinite(v)
      let detail='—',flag=false
      if(hasRef){
        const ratio=v/ref.value, expected=ref.kind==='expected'
        detail=(expected?'≈ ':ref.kind==='below'?'&lt; ':'&gt; ')+format(ref.value)
        flag=expected?ratio<=config.thresholds?.pump_vol_eff_index?.[0]:ref.kind==='below'?ratio>=1:ratio<=1
        const diff=Math.round(100*Math.abs(ratio-1)),compare=expected?'expected':'limit'
        const txt=diff===0?'Near '+compare:diff+'% '+(ratio<1?'below ':'above ')+compare
        bars.push('<div class="rw"><span>'+name+'</span><span class="v">'+txt+'</span><span class="bar" aria-hidden="true"><i style="width:'+Math.max(0,Math.min(100,ratio*50))+'%;background:'+(flag?'var(--plan)':'var(--mut)')+'"></i><u style="left:50%"></u></span></div>')
      }
      rows.push('<tr'+(flag?' class="off"':'')+'><td>'+name+'</td><td>'+format(v)+'</td><td>'+detail+'</td></tr>')
    }
    return '<ul class="pf-events">'+eventText+'</ul><h4>What HICORE is seeing</h4>'+
      (bars.length?'<div class="rows">'+bars.join('')+'</div>':'')+
      '<h4>Key readings</h4><table class="kr"><thead><tr><th>Reading</th><th>'+(past?'Recorded':'Latest')+'</th><th>Reference</th></tr></thead><tbody>'+rows.join('')+'</tbody></table>'+
      '<p class="pf-label">Limits mark warning thresholds. '+(key==='oil'?'Oil quality is estimated.':'Expected flow uses pump pressure.')+' The forecast uses the recent pattern across all seven readings.</p>'
  }
  const bandHelp='Health scores use 25-point steps based on alerts and service risk. Remaining life is shown in operating hours.'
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
  return {keys,names,label,render,valid,signs,healthBand,why,bandHelp,eventNames,stateNames,eventState,updateCards}
})()
