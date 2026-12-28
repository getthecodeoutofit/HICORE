import {assess} from './rig-insights.js'
const channels = [
  ['temp','Temperature','DS18B20 probe','The probe measures water temperature. The dashboard scales it to oil temperature.'],
  ['level','Fluid level','Ultrasonic level sensor','Echo time measures the gap to the surface. The tank shows the reported fill level.'],
  ['vib','Vibration','Pump vibration pickup','The pickup measures vibration at the pump housing. The value is an estimated RMS speed.'],
  ['flow','Flow','YF-S201 flow meter','Pulses from the inline rotor are converted to an equivalent oil flow rate.'],
  ['part','Oil cleanliness','LED and light sensor','Light through the fluid estimates cleanliness. The ISO value is a proxy for particle count.'],
  ['dp','Filter drop','Filter potentiometer · A1','The filter input represents a pressure drop of 0–6 bar.'],
  ['rise','Pump pressure','Pump potentiometer · A2','The pump input represents a pressure of 0–400 bar.']
].map(([key,name,title,help])=>{
  const [,,unit,dp,field]=HC.rigChannels.find(c=>c[0]===key)
  return {key,name,title,help,unit:key==='part'?'ISO':unit,dp,field}
})
const paths={expand:'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5',shrink:'M3 8h5V3m8 0v5h5M3 16h5v5m8 0v-5h5',list:'M4 5h3m4 0h9M4 12h3m4 0h9M4 19h3m4 0h9',in:'M5 12h14M12 5v14',out:'M5 12h14',reset:'M4 9a9 9 0 1 1 1 8M4 3v6h6',next:'m9 6 6 6-6 6',orbit:'M3 12h18M12 3v18M6 9l-3 3 3 3m12-6 3 3-3 3M9 6l3-3 3 3m-6 12 3 3 3-3'}
const icon=k=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[k]+'"/></svg>'
const time=new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit',timeZone:'Asia/Kolkata'})
export function mount(root){
  const $=s=>root.querySelector(s)
  const ids=[1,2,3,4,5].map(n=>'hicore-node-'+n)
  let node=0, focus=-1, isolated=false, rig, fleet={}, disposed=false, values=[], record, active=false
  let notes=[], forecastExpiry=0
  const number=i=>String(i+1).padStart(2,'0')
  const row=(c,i)=>'<button class="tr-row '+(i>=5?'tr-pot':'')+'" aria-pressed="false"><span class="tr-num">'+number(i)+'</span><span>'+c.name+'<span class="tr-flag"></span></span><strong>—</strong>'+icon('next')+'</button>'
  const tool=(k,t)=>'<button type="button" data-tool="'+k+'" title="'+t+'" aria-label="'+t+'">'+icon(k)+'</button>'
  root.innerHTML=`<dialog class="tr-screen" aria-labelledby="tr-title"><div class="tr-top"><h1 id="tr-title">Hydraulic test rig</h1>
    <div class="tr-nodes" role="group" aria-label="Select machine">${ids.map((id,i)=>'<button aria-pressed="'+(!i)+'" title="'+id+'">Node '+(i+1)+'</button>').join('')}</div>
    <div class="tr-actions"><button type="button" class="tr-list" aria-controls="tr-readings" aria-expanded="false" title="Sensor readings" aria-label="Sensor readings">${icon('list')}<span>Readings</span></button>
      <button type="button" class="tr-size" title="Exit full screen" aria-label="Exit full screen"></button>
    </div></div>
  <div class="tr-work"><div class="tr-pane">
    <div class="tr-meta"><div><strong></strong><span class="tr-status"></span></div><time></time></div>
    <div class="tr-stage">
      <canvas tabindex="0" aria-label="3D hydraulic water rig. Drag or use arrow keys to orbit, plus and minus to zoom, Escape to reset."></canvas>
      <div class="tr-pins" hidden>${channels.map((c,i)=>'<button class="tr-pin '+(i>=5?'tr-pot':'')+'" aria-label="Focus on '+c.name+'" title="'+c.name+'">'+number(i)+'</button>').join('')}</div>
      <div class="tr-trace" hidden><span></span><strong></strong></div>
      <div class="tr-tools" hidden>${tool('in','Zoom in')+tool('out','Zoom out')+tool('reset','Show full rig')}</div>
      <div class="tr-hint" hidden>${icon('orbit')}<span>Drag to rotate · Scroll or pinch to zoom</span></div>
      <div class="tr-load" role="status">Loading 3D model…</div>
    </div>
    <div class="tr-dock"><div class="tr-inspect"><div><h2></h2><p></p></div><button class="btn" hidden></button></div>
    <dl class="tr-facts" aria-live="polite" hidden>
      <div><dt>Reason</dt><dd></dd><dd></dd></div>
      <div><dt></dt><dd></dd><dd></dd></div>
      <div><dt></dt><dd></dd><dd></dd></div>
    </dl></div>
  </div>
  <aside id="tr-readings" class="tr-rack" aria-label="Sensor readings"><h2>Sensor readings <small>5 sensors</small></h2>
    ${channels.slice(0,5).map(row).join('')}
    <h2 class="tr-calc">Calculated pressures <small>Simulated</small></h2>
    ${channels.slice(5).map((c,i)=>row(c,i+5)).join('')}
    <p>Excavator-equivalent readings. Forecasts estimate component service needs in operating hours. Field accuracy is unverified.</p>
  </aside></div>
  <div class="tr-mode"><span></span><a></a></div></dialog>`
  const rows=[...root.querySelectorAll('.tr-row')],pins=[...root.querySelectorAll('.tr-pin')]
  const nodes=[...root.querySelectorAll('.tr-nodes button')]
  const inspect=$('.tr-inspect button')
  const facts=[...root.querySelectorAll('.tr-facts>div')]
  const screen=$('.tr-screen'),size=$('.tr-size'),list=$('.tr-list')
  function readings(open){
    list.setAttribute('aria-expanded',String(open))
    screen.classList.toggle('tr-show',open)
    if(open) $('.tr-rack').scrollTop=0
  }
  function expand(full){
    if(screen.open)screen.close()
    readings(false)
    const label=full?'Exit full screen':'Full screen'
    size.innerHTML=icon(full?'shrink':'expand')+'<span>'+label+'</span>'
    size.title=label
    size.setAttribute('aria-label',label)
    if(full)screen.showModal()
    else screen.show()
  }
  size.onclick=()=>{expand(!screen.matches(':modal'));size.focus({preventScroll:true})}
  list.onclick=()=>readings(!screen.classList.contains('tr-show'))
  screen.onpointerdown=e=>{
    if(screen.classList.contains('tr-show')&&!e.target.closest('.tr-rack,.tr-list'))readings(false)
  }
  screen.oncancel=e=>{
    e.preventDefault()
    if(screen.classList.contains('tr-show')){readings(false);list.focus()}
    else if(focus>=0)select(-1)
    else if(screen.matches(':modal'))size.click()
  }
  expand(true)
  function text(el,value){
    if(el.textContent!==value)el.textContent=value
  }
  function detail(){
    const info=notes[focus]
    screen.classList.toggle('tr-selected',!!info)
    $('.tr-facts').hidden=!info
    $('.tr-trace').hidden=!info||!rig
    if(info){
      const channel=channels[focus], reading=values[focus]
      const labels=[['Reason',info.reason,info.action],
        [(info.past?'Saved '+info.part.toLowerCase():info.part)+' forecast',info.future,info.probability],
        [info.part+(info.planned?' check':' life left')+(info.past?' at reading':''),info.remaining,
          info.faultWindow?'Estimated fault window · '+info.faultWindow:info.range?'Range '+info.range:'']]
      labels.forEach(([heading,main,extra],i)=>{
        const [dt,dd,sub]=facts[i].children
        text(dt,heading);text(dd,main);text(sub,extra||'')
        sub.hidden=!extra
      })
      const trace=$('.tr-trace')
      trace.dataset.tone=info.tone
      $('.tr-facts').dataset.tone=info.tone
      text(trace.firstElementChild,(info.past?'Last saved':'Live')+' · '+(reading==null?channel.name:reading.toFixed(channel.dp)+' '+channel.unit))
      text(trace.lastElementChild,info.label||channels[focus].name)
    }
    const c=channels[focus], v=values[focus]
    let title='Explore the water circuit',help='Select a numbered marker or reading to zoom in and inspect the part.'
    if(!rig&&!$('.tr-load').hidden)help='Select a sensor reading to see how it is measured.'
    if(!c&&rig){
      const flagged=notes.filter(n=>n.tone)
      if(flagged.length){
        title=(active?'Check ':'Last recorded alerts · ')+channels.filter((_,i)=>notes[i].tone).map(c=>c.name).join(', ')
        help='Select a highlighted part for the reason and service outlook.'+(active?'':' These alerts were recorded at the time shown above.')
      }
    }
    if(c){
      title=c.title+' · '+(v==null?'No reading':(active?'':'Last ')+v.toFixed(c.dp)+' '+c.unit)
      help=c.help
      const raw=focus>=5&&v!=null?record?.[focus===5?'filter_dp_raw':'pump_dp_raw']:null
      if(Number.isInteger(raw)&&raw>=0&&raw<=1023) help+=' Input '+raw+' / 1023.'
    }
    for(const [tag,text] of [['h2',title],['p',help]]){
      const el=$('.tr-inspect '+tag)
      if(el.textContent!==text)el.textContent=text
    }
    inspect.hidden=!c||!rig
    inspect.textContent=isolated?'Back to rig':'Isolate part'
    $('.tr-hint span').textContent=isolated?'Drag to rotate this part':'Drag to rotate · Scroll or pinch to zoom'
  }
  function select(i,solo=false){
    if(screen.classList.contains('tr-show')){
      readings(false)
      if($('.tr-rack').contains(document.activeElement))list.focus({preventScroll:true})
    }
    $('.tr-dock').scrollTop=0
    focus=i;isolated=solo
    rows.forEach((r,k)=>{for(const el of [r,pins[k]])el.setAttribute('aria-pressed',String(i===k))})
    rig?.select(i,solo)
    detail()
  }
  function update(data){
    fleet=data
    const id=ids[node], m=fleet[id], b=m?.bundle, now=HC.api.now()
    const l=b?.live
    record=!b?.mismatch&&l&&b.asset_id===id&&(!l.asset_id||l.asset_id===id)&&(!l.machine_id||l.machine_id===id)&&l.ts_epoch_ms<=now+5000?l:null
    const fields=record?Rig.readingsFor(record):{}
    values=channels.map(c=>fields[c.field]??null)
    active=!!(record&&b.online&&now-record.ts_epoch_ms<=120000)
    notes=assess(channels,b,record,fields,active,now)
    forecastExpiry=active&&b?.currentForecast?.observed_ms+30000>=now?b.currentForecast.observed_ms+30000:0
    const status=$('.tr-status'),stamp=$('.tr-meta time')
    $('.tr-meta strong').textContent=HC.machineName(id)
    status.dataset.live=String(active)
    status.textContent=b?.mismatch?'Check sensor profile':!record?'No readings':!active?'Last saved':record.can_fault||values.includes(null)?'Check sensors':record.source==='sim'?'Live · Test machine':'Live · ESP32'
    stamp.textContent=record?time.format(record.ts_epoch_ms)+' IST':''
    if(record)stamp.dateTime=new Date(record.ts_epoch_ms).toISOString()
    else stamp.removeAttribute('datetime')
    rows.forEach((r,i)=>{
      const v=values[i],c=channels[i]
      const html=v==null?'—':v.toFixed(c.dp)+' <small>'+c.unit+'</small>'
      if(r.querySelector('strong').innerHTML!==html)r.querySelector('strong').innerHTML=html
      const info=notes[i], label=info.label?(active?'':'Saved · ')+info.label:''
      text(r.querySelector('.tr-flag'),label)
      r.dataset.tone=pins[i].dataset.tone=info.tone
      pins[i].title=[c.name,v==null?'Unavailable':v.toFixed(c.dp)+' '+c.unit,label].filter(Boolean).join(' · ')
      pins[i].setAttribute('aria-label','Focus on '+pins[i].title)
    })
    const running=active&&!record.can_fault&&record.pump_on===true&&values[3]>0
    $('.tr-mode span').textContent=id+' · '+(!record?'Waiting for valid readings':!active?'Offline. Flow animation paused.':running?'Pump running':record.pump_on===false?'Pump stopped':'Flow unavailable')
    $('.tr-mode a').href='#m-'+id
    $('.tr-mode a').textContent='Open '+HC.machineName(id)+' →'
    rig?.read(values,running,notes,id)
    detail()
  }
  nodes.forEach((button,i)=>button.onclick=()=>{
    node=i
    nodes.forEach((n,k)=>n.setAttribute('aria-pressed',String(k===i)))
    update(fleet)
  })
  rows.forEach((button,i)=>{
    button.onclick=()=>{
      select(i)
      if($('.tr-stage').getBoundingClientRect().top<0) $('.tr-pane').scrollIntoView({block:'start'})
    }
    button.onpointerenter=()=>rig?.hover(i)
    button.onpointerleave=()=>rig?.hover(-1)
    pins[i].onpointerenter=button.onpointerenter
    pins[i].onpointerleave=button.onpointerleave
    pins[i].onclick=()=>select(i)
  })
  inspect.onclick=()=>select(focus,!isolated)
  for(const b of root.querySelectorAll('[data-tool]'))b.onclick=()=>b.dataset.tool==='reset'?select(-1):rig?.zoom(b.dataset.tool==='in' ? .8 : 1.25)
  const timer=setInterval(()=>{
    const now=HC.api.now()
    if(active&&record&&(now-record.ts_epoch_ms>120000||forecastExpiry&&now>forecastExpiry))update(fleet)
  },1000)
  function fail(){
    if(disposed)return
    if(screen.matches(':modal'))expand(false)
    size.hidden=true
    $('.tr-stage').style.cssText='flex:none;min-height:0;height:145px'
    $('.tr-load').textContent='3D view unavailable. Enable WebGL 2 or select a reading for details.'
    $('.tr-load').style.width='85%'
    $('.tr-load').hidden=false
    for(const el of root.querySelectorAll('.tr-tools,.tr-hint,.tr-pins,canvas')) el.hidden=true
    rig?.dispose();rig=null;detail()
  }
  import('./rig-scene.js').then(({scene})=>{
    if(disposed)return
    rig=scene($('canvas'),pins,select)
    $('.tr-load').hidden=true
    for(const el of root.querySelectorAll('.tr-tools,.tr-hint,.tr-pins'))el.hidden=false
    update(fleet)
    if(focus>=0)select(focus)
    $('canvas').addEventListener('webglcontextlost',fail)
  }).catch(fail)
  return {update,dispose(){disposed=true;clearInterval(timer);rig?.dispose();screen.close();root.replaceChildren()}}
}
