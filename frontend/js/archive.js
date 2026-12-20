(() => {
  const el=id=>document.getElementById('ar-'+id)
  const box=document.getElementById('archive')
  const view=box.closest('.view')
  const fmt=new Intl.NumberFormat('en-IN',{maximumFractionDigits:3,useGrouping:false})
  const timestamp=t=>new Date(t).toLocaleString('en-GB',{hour12:false})+'.'+String(t%1000).padStart(3,'0')
  const fields=channels=>channels.map(c=>c[4])
  const titles=channels=>channels.map(([,name,unit])=>name+' ('+unit+')')
  const projected=HC.rigChannels
  const lives=['pump','filter','oil']
  const lifeValues=d=>lives.map(k=>d?.components?.[k]?.rul_h)
  const headers=['Local time','Source','Status',...titles(HC.rigChannels)]
  const labels=['Local time','Forecast','Status','Hours',...titles(projected),'Pump life (h)','Filter life (h)','Hydraulic oil life (h)',...Object.values(HC.excavators.events)]
  const metric=x=>Number.isFinite(x)?fmt.format(x):'—'
  let data=[],cursor,controller,selected,signature='',waiting=false
  const EX=HC.excavators
  const enabled=()=>view.classList.contains('on') && ['admin','customer'].includes(HC.auth.user()?.role)
  const assets=Object.keys(HICORE_CONFIG.liveMachines).filter(id=>/^hicore-node-[1-5]$/.test(id))
  let roster=''
  document.getElementById('rig-history').onclick=()=>EX.requested=document.getElementById('rig-asset').value
  document.getElementById('ex-records').onclick=e=>EX.requested=e.currentTarget.dataset.records
  const demoHeaders=['Local time','Source','Phase',...titles(HC.demoChannels)]
  const eventKeys=Object.keys(EX.events)
  const demoForecasts=['Local time','Source','Condition','Service estimate',...Object.values(EX.events)]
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
    el('table').querySelector('tbody').replaceChildren()
    el('range').textContent=''
    el('summary').textContent='Choose a time range and fetch records.'
    controls()
  }
  const columns=()=>selected.demo ? (selected.kind==='history'?demoHeaders:demoForecasts) : (selected.kind==='history'?headers:labels)
  const sourceName=d=>selected.demo?'Fleet records':HC.machineName(d.asset_id)
  function values(d){
    const time=timestamp(d.ts_epoch_ms)
    if(selected.demo){
      if(selected.kind==='history')return [[time,sourceName(d),d.phase,...fields(HC.demoChannels).map(k=>metric(d[k]))]]
      const estimate=d.inspect_now?'Inspect now':d.service_min_h==null?'Routine':d.service_min_h+'–'+d.service_max_h+' h'
      return [[time,sourceName(d),d.status,estimate,...eventKeys.map(k=>EX.eventLabel(d.hydraulic_outlook?.events[k]))]]
    }
    if(selected.kind==='history'){
      const readings=Rig.readingsFor(d)
      return [[time,sourceName(d),d.status,...fields(HC.rigChannels).map(k=>metric(readings[k]))]]
    }
    return (d.curve||[]).map(v=>[time,d.trained&&!/^persistence/i.test(d.model_version||'')?'Available':'Last reading only',d.status,v.hours,...fields(projected).map(k=>metric(v[k]?.[1])),...lifeValues(d).map(metric),...eventKeys.map(k=>EX.eventLabel(d.events?.[k]))])
  }
  function render(batch){
    const table=el('table').querySelector('table')
    table.tHead.replaceChildren()
    const head=table.tHead.insertRow()
    for(const title of columns()){
      const th=document.createElement('th');th.textContent=title;head.append(th)
    }
    const rows=document.createDocumentFragment()
    for(const d of batch)for(const cells of values(d)){
      const tr=document.createElement('tr')
      for(const value of cells)tr.insertCell().textContent=value??'—'
      rows.append(tr)
    }
    table.tBodies[0].append(rows)
    el('table').hidden=!data.length
    el('summary').textContent=HC.machineName(selected.asset)+' · '+(selected.kind==='history'?'Sensor readings':'Forecast snapshots')+' · '+data.length+' loaded'+(cursor?' · Older records may be available':'')
    el('range').textContent=data.length?timestamp(data.at(-1).ts_epoch_ms)+' – '+timestamp(data[0].ts_epoch_ms)+' · '+Intl.DateTimeFormat().resolvedOptions().timeZone+' · '+(selected.demo?'30-day history':selected.kind==='history'?'Newest first':'Rows marked “Last reading only” repeat a reading because no forecast was available.'):'No stored records for this selection.'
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
      el('title').textContent=selected.demo?'Machine history':'Stored readings'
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
    if(!enabled()){box.hidden=true;reset();return}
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
    box.hidden=!ids.length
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
  el('clear').onclick=()=>{el('from').value=el('to').value='';fetchRows()}
  el('fetch').onclick=()=>fetchRows()
  el('more').onclick=()=>fetchRows(true)
  el('print').onclick=()=>{
    if(!enabled()||signature!==key()||!data.length)return
    document.body.classList.add('print-archive')
    try{window.print()}finally{document.body.classList.remove('print-archive')}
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
