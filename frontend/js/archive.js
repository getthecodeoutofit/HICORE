(() => {
  const el=id=>document.getElementById('ar-'+id)
  const box=document.getElementById('archive')
  const view=box.closest('.view')
  const fmt=new Intl.NumberFormat('en-IN',{maximumFractionDigits:3,useGrouping:false})
  const timestamp=t=>new Date(t).toLocaleString('en-GB',{hour12:false})+'.'+String(t%1000).padStart(3,'0')
  const signal=['oil_temp_c','flow_lpm','pump_dp_bar','filter_dp_bar','vibration_rms_mms','oil_level_pct','oil_cleanliness_iso4um']
  const headers=['Local time','Source','Status','Oil °C','L/min','Pump pressure (bar)','Filter pressure drop (bar)','mm/s','Level %','Oil cleanliness']
  const labels=['Local time','Forecast','Status','Hours','Oil °C','Filter blockage (bar)','Pump efficiency','mm/s','Oil cleanliness']
  const metric=x=>Number.isFinite(x)?fmt.format(x):'—'
  let data=[],cursor,controller,selected,signature='',waiting=false
  const enabled=()=>{
    const u=HC.auth.user()
    return view.classList.contains('on')&&(u?.role==='admin'||(u?.role==='customer'&&u.customer==='SEM'))
  }
  const assets=Object.keys(HICORE_CONFIG.liveMachines).filter(id=>/^hicore-node-[1-5]$/.test(id))
  for(const a of assets)el('asset').add(new Option(a,a))
  document.getElementById('rig-history').onclick=()=>el('asset').value=document.getElementById('rig-asset').value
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
  const columns=()=>selected.kind==='history'?headers:labels
  function values(d){
    const time=timestamp(d.ts_epoch_ms)
    if(selected.kind==='history')return [[time,d.source==='sim'?'Test machine':d.source,d.status,...signal.map(k=>metric(d[k]))]]
    return (d.curve||[]).map(v=>[time,d.trained&&!/^persistence/i.test(d.model_version||'')?'Available':'Last reading only',d.status,v.hours,...['oil_temp_c','filter_dp_norm','pump_vol_eff_index','vibration_rms_mms','oil_cleanliness_iso4um'].map(k=>metric(v[k]?.[1]))])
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
    el('summary').textContent=selected.asset+' · '+(selected.kind==='history'?'Sensor readings':'Forecast snapshots')+' · '+data.length+' loaded'+(cursor?' · Older records may be available':'')
    el('range').textContent=data.length?timestamp(data.at(-1).ts_epoch_ms)+' – '+timestamp(data[0].ts_epoch_ms)+' · '+Intl.DateTimeFormat().resolvedOptions().timeZone+' · '+(selected.kind==='history'?'Newest first':'Rows marked “Last reading only” repeat a reading because no forecast was available.'):'No stored records for this selection.'
  }
  async function fetchRows(older=false){
    if(!enabled())return
    if(!older){
      reset()
      const start=el('from').value?Date.parse(el('from').value):1
      const end=el('to').value?Date.parse(el('to').value)+999:Date.now()+300000
      if(!Number.isFinite(start+end)||start<1||start>end){el('summary').textContent='Check the start and end times.';return}
      selected={asset:el('asset').value,kind:el('kind').value,start,end}
      cursor=end;signature=key()
    }
    if(!cursor||waiting||signature!==key())return
    const request=controller=new AbortController()
    waiting=true;controls();el('summary').textContent='Retrieving saved records…'
    try{
      const q=new URLSearchParams({kind:selected.kind,machine:selected.asset,before:String(cursor)})
      const response=await fetch('/api/data?'+q,{cache:'no-store',signal:request.signal})
      if(!response.ok)throw Error('http')
      const page=await response.json()
      if(request!==controller||!enabled())return
      if(!Array.isArray(page)||page.some(d=>d.asset_id!==selected.asset||!Number.isSafeInteger(d.ts_epoch_ms)||d.ts_epoch_ms>cursor))throw Error('response')
      const batch=page.filter(d=>d.ts_epoch_ms>=selected.start).sort((a,b)=>b.ts_epoch_ms-a.ts_epoch_ms)
      cursor=batch.length===120&&batch.at(-1).ts_epoch_ms>selected.start?batch.at(-1).ts_epoch_ms-1:null
      data.push(...batch);render(batch)
    }catch(e){
      if(request===controller){el('summary').textContent='Could not retrieve records. Retry the request.';if(!data.length)cursor=null}
    }finally{if(request===controller){waiting=false;controls()}}
  }
  function sync(){
    box.hidden=!enabled()
    if(box.hidden){reset();return}
    if(!signature)fetchRows()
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
    const fields=[...new Set(data.flatMap(d=>Object.keys(d)))]
    const quote=x=>{
      const raw=x==null?'':typeof x==='object'?JSON.stringify(x):String(x)
      return '"'+(typeof x==='string'&&/^[\s]*[=+@-]/.test(raw)?"'":'')+raw.replaceAll('"','""')+'"'
    }
    const csv=[fields.map(quote).join(','),...data.map(d=>fields.map(k=>quote(d[k])).join(','))].join('\r\n')
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}))
    a.download=selected.asset+'-'+selected.kind+'-'+data[0].ts_epoch_ms+'.csv'
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000)
  }
  new MutationObserver(sync).observe(view,{attributes:true,attributeFilter:['class']})
  sync()
})()
