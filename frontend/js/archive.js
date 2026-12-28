(() => {
  const el=id=>document.getElementById('ar-'+id)
  const box=document.getElementById('archive')
  const view=box.closest('.view')
  const fmt=new Intl.NumberFormat('en-IN',{maximumFractionDigits:3,useGrouping:false})
  const fields=channels=>channels.map(c=>c[4])
  const projected=HC.rigChannels
  const lives=['pump','filter','oil']
  const lifeValues=d=>lives.map(k=>d?.components?.[k]?.rul_h)
  const metric=x=>Number.isFinite(x)?fmt.format(x):'—'
  let data=[],cursor,controller,selected,signature='',waiting=false
  const EX=HC.excavators
  const enabled=()=>view.classList.contains('on') && ['admin','customer'].includes(HC.auth.user()?.role)
  const assets=Object.keys(HICORE_CONFIG.liveMachines).filter(id=>/^hicore-node-[1-5]$/.test(id))
  let roster=''
  document.getElementById('rig-history').onclick=()=>EX.requested=document.getElementById('rig-asset').value
  document.getElementById('ex-records').onclick=e=>EX.requested=e.currentTarget.dataset.records
  let serviceRequested=false
  document.getElementById('sv-history').onclick=e=>{
    if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey)serviceRequested=true
  }
  const eventKeys=Object.keys(EX.events)
  const serviceExport=view.querySelector('#hx')
  function showSection(service){
    el('sections').hidden=box.hidden
    el('records').setAttribute('aria-pressed',String(!service))
    el('events').setAttribute('aria-pressed',String(service))
    el('service').hidden=serviceExport.hidden=!service
    el('exports').hidden=service
    box.classList.toggle('ar-inactive',service)
  }
  el('events').onclick=()=>showSection(true)
  el('records').onclick=()=>showSection(false)
  const key=()=>['asset','kind','from','to'].map(x=>el(x).value).join('|')
  const controls=()=>{
    for(const id of ['csv','print'])el(id).disabled=waiting||!data.length
    el('more').hidden=waiting||!cursor
    el('fetch').disabled=waiting
  }
  function reset(){
    closeReport()
    pages.length=0
    controller?.abort()
    controller=null;data=[];cursor=null;signature='';waiting=false
    el('table').hidden=true
    el('data').tHead.replaceChildren()
    el('data').tBodies[0].replaceChildren()
    el('snapshots').replaceChildren()
    el('table').scrollTop=0
    el('range').textContent=''
    el('summary').textContent='Select Apply to load this date range.'
    controls()
  }
  const sourceName=d=>selected.demo?'Fleet records':HC.machineName(d.asset_id)
  const day=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric'})
  const clock=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})
  const zone=Intl.DateTimeFormat().resolvedOptions().timeZone
  const shortNames={flow:'Oil flow',temp:'Oil temp.',dp:'Filter ΔP',rise:'Pump ΔP',level:'Oil level',vib:'Vibration',part:'Contamination'}
  const lifeLabels=['Pump','Filter','Oil']
  const node=(tag,text,cls)=>{
    const elem=document.createElement(tag)
    if(text!=null)elem.textContent=text
    if(cls)elem.className=cls
    return elem
  }
  function timeCell(ms){
    const time=node('time',clock.format(ms))
    time.dateTime=new Date(ms).toISOString()
    time.append(node('small','.'+String(ms%1000).padStart(3,'0')))
    time.title=day.format(ms)+' '+time.textContent+' · '+zone
    return time
  }
  function readingStatus(row){
    if(row.source==='demo'||row.status!=='healthy')return row.status
    if(row.can_fault||(Number.isInteger(row.sensor_ok)&&row.sensor_ok!==127)||
       row.issues?.some(flag=>/^(invalid|flat|spike|mismatch):/.test(flag)))return 'Check sensors'
    return row.issues?.length?'Check data':row.status
  }
  function status(value){
    const badge=node('span',value||'—','ar-status')
    badge.dataset.state=String(value).toLowerCase()
    return badge
  }
  function readingHead(row,channels){
    for(const [k,name,unit] of channels){
      const th=node('th',shortNames[k]||name)
      th.title=name+' ('+unit+')'
      th.setAttribute('aria-label',th.title)
      th.scope='col'
      th.append(node('small',unit))
      row.append(th)
    }
  }
  function readingCells(row,channels,read){
    for(const [k,name,unit,,field] of channels){
      const td=row.insertCell()
      td.dataset.label=shortNames[k]||name
      td.append(metric(read(field)),node('small',unit,'ar-unit'))
    }
  }
  // Explain a saved status using its own profile. Never re-grade history with newer limits.
  let rules, lookup
  const pages=[]
  const causes={
    vibration_rms_mms:['High pump vibration','mm/s','pump'],
    filter_dp_bar:['High filter ΔP','bar','filter'],
    oil_temp_c:['High oil temperature','°C','oil'],
    oil_level_pct:['Low oil level','%','oil'],
    oil_cleanliness_iso4um:['High contamination','ISO (est.)','oil'],
    pump_vol_eff_index:['Low pump flow','%','pump']
  }
  const sameProfile=(a,b)=>!!a?.profile_hash&&!!a.thresholds_hash&&
    a.profile_hash===b?.profile_hash&&a.thresholds_hash===b?.thresholds_hash
  async function loadRules(){
    if(rules)return
    try{
      const response=await fetch('/spec.json')
      if(response.ok)rules=await response.json()
    }catch{ /* Preserve the stored status if its limits cannot be loaded. */ }
  }
  function crossings(d,values){
    if(!sameProfile(d,rules))return []
    const hits=[]
    for(const [field,[name,unit,part]] of Object.entries(causes)){
      const limit=rules.thresholds?.[field]
      if(!limit)continue
      const [warn,critical,sign]=limit
      // These are the same operating conditions used by the ingestion rules.
      if(field==='filter_dp_bar'&&(!d.pump_on||!Number.isFinite(values.oil_temp_c)||
        (values.oil_temp_c<40&&values[field]<rules.profile.bypass)))continue
      const flow=field==='pump_vol_eff_index'
      if(flow&&(!(values.pump_dp_bar>=80)||!Number.isFinite(values.flow_lpm)))continue
      const value=flow?d.pump_vol_eff_index:values[field]
      if(!Number.isFinite(value)||sign*(value-warn)<0)continue
      const severe=sign*(value-critical)>=0
      const rank=severe?'critical':'warning'
      const amount=v=>metric(flow?v*100:v)+(unit==='%'?'':' ')+unit
      const label=flow&&values.flow_lpm===0?(d.pump_on===false?'No flow · pump off':'No oil flow'):name
      hits.push({field:flow?'flow_lpm':field,rank,label,part,
        actual:flow?metric(values.flow_lpm)+' L/min at '+metric(values.pump_dp_bar)+' bar':amount(value),
        comparison:(flow?amount(value)+' of expected flow · ':'')+(severe?'Critical':'Warning')+
          (sign>0?' ≥ ':' ≤ ')+amount(severe?critical:warn)})
    }
    return hits.sort((a,b)=>Number(b.rank==='critical')-Number(a.rank==='critical'))
  }
  function explainRow(row,d,values){
    if(!['critical','warning'].includes(d.status))return
    const matches=crossings(d,values)
    const hits=matches[0]?.rank===d.status?matches:[]
    const reason=hits[0]?.label||(sameProfile(d,rules)?'Cause unavailable':'Limits unavailable')
    row.classList.add('ar-flagged')
    const label=node('span',reason+(hits.length>1?' +'+(hits.length-1):''),'ar-reason')
    row.cells[2].append(label)
    for(const hit of hits){
      const cell=row.cells[3+projected.findIndex(c=>c[4]===hit.field)]
      cell.dataset.alert=hit.rank
      cell.title=hit.label+' · '+hit.comparison
    }
    const open=node('button','Why & forecast','ar-why no-print')
    open.type='button'
    open.setAttribute('aria-haspopup','dialog')
    open.setAttribute('aria-label','Why & forecast · '+label.textContent+' · '+timeCell(d.ts_epoch_ms).title)
    row.cells[1].append(open)
    row.onclick=e=>{
      if(e.target===open||!window.getSelection()?.toString())openReport(d,hits)
    }
  }

  const report=node('dialog',null,'no-print')
  report.id='ar-report'
  report.setAttribute('aria-labelledby','ar-report-title')
  box.append(report)
  function closeReport(){
    lookup?.abort()
    lookup=null
    if(report.open)report.close()
    report.replaceChildren()
  }
  report.oncancel=closeReport
  report.onclick=e=>{if(e.target===report)closeReport()}
  const stamp=ms=>day.format(ms)+' · '+timeCell(ms).textContent
  const trained=p=>p?.trained===true&&!!p.model_version&&!/^persistence/i.test(p.model_version)&&
    eventKeys.some(k=>Object.hasOwn(Hydraulics.stateNames,p.events?.[k]?.state))
  function forecastSummary(p){
    if(!p)return 'No forecast saved for this timestamp.'
    if(!trained(p))return 'No forecast · '+(p.reason||'Model unavailable')
    const flagged=eventKeys.filter(k=>['indicated','elevated','watch'].includes(p.events?.[k]?.state))
    if(!flagged.length&&['warning','critical'].includes(p.status))return p.status==='critical'?'Urgent inspection advised':'Inspection advised · fault unconfirmed'
    if(!flagged.length)return eventKeys.every(k=>p.events?.[k]?.state==='low')?'All five risks low':'No elevated risk recorded'
    return flagged.map(k=>EX.events[k]+' · '+EX.eventLabel(p.events[k])).join(' / ')
  }
  function earlierForecast(container,p,time,part){
    const list=node('dl',null,'ar-risks-list')
    for(const k of eventKeys){
      const event=p.events?.[k]
      const pair=node('div')
      const v=Hydraulics.eventView(p,k,true)
      const risk=node('dd',v?.advisory?v.text+' · '+v.when:EX.eventLabel(event))
      if(event)risk.dataset.risk=v?.state||event.state
      pair.append(node('dt',EX.events[k]),risk)
      list.append(pair)
    }
    const delay=time-p.observed_ms
    const gap=delay<60000?metric(delay/1000)+' s':delay<3600000?Math.floor(delay/60000)+' min':
      Math.floor(delay/3600000)+' h '+Math.floor(delay%3600000/60000)+' min'
    container.replaceChildren(node('p',stamp(p.observed_ms)+' · '+gap+' earlier','ar-stamp'),list)
    const estimate=Hydraulics.serviceTime(p,p.components?.[part])
    if(part&&estimate){
      const value=estimate.short+(estimate.faultWindow?' · Fault window '+estimate.faultWindow:'')
      container.append(node('p',Hydraulics.names[part]+(estimate?.planned?' check · ':' estimated life · ')+value,'ar-estimate'))
    }
  }

  // Query only when a reading is opened. Reuse overlapping pages within this selection.
  async function predictionPage(asset,before,signal){
    const cached=pages.find(p=>before<=p.end&&before>=p.start)
    if(cached)return cached
    const params=new URLSearchParams({kind:'predictions',machine:asset,before})
    const response=await fetch('/api/data?'+params,{signal,cache:'no-store'})
    if(!response.ok)throw Error('request')
    const records=await response.json()
    if(signal.aborted||!Array.isArray(records)||records.some(p=>p.asset_id!==asset||
      !Number.isSafeInteger(p.ts_epoch_ms)||p.ts_epoch_ms<1||p.ts_epoch_ms>before))throw Error('records')
    records.sort((a,b)=>b.ts_epoch_ms-a.ts_epoch_ms)
    const page={end:before,start:records.length<120?1:records.at(-1).ts_epoch_ms,records}
    pages.unshift(page)
    if(pages.length>8)pages.pop()
    return page
  }
  async function findEarlier(d,current,earlier,request,part,before=d.ts_epoch_ms){
    const time=d.ts_epoch_ms
    const more=(message,action)=>{
      const button=node('button',action,'btn')
      button.type='button'
      button.onclick=()=>findEarlier(d,current,earlier,request,part,before)
      earlier.replaceChildren(node('p',message),button)
    }
    earlier.textContent='Looking up earlier forecasts…'
    try{
      for(let i=0;i<6;i++){
        const page=await predictionPage(d.asset_id,before,request.signal)
        if(lookup!==request||!enabled())return
        const valid=page.records.filter(p=>p.ts_epoch_ms<=before&&p.observed_ms===p.ts_epoch_ms&&
          sameProfile(d,p)&&p.stream===d.source+'/'+d.fw_version)
        if(before===time)current.textContent=forecastSummary(valid.find(p=>p.observed_ms===time))
        const previous=valid.find(p=>p.observed_ms<time&&trained(p))
        if(previous){earlierForecast(earlier,previous,time,part);return}
        if(page.start===1){earlier.textContent='No earlier model forecast found for this machine and data source.';return}
        before=page.start-1
        earlier.textContent='Searching before '+clock.format(page.start)+' on '+day.format(page.start)+'…'
      }
      more('No matching forecast in these records.','Search older forecasts')
    }catch{
      if(lookup!==request||!enabled())return
      if(before===time)current.textContent='Forecast lookup unavailable.'
      more('Could not load earlier forecasts.','Retry')
    }
  }
  // Count only adjoining records in view, stopping at a gap or a change of operating state.
  function runOfReadings(d,hit){
    const index=data.indexOf(d)
    let last=d
    for(let i=index+1;i<data.length;i++){
      const r=data[i]
      if(r.status!==d.status||r.source!==d.source||r.fw_version!==d.fw_version||
        r.pump_on!==d.pump_on||!sameProfile(r,d)||last.ts_epoch_ms-r.ts_epoch_ms>10000||
        !crossings(r,Rig.readingsFor(r)).some(h=>h.label===hit.label&&h.rank===hit.rank))break
      last=r
    }
    const count=data.indexOf(last)-index+1
    return count>1?count+' readings over '+metric((d.ts_epoch_ms-last.ts_epoch_ms)/1000)+' s':''
  }
  function openReport(d,hits){
    if(!enabled()||selected.asset!==d.asset_id||signature!==key())return
    const request=lookup=new AbortController()
    const card=node('div',null,'ar-report-card')
    const heading=node('div',null,'ar-report-head')
    const title=node('h2',HC.machineName(d.asset_id))
    title.id='ar-report-title'
    const close=node('button','×')
    close.type='button'
    close.setAttribute('aria-label','Close reading details')
    close.onclick=closeReport
    heading.append(title,close)
    card.append(heading,node('p',stamp(d.ts_epoch_ms),'ar-stamp'),node('h3','What happened'))
    for(const hit of hits){
      const block=node('div',null,'ar-hit')
      const bar=node('div')
      bar.append(node('strong',hit.label),status(hit.rank))
      block.append(bar,node('b',hit.actual),node('p',hit.comparison))
      if(hit===hits[0]){
        const span=runOfReadings(d,hit)
        if(span)block.append(node('p',span))
      }
      card.append(block)
    }
    if(!hits.length){
      card.append(status(d.status),node('p',!sameProfile(d,rules)?
        'The limits used for this reading are unavailable.':'The saved data does not identify a reliable trigger.'))
    }
    if(d.pump_on===false&&hits.some(h=>h.field==='flow_lpm')){
      card.append(node('p','The pump was marked off. The flow check still runs at 80 bar or more. This alert alone cannot confirm a pump failure.'))
    }
    if(d.can_fault||d.sensor_ok!==127||d.issues?.length)card.append(node('p','The record includes sensor or data quality flags.'))
    const current=node('p','Checking…','ar-current')
    const earlier=node('div',null,'ar-earlier')
    earlier.setAttribute('role','status')
    card.append(node('h3','Forecast at this reading'),current,node('h3','Earlier forecast'),earlier)
    report.replaceChildren(card)
    report.showModal()
    report.scrollTop=0
    findEarlier(d,current,earlier,request,hits[0]?.part)
  }

  function renderTable(batch){
    const table=el('data'),channels=selected.demo?HC.demoChannels:HC.rigChannels
    const forecast=selected.kind==='predictions'
    const lead=['Date','Time',forecast?'Condition':selected.demo?'Phase':'Status']
    const outlook=['Service estimate',...Object.values(EX.events)]
    if(!table.tHead.rows.length){
      const head=table.tHead.insertRow()
      for(const title of forecast?[...lead,...outlook]:lead){
        const th=node('th',title);th.scope='col';head.append(th)
      }
      if(!forecast)readingHead(head,channels)
    }
    const rows=document.createDocumentFragment()
    for(const d of batch){
      const row=node('tr')
      row.insertCell().textContent=day.format(d.ts_epoch_ms)
      row.insertCell().append(timeCell(d.ts_epoch_ms))
      row.insertCell().append(selected.demo&&!forecast?d.phase||'—':status(forecast?d.status:readingStatus(d)))
      if(forecast){
        const estimate=d.inspect_now?'Inspect now':d.service_min_h==null?'Routine':d.service_min_h+'–'+d.service_max_h+' h'
        const cells=[estimate,...eventKeys.map(k=>EX.eventLabel(d.hydraulic_outlook?.events?.[k]))]
        cells.forEach((value,i)=>{
          const td=row.insertCell(),[label,duration]=value.split(' · ')
          td.dataset.label=outlook[i]
          td.textContent=label
          if(duration)td.append(node('small',duration,'ar-duration'))
        })
      }else{
        const values=selected.demo?d:Rig.readingsFor(d)
        readingCells(row,channels,k=>values[k])
        if(!selected.demo)explainRow(row,d,values)
      }
      rows.append(row)
    }
    table.tBodies[0].append(rows)
  }

  // A snapshot has one timestamp and status, with a separate set of values for each horizon.
  function snapshot(d){
    const hasCurve=!!d.curve?.length
    const group=node(hasCurve?'details':'div',null,'ar-point')
    const row=node(hasCurve?'summary':'div',null,'ar-line')
    const stamp=node('span',day.format(d.ts_epoch_ms),'ar-day')
    const when=node('span')
    when.append(stamp,timeCell(d.ts_epoch_ms))
    const state=node('span')
    state.append(status(d.status))
    if(['critical','warning'].includes(d.status)){
      const flagged=lives.filter(k=>d.components?.[k]?.status===d.status)
      if(flagged.length)state.append(node('small',flagged.map(k=>({pump:'Pump',filter:'Filter',oil:'Oil'})[k]).join(' · '),'ar-parts'))
    }
    row.append(when,state)
    group.append(row)
    if(!hasCurve){
      row.append(node('span',d.reason?'Unavailable · '+d.reason:'No forecast available','ar-missing'))
      return group
    }
    const available=d.trained&&!/^persistence/i.test(d.model_version||'')
    row.append(node('span',available?'Available':'Last reading only','ar-type'))
    lives.forEach((part,i)=>{
      const cell=node('span',null,'ar-life')
      const estimate=available&&Hydraulics.serviceTime(d,d.components?.[part])
      cell.append(node('small',lifeLabels[i]),(estimate?.short?(estimate.planned?'Check · ':'Life · ')+estimate.short:'')||(d.components?.[part]?.status==='warning'?'Check advised':'—'))
      if(estimate?.faultWindow)cell.append(node('span','Fault window · '+estimate.faultWindow,'mut sm ar-parts'))
      row.append(cell)
    })
    row.append(node('span',null,'ar-arrow'))
    const body=node('div',null,'ar-detail')
    const risks=node('div',null,'ar-risks')
    for(const k of eventKeys){
      const panel=node('div')
      const v=Hydraulics.eventView(d,k,true)
      panel.append(node('small',EX.events[k]),v?.advisory?v.text+' · '+v.when:EX.eventLabel(d.events?.[k]))
      risks.append(panel)
    }
    if(!available)body.append(node('p',d.reason||'No forecast was available.'))
    const table=node('table')
    table.setAttribute('aria-label',available?'Forecast by operating hour':'Last reading by operating hour')
    const head=table.createTHead().insertRow()
    head.append(node('th','Hours'))
    readingHead(head,projected)
    const rows=table.createTBody()
    for(const point of d.curve){
      const tr=rows.insertRow()
      tr.insertCell().textContent=point.hours+' h'
      readingCells(tr,projected,key=>point[key]?.[1])
    }
    body.append(risks,table)
    group.append(body)
    return group
  }
  function render(batch){
    const grouped=selected.kind==='predictions'&&!selected.demo
    const snapshots=el('snapshots')
    el('data').hidden=grouped
    snapshots.hidden=!grouped
    if(grouped){
      if(!snapshots.childElementCount){
        const header=node('div',null,'ar-line ar-heading')
        for(const label of ['Time','Status','Forecast',...lifeLabels])header.append(node('span',label))
        snapshots.append(header)
      }
      snapshots.append(...batch.map(snapshot))
    }else renderTable(batch)
    el('table').hidden=!data.length
    if(!data.length){
      el('summary').textContent=''
      el('range').textContent='No stored records for this selection.'
      return
    }
    const first=data.at(-1).ts_epoch_ms,last=data[0].ts_epoch_ms
    const sameDay=day.format(first)===day.format(last)
    el('table').classList.toggle('ar-one-day',sameDay)
    const noun=selected.kind==='history'?'reading':'record'
    el('summary').textContent=data.length+' '+noun+(data.length===1?'':'s')
    const span=sameDay?day.format(first)+(data.length>1?' · '+clock.format(first)+' – '+clock.format(last):''):day.format(first)+' – '+day.format(last)
    el('range').textContent=span+' · Local time'
    el('range').title=zone
  }
  async function fetchRows(older=false){
    if(!enabled()||!el('asset').value)return
    if(!older){
      reset()
      const start=el('from').value?Date.parse(el('from').value):1
      const end=el('to').value?Date.parse(el('to').value)+999:Number.MAX_SAFE_INTEGER
      if(!Number.isFinite(start+end)||start<1||start>end){el('summary').textContent='Check the start and end times.';return}
      selected={asset:el('asset').value,kind:el('kind').value,start,end}
      selected.demo=EX.visible().some(m=>m.id===selected.asset)
      el('title').textContent=HC.machineName(selected.asset)+' · '+el('kind').selectedOptions[0].text
      cursor=end;signature=key()
    }
    if(!cursor||waiting||signature!==key())return
    const request=controller=new AbortController()
    waiting=true;controls();el('summary').textContent='Retrieving saved records…'
    try{
      const q=selected.demo ? EX.params(selected.kind,selected.asset) : new URLSearchParams({kind:selected.kind,machine:selected.asset})
      q.set('before',String(cursor))
      const response=await fetch('/api/data?'+q,{cache:'no-store',signal:request.signal})
      if(!response.ok)throw Error('http')
      const page=await response.json()
      if(!selected.demo)await Promise.all([Rig.ready,selected.kind==='history'&&loadRules()])
      if(request!==controller||!enabled())return
      if(!Array.isArray(page)||page.some(d=>d.asset_id!==selected.asset||(selected.demo && d.source!=='demo')||!Number.isSafeInteger(d.ts_epoch_ms)||d.ts_epoch_ms>cursor))throw Error('response')
      const batch=page.filter(d=>d.ts_epoch_ms>=selected.start).sort((a,b)=>b.ts_epoch_ms-a.ts_epoch_ms)
      cursor=batch.length===120&&batch.at(-1).ts_epoch_ms>selected.start?batch.at(-1).ts_epoch_ms-1:null
      data.push(...batch);render(batch)
    }catch(e){
      if(request===controller){el('summary').textContent='Could not retrieve records. Retry the request.';if(!data.length)cursor=null}
    }finally{if(request===controller){waiting=false;controls()}}
  }
  function sync(){
    if(!enabled()){box.hidden=true;showSection(true);reset();return}
    const u=HC.auth.user(), demos=EX.visible()
    const choices=(u.role==='admin'||u.customer==='SEM'?assets:[]).map(id=>[id,HC.machineName(id)])
    for(const m of demos)choices.push([m.id,m.id+' · '+m.demo.name])
    const ids=choices.map(([id])=>id), next=ids.join('|')
    const previous=el('asset').value, requested=EX.requested
    if(roster!==next){
      roster=next
      el('asset').replaceChildren(...choices.map(([id,title])=>new Option(title,id)))
      if(ids.includes(previous))el('asset').value=previous
      else reset()
    }
    const keepService=!box.hidden&&!el('service').hidden&&!requested
    box.hidden=!ids.length
    showSection(box.hidden||keepService||serviceRequested)
    serviceRequested=false
    if(requested && ids.includes(requested)){
      el('asset').value=requested; EX.requested=''
      el('from').value=el('to').value='';el('kind').value='history';reset()
    }
    if(!box.hidden && !signature)fetchRows()
  }
  EX.syncArchive=()=>{
    if(enabled() && EX.visible().map(m=>m.id).join('|')!==Array.from(el('asset').options).map(o=>o.value).filter(id=>!assets.includes(id)).join('|'))sync()
  }
  for(const id of ['from','to'])el(id).oninput=reset
  for(const id of ['asset','kind'])el(id).onchange=()=>fetchRows()
  const dates=el('dates')
  dates.onclick=()=>dates.setAttribute('aria-expanded',String(dates.getAttribute('aria-expanded')!=='true'))
  el('clear').onclick=()=>{
    el('from').value=el('to').value=''
    dates.setAttribute('aria-expanded','false')
    fetchRows()
  }
  el('fetch').onclick=()=>fetchRows()
  el('more').onclick=()=>fetchRows(true)
  el('print').onclick=()=>{
    if(!enabled()||signature!==key()||!data.length)return
    document.body.classList.add('print-archive')
    const collapsed=el('snapshots').querySelectorAll('details:not([open])')
    for(const row of collapsed)row.open=true
    try{window.print()}finally{
      for(const row of collapsed)row.open=false
      document.body.classList.remove('print-archive')
    }
  }
  el('csv').onclick=()=>{
    if(!enabled()||signature!==key()||!data.length)return
    const history=selected.kind==='history'
    const keys=fields(selected.demo?HC.demoChannels:HC.rigChannels)
    const header=['machine','ts_epoch_ms','source','status',...(history?keys:selected.demo?
      ['service_min_h','service_max_h','inspect_now',...eventKeys]:['forecast_hours',...fields(projected),...lives.map(k=>k+'_rul_h'),...eventKeys,'model_version'])]
    const rows=data.flatMap(d=>{
      const base=[HC.machineName(d.asset_id),d.ts_epoch_ms,d.source||d.stream||sourceName(d),history?readingStatus(d):d.status]
      if(history){
        const r=selected.demo?d:Rig.readingsFor(d)
        return [[...base,...keys.map(k=>r[k])]]
      }
      return selected.demo?[[...base,d.service_min_h,d.service_max_h,d.inspect_now,...eventKeys.map(k=>EX.eventLabel(d.hydraulic_outlook?.events[k]))]]:
        (d.curve?.length?d.curve:[{}]).map(point=>[...base,point.hours,...fields(projected).map(k=>point[k]?.[1]),...lifeValues(d),...eventKeys.map(k=>d.events?.[k]?.state),d.model_version])
    })
    const quote=x=>{
      const raw=x==null?'':typeof x==='object'?JSON.stringify(x):String(x)
      return '"'+(typeof x==='string'&&/^[\s]*[=+@-]/.test(raw)?"'":'')+raw.replaceAll('"','""')+'"'
    }
    const csv=[header,...rows].map(row=>row.map(quote).join(',')).join('\r\n')
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}))
    a.download=HC.machineName(selected.asset).replaceAll(' ','-')+'-'+selected.kind+'-'+data[0].ts_epoch_ms+'.csv'
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000)
  }
  new MutationObserver(sync).observe(view,{attributes:true,attributeFilter:['class']})
  sync()
})()
