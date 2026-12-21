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
  const lifeLabels=['Pump life','Filter life','Oil life']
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
      row.insertCell().append(selected.demo&&!forecast?d.phase||'—':status(d.status))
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
    row.append(when,status(d.status))
    group.append(row)
    if(!hasCurve){
      row.append(node('span',d.reason?'Unavailable · '+d.reason:'No forecast available','ar-missing'))
      return group
    }
    const available=d.trained&&!/^persistence/i.test(d.model_version||'')
    row.append(node('span',available?'Available':'Last reading only','ar-type'))
    lifeValues(d).forEach((v,i)=>{
      const cell=node('span',null,'ar-life')
      cell.append(node('small',lifeLabels[i]),metric(v)+(Number.isFinite(v)?' h':''))
      row.append(cell)
    })
    row.append(node('span',null,'ar-arrow'))
    const body=node('div',null,'ar-detail')
    const risks=node('div',null,'ar-risks')
    for(const k of eventKeys){
      const panel=node('div')
      panel.append(node('small',EX.events[k]),EX.eventLabel(d.events?.[k]))
      risks.append(panel)
    }
    if(!available)body.append(node('p','These values repeat the last reading. No forecast was available.'))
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
      const end=el('to').value?Date.parse(el('to').value)+999:Date.now()+300000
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
      if(!selected.demo)await Rig.ready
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
    showSection(box.hidden||keepService)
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
      const base=[HC.machineName(d.asset_id),d.ts_epoch_ms,d.source||d.stream||sourceName(d),d.status]
      if(history){
        const r=selected.demo?d:Rig.readingsFor(d)
        return [[...base,...keys.map(k=>r[k])]]
      }
      return selected.demo?[[...base,d.service_min_h,d.service_max_h,d.inspect_now,...eventKeys.map(k=>EX.eventLabel(d.hydraulic_outlook?.events[k]))]]:
        (d.curve||[]).map(point=>[...base,point.hours,...fields(projected).map(k=>point[k]?.[1]),...lifeValues(d),...eventKeys.map(k=>d.events?.[k]?.state),d.model_version])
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
