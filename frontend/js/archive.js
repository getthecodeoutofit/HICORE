// Read-only archive. The service log uses the dashboard's own role-scoped jobs.
(() => {
  const $=id=>document.getElementById('ar-'+id), EX=HC.excavators
  const box=document.getElementById('archive'),view=box.closest('.view')
  const titles={history:'Sensor readings',predictions:'Forecasts',patterns:'Pattern history',service:'Service events'}
  const short=['Flow','Oil temp.','Filter ΔP','Pump ΔP','Oil level','Vibration','Contamination']
  const parts=['pump','filter','oil'],eventKeys=Object.keys(Hydraulics.eventNames)
  const dateFmt=new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric'})
  const timeFmt=new Intl.DateTimeFormat('en-GB',{hour12:false,hour:'2-digit',minute:'2-digit',second:'2-digit'})
  const zone=Intl.DateTimeFormat().resolvedOptions().timeZone
  const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
  const num=(x,dp=2)=>Number.isFinite(x)?x.toFixed(dp):'—'
  const when=t=>dateFmt.format(t)+' · '+timeFmt.format(t)
  const time=t=>'<time datetime="'+new Date(t).toISOString()+'">'+timeFmt.format(t)+'</time><small>'+dateFmt.format(t)+'</small>'
  const seconds=n=>n>0?Number((n/1000).toFixed(1))+' s':'—'
  const enabled=()=>view.classList.contains('on')&&['admin','customer'].includes(HC.auth.user()?.role)
  const fieldKeys=()=> (selection.demo?HC.demoChannels:HC.rigChannels).map(x=>x[4])
  const id=()=>$('asset').value
  const permitted=asset=>EX.archiveAssets().some(x=>x.id===asset)
  const key=()=>[id(),tab,$('from').value,$('to').value].join('|')
  const conditions={healthy:['Healthy','ok'],warning:['Service advised','plan'],critical:['Urgent','act'],act:['Urgent','act'],plan:['Service advised','plan'],ok:['Healthy','ok']}
  const pill=(title,st='nd')=>'<span class="ar-state '+st+'">'+esc(title)+'</span>'
  const state=r=>r.issues?.length||r.can_fault||Number.isInteger(r.sensor_ok)&&r.sensor_ok!==127?['Check signal','nd']:
    Object.hasOwn(conditions,r.status)?conditions[r.status]:['Unrated','nd']
  const trained=r=>selection.demo?!!r.hydraulic_outlook?.events:Assessment.available(r)
  const timestamp=r=>r.ts_epoch_ms??r.end
  let selection,tab='history',data=[],visible=[],filterRows=[],cursor=null,signature='',controller,waiting=false,roster='',opened=false
  const trigger=(asset,mode)=>{EX.requested=asset;EX.archiveMode=mode}
  document.getElementById('rig-history').onclick=()=>trigger(document.getElementById('rig-asset').value,'history')
  document.getElementById('rig-patterns').onclick=()=>trigger(document.getElementById('rig-asset').value,'patterns')
  document.getElementById('ex-records').onclick=e=>trigger(e.currentTarget.dataset.records,'history')
  const buttons=[...$('tabs').querySelectorAll('button')]
  function controls(){
    for(const action of ['csv','print'])$(action).disabled=waiting||!visible.length||signature!==key()
    $('more').hidden=waiting||!cursor
    $('fetch').disabled=waiting
    $('focus').disabled=waiting
  }
  function reset(){
    controller?.abort();controller=null
    $('table').scrollTop=0
    data=[];visible=[];filterRows=[];signature='';cursor=null;waiting=false
    $('table').hidden=$('stats').hidden=$('focus-label').hidden=true
    $('table').querySelector('tbody').replaceChildren()
    $('range').textContent=''
    $('empty').hidden=true
    $('summary').textContent='Select Apply to load this time range.'
    controls()
  }
  function switchTab(next){
    if(!Object.hasOwn(titles,next))return
    const demo=EX.visible().some(m=>m.id===id())
    tab=next==='patterns'&&demo?'history':next
    const service=tab==='service'
    for(const b of buttons){
      b.setAttribute('aria-pressed',String(b.dataset.ar===tab))
      b.disabled=(b.dataset.ar==='patterns'&&demo)||(!id()&&b.dataset.ar!=='service')
    }
    reset()
    box.hidden=service||!id()
    $('service').hidden=!service
    $('actions').hidden=service
    if(service){EX.serviceFilter(id());return}
    $('last').hidden=tab!=='predictions'||demo
    $('last').href='/hydraulics.html?asset='+id().slice(-1)+'&view=last'
    $('title').textContent=titles[tab]
    if($('dates').getAttribute('aria-expanded')!=='true')$('dates').textContent=$('from').value||$('to').value?'Edit dates':'Dates'
    if(id())fetchRows()
  }
  function sync(){
    if(!enabled()){
      opened=false;roster='';box.hidden=$('service').hidden=true
      $('asset').replaceChildren()
      reset()
      return
    }
    const choices=EX.archiveAssets().map(m=>[m.id,m.demo?m.id+' · '+m.demo.name:HC.machineName(m.id)])
      .sort((a,b)=>a[0].localeCompare(b[0]))
    const ids=choices.map(x=>x[0]),signature=ids.join('|')
    const requested=EX.requested,was=id()
    if(opened&&roster===signature&&!requested)return
    const first=!opened;opened=true
    if(roster!==signature){
      roster=signature
      $('asset').replaceChildren(...choices.map(([i,n])=>new Option(n,i)))
      if(ids.includes(was))$('asset').value=was
    }
    $('zone').textContent='Local time · '+(zone==='Asia/Calcutta'?'Asia/Kolkata':zone).replaceAll('_',' ')
    if(!ids.length){switchTab('service');return}
    const prior=first&&history.state?.archive
    if(requested&&ids.includes(requested)){
      $('asset').value=requested
      $('from').value=$('to').value=''
      const mode=EX.archiveMode||'history'
      EX.requested=EX.archiveMode=''
      switchTab(mode)
    }else if(prior&&ids.includes(prior.asset)&&Object.hasOwn(titles,prior.tab)){
      $('asset').value=prior.asset
      $('from').value=prior.from||''
      $('to').value=prior.through||''
      switchTab(prior.tab)
    }else if(first||!ids.includes(was))switchTab(!was?'history':tab)
  }
  EX.syncArchive=sync
  const unitNames=()=> (selection.demo?HC.demoChannels:HC.rigChannels).map(c=>c[2])
  const readings=d=>selection.demo?d:Rig.readingsFor(d)
  function historyCells(r){
    const values=readings(r)
    return [time(r.ts_epoch_ms),selection.demo?esc(r.phase):pill(...state(r)),...fieldKeys().map((k,i)=>{
      const hit=!selection.demo&&HistoryPatterns.valid(r,Rig.config)?HistoryPatterns.hit(r,k,Rig.config):0
      return '<span class="ar-value '+(['','plan','act'][hit])+'">'+num(values[k],HC.rigChannels[i][3])+'</span>'
    })]
  }
  function predictionCells(r){
    const ready=trained(r)
    let risk=''
    if(selection.demo){
      const tag=r.inspect_now?'Inspect now':r.service_min_h==null?'Routine':r.service_min_h+'–'+r.service_max_h+' h'
      return [time(r.ts_epoch_ms),pill(...state(r)),esc(tag),...eventKeys.map(k=>esc(EX.eventLabel(r.hydraulic_outlook?.events?.[k])))]
    }
    if(!ready){
      const legacy=r.trained&&!Assessment.tracked(r)
      return [time(r.ts_epoch_ms),pill(legacy?'Earlier model':'Paused'),
        esc(legacy?'No comparable estimate':Assessment.reason(r)),...parts.map(()=>'—'),'—']
    }
    risk=Assessment.risk(r)
    const link='/hydraulics.html?asset='+id().slice(-1)+'&amp;view=last&amp;at='+r.observed_ms
    const rows=Object.values(r.patterns||{}).flat().filter(x=>x?.persistent)
    const flags=rows.length?' · '+rows.length+' pattern'+(rows.length===1?'':'s'):''
    return [time(r.ts_epoch_ms),pill(...state(r)),'<b>'+esc(risk)+'</b><small>'+esc(Assessment.model(r)+flags)+'</small>',
      ...parts.map(k=>{
        const life=Assessment.life(r,k)
        return '<b>'+esc(life.text)+'</b><small>'+esc(life.range)+'</small>'
      }),'<a class="ar-graph" href="'+link+'" aria-label="Forecast graph for '+when(r.ts_epoch_ms)+'">Graph ↗</a>']
  }
  function patternCells(r,i){
    const s=r.rank===2?'act':'plan'
    const signal='<button type="button" data-period="'+i+'" aria-label="View readings for '+esc(r.label)+' at '+when(r.end)+'">'+esc(r.label)+' ↗</button>'
    return [time(r.end),signal+'<small>'+r.part+(r.loaded?' · Under load':' · Outside model load')+'</small>',
      pill(r.kind,s),r.runs+'<small>'+r.count+(r.count===1?' reading':' readings')+'</small>',
      '<b>'+num(r.extreme)+' '+esc(r.unit)+'</b><small>Limit '+num(r.limit)+'</small>',
      seconds(r.longest),seconds(r.total)]
  }
  function filters(){
    const choices=tab==='predictions'?[['all','All estimates'],['ready','Available'],['paused','Paused'],['warn','Warnings']]:
      tab==='patterns'?[['all','All patterns'],['Recurring','Recurring'],['Sustained','Sustained'],['single','Short / single']]:
      [['all','All readings'],['warn','Warnings'],['urgent','Urgent'],['signal','Check signal']]
    $('focus').replaceChildren(...choices.map(([k,l])=>new Option(l,k)))
  }
  function matches(r){
    const f=$('focus').value
    if(f==='all')return true
    if(tab==='patterns')return f==='single'?['Short run','Single reading'].includes(r.kind):f===r.kind
    if(f==='ready')return trained(r)
    if(f==='paused')return !trained(r)
    if(tab==='predictions'&&!trained(r))return false
    const st=state(r)[1]
    return f==='warn'?['plan','act'].includes(st):f==='urgent'?st==='act':st==='nd'
  }
  function stats(){
    const count=(fn)=>data.filter(fn).length
    const warn=count(r=>(tab!=='predictions'||trained(r))&&['act','plan'].includes(state(r)[1]))
    const peak=count(r=>state(r)[1]==='act')
    const stats=tab==='history'?[['Readings',data.length],['Service advised',warn-peak,'plan'],['Urgent',peak,'act'],['Check signal',count(r=>state(r)[1]==='nd')]]:
      tab==='predictions'?[['Assessments',data.length],['Available',count(trained),'ok'],['Paused / older',data.length-count(trained)],['Warnings',warn,'plan']]:
      [['Patterns',filterRows.length],['Recurring',filterRows.filter(r=>r.kind==='Recurring').length,'plan'],['Sustained',filterRows.filter(r=>r.kind==='Sustained').length,'act'],['Readings checked',count(r=>HistoryPatterns.valid(r,Rig.config))]]
    $('stats').innerHTML=stats.map(([title,value,tone])=>'<div class="'+(value&&tone||'')+'"><span>'+title+'</span><strong>'+value.toLocaleString('en-IN')+'</strong></div>').join('')
    $('stats').hidden=!data.length||selection.demo&&tab==='history'
  }
  function render(){
    if(!selection||signature!==key()||!enabled())return
    filterRows=tab==='patterns'?HistoryPatterns.group(data,Rig.config):data
    visible=filterRows.filter(matches)
    stats()
    const cols=tab==='history'?['Time',selection.demo?'Phase':'Condition',...short]:
      tab==='predictions'?(selection.demo?['Time','Condition','Service estimate',...Object.values(Hydraulics.eventNames)]:['Time','Condition','Outlook','Pump','Filter','Oil','Forecast']):
      ['Last seen','Signal','Pattern','Episodes','Peak / low','Longest','Total']
    const u=unitNames(),table=$('table').querySelector('table')
    table.className='ar-'+tab
    table.tHead.innerHTML='<tr>'+cols.map((x,i)=>'<th scope="col">'+x+(tab==='history'&&i>1?'<small>'+esc(u[i-2])+'</small>':tab==='predictions'&&!selection.demo&&i>=3&&i<=5?'<small>Life · range</small>':'')+'</th>').join('')+'</tr>'
    const cells=tab==='history'?historyCells:tab==='predictions'?predictionCells:patternCells
    table.tBodies[0].innerHTML=visible.map((r,rowIndex)=>'<tr>'+cells(r,rowIndex).map((v,i)=>'<td data-title="'+esc(cols[i]+(tab==='history'&&i>1?' · '+u[i-2]:''))+'">'+v+'</td>').join('')+'</tr>').join('')
    $('table').hidden=!visible.length
    $('empty').hidden=!!visible.length
    $('focus-label').hidden=!filterRows.length||selection.demo&&tab==='history'
    $('empty').textContent=!data.length?'No stored records for this selection.':!filterRows.length?'No threshold crossings in these readings.':'No matches in the loaded records.'
    const note=tab==='patterns'?' · Select a signal to see its readings':
      tab==='predictions'?' · Estimated remaining operating hours':''
    $('summary').textContent=HC.machineName(id())+' · '+visible.length+' shown'+note
    $('range').textContent=data.length?when(data.at(-1).ts_epoch_ms)+' – '+when(data[0].ts_epoch_ms)+(tab==='patterns'?' · Single readings have no duration':''):''
    controls()
  }
  async function fetchRows(older=false){
    if(!enabled()||!id()||!permitted(id()))return
    if(!older){
      reset()
      const start=$('from').value?Date.parse($('from').value):1
      const end=$('to').value?Date.parse($('to').value)+999:Math.floor(HC.api.now())+5000
      if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<1||start>end){$('summary').textContent='Check the start and end times.';return}
      selection={asset:id(),start,end,demo:EX.visible().some(m=>m.id===id())}
      if(location.hash==='#history'){
        const archive={asset:id(),tab,from:$('from').value,through:$('to').value}
        history.replaceState({...history.state,archive},'')
      }
      $('open').href='#m-'+selection.asset.toLowerCase()
      filters()
      cursor=end;signature=key()
    }
    if(!cursor||waiting||signature!==key())return
    const request=controller=new AbortController()
    waiting=true;controls()
    $('summary').textContent='Loading records…'
    try{
      const kind=tab==='patterns'?'history':tab
      const q=selection.demo?EX.params(kind,id()):new URLSearchParams({kind,machine:id()})
      q.set('before',String(cursor))
      const response=await fetch('/api/data?'+q,{cache:'no-store',signal:AbortSignal.any([request.signal,AbortSignal.timeout(25000)])})
      if(!response.ok)throw Error('http')
      const page=await response.json()
      if(!selection.demo)await Rig.ready
      if(request!==controller||!enabled()||!permitted(id())||signature!==key())return
      if(!Array.isArray(page)||page.some(r=>r.asset_id!==id()||selection.demo&&r.source!=='demo'||!Number.isSafeInteger(r.ts_epoch_ms)||r.ts_epoch_ms>cursor))throw Error('response')
      const batch=page.filter(r=>r.ts_epoch_ms>=selection.start).sort((a,b)=>b.ts_epoch_ms-a.ts_epoch_ms)
      const last=batch.at(-1)?.ts_epoch_ms
      cursor=batch.length===120&&last>selection.start?last-1:null
      const shown=visible.length
      data.push(...batch)
      render()
      if(older&&shown<visible.length){
        const row=$('table').querySelector('tbody').rows[shown]
        $('table').scrollTop+=row.getBoundingClientRect().top-$('table').getBoundingClientRect().top-$('table').querySelector('thead').offsetHeight
      }
    }catch(e){
      if(request===controller){
        $('summary').textContent='Could not load records. Try again.'
        if(!data.length)cursor=null
      }
    }finally{if(request===controller){waiting=false;controls()}}
  }
  // Selecting an episode opens its exact local time range. Back restores the pattern view.
  const localTime=t=>new Date(t-new Date(t).getTimezoneOffset()*60000).toISOString().slice(0,19)
  $('table').onclick=e=>{
    const b=e.target.closest('button[data-period]')
    if(!b||tab!=='patterns'||waiting||signature!==key())return
    const r=visible[Number(b.dataset.period)]
    if(!r)return
    history.pushState(null,'',location.href)
    $('from').value=localTime(r.start)
    $('to').value=localTime(r.end)
    $('dates').setAttribute('aria-expanded','true')
    $('dates').textContent='Hide dates'
    switchTab('history')
    $('title').scrollIntoView({block:'center'})
  }
  window.addEventListener('popstate',()=>{
    if(location.hash==='#history'&&enabled()&&history.state?.archive){
      opened=false;sync()
    }
  })
  $('tabs').onclick=e=>{
    const t=e.target.closest('button')
    if(!t||t.disabled||t.dataset.ar===tab)return
    if(tab==='service'&&permitted(document.getElementById('hm').value))$('asset').value=document.getElementById('hm').value
    switchTab(t.dataset.ar)
  }
  for(const k of ['from','to'])$(k).oninput=reset
  $('asset').onchange=()=>switchTab(tab)
  $('dates').onclick=()=>{
    const btn=$('dates'),show=btn.getAttribute('aria-expanded')!=='true'
    btn.setAttribute('aria-expanded',String(show))
    btn.textContent=show?'Hide dates':($('from').value||$('to').value?'Edit dates':'Dates')
  }
  $('focus').onchange=()=>{$('table').scrollTop=0;render()}
  $('clear').onclick=()=>{$('from').value=$('to').value='';fetchRows()}
  $('fetch').onclick=()=>fetchRows()
  $('more').onclick=()=>fetchRows(true)
  const canExport=()=>enabled()&&permitted(id())&&signature===key()&&visible.length
  $('print').onclick=()=>{
    if(!canExport())return
    document.body.classList.add('print-archive')
    try{window.print()}finally{document.body.classList.remove('print-archive')}
  }
  $('csv').onclick=()=>{
    if(!canExport())return
    const fields=fieldKeys()
    const header=tab==='patterns'?['machine','signal','from_ms','last_ms','pattern','episodes','samples','extreme','unit','limit','longest_seconds','total_seconds','loaded']:
      ['machine','ts_epoch_ms','source',selection.demo&&tab==='history'?'phase':'status',...(tab==='history'?fields:selection.demo?
        ['service_min_h','service_max_h','inspect_now',...eventKeys]:
        ['forecast_hours',...fields,...parts.map(k=>k+'_rul_h'),...eventKeys,'model_version','reason','patterns'])]
    const rows=visible.flatMap(r=>{
      const asset=HC.machineName(id())
      if(tab==='patterns')return [[asset,r.key,r.start,r.end,r.kind,r.runs,r.count,r.extreme,r.unit,r.limit,r.longest/1000,r.total/1000,r.loaded]]
      const base=[asset,r.ts_epoch_ms,r.source||r.stream,selection.demo&&tab==='history'?r.phase:r.status]
      if(tab==='history'){const v=readings(r);return [[...base,...fields.map(k=>v[k])]]}
      if(selection.demo)return [[...base,r.service_min_h,r.service_max_h,r.inspect_now,...eventKeys.map(k=>EX.eventLabel(r.hydraulic_outlook?.events?.[k]))]]
      const curves=trained(r)?r.curve:[{}]
      return curves.map(pt=>[...base,pt.hours,...fields.map(k=>pt[k]?.[1]),...parts.map(k=>r.components?.[k]?.rul_h),
        ...eventKeys.map(k=>r.events?.[k]?.state),r.model_version,r.reason,r.patterns])
    })
    const quote=x=>{
      const raw=x==null?'':typeof x==='object'?JSON.stringify(x):String(x)
      return '"'+(typeof x==='string'&&/^[\s]*[=+@-]/.test(raw)?"'":'')+raw.replaceAll('"','""')+'"'
    }
    const csv=[header,...rows].map(row=>row.map(quote).join(',')).join('\r\n')
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}))
    a.download=HC.machineName(id()).replaceAll(' ','-')+'-'+tab+'-'+timestamp(visible[0])+'.csv'
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }
  new MutationObserver(sync).observe(view,{attributes:true,attributeFilter:['class']})
  sync()
})()
