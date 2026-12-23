(() => {
  const banner=document.getElementById('ops-banner'), panel=document.getElementById('ops-panel')
  const names = {IngestErrors:'Sensor intake',AggregateErrors:'Reading summaries',PredictErrors:'Forecast generation',
    ReadErrors:'Dashboard data',SocketErrors:'Live connection',PushErrors:'Live updates',Rejected:'Failed messages'}
  const date = n => new Date(n).toLocaleString('en-IN',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hour12:false})
  if(panel)document.getElementById('ops-details').open=matchMedia('(min-width: 1060px)').matches
  let busy=false, last=null, data=null
  function draw(d) {
    data=d
    const active=d?.checks.filter(c=>c.state==='ALARM') || []
    const unknown=d?.checks.filter(c=>c.state==='INSUFFICIENT_DATA') || []
    const queue=d?.counts || {}
    const title=!d?'System status unavailable':active.length?active.map(c=>names[c.id]).join(' · '):
      queue.open?'Recovery pending':unknown.length?'Some system checks are unavailable':''
    const message = !d ? 'Unable to verify data delivery. Retrying automatically.' :
      active.length ? 'Some readings or forecasts may be delayed.' : queue.open ? queue.open+' failed messages awaiting recovery.' :
      unknown.length ? unknown.map(c=>names[c.id]).join(', ') : ''
    // The fleet router can redirect #alerts to a role's home page. Only hide
    // the warning when the panel is actually displayed. Keep the standalone
    // forecast page's link back to the dashboard.
    if(panel)banner.querySelector('a').hidden=!!document.querySelector('#nav a[href="#alerts"][hidden]')
    const show=!!title && !panel?.closest('.view.on')
    banner.hidden=!show
    if(show){
      const copy=title+' · '+message
      if(banner.querySelector('span').textContent!==copy)banner.querySelector('span').textContent=copy
    }
    if(!panel)return
    const key=JSON.stringify(d)
    if(last===key)return
    last=key
    const ok=d?.checks.filter(c=>c.state==='OK') || []
    const tone=!d?'unknown':active.length?'danger':queue.open||unknown.length?'warn':'pass'
    panel.dataset.tone=tone
    const status=document.getElementById('ops-status')
    const summary=!d?title: [
      ...active.map(c=>names[c.id]+' · Action needed'),
      ...(queue.open?[queue.open+' pending']:[]),
      ...(unknown.length?[unknown.length+' unavailable']:[])
    ].join(' · ') || 'All delivery checks passed'
    if(status.textContent!==summary)status.textContent=summary
    const ring=document.getElementById('ops-ring')
    ring.textContent=d?ok.length+'/'+d.checks.length:'–'
    ring.style.setProperty('--portion',d?(100*ok.length/d.checks.length)+'%':'0%')
    const body=document.getElementById('ops-body')
    const box=document.createDocumentFragment()
    function node(parent,tag,cls,txt) {
      const el=document.createElement(tag)
      el.className=cls
      if(txt!==undefined)el.textContent=txt
      parent.append(el)
      return el
    }
    if(!d)node(box,'p','ops-note',message)
    else {
      const header=node(box,'div','ops-section')
      node(header,'h2','','Delivery checks')
      node(header,'span','ops-date','Checked '+date(d.checked))
      const list=node(box,'ul','ops-list')
      for(const c of [...active,...unknown,...ok]) {
        const item=node(list,'li','ops-'+c.state)
        node(item,'span','ops-name',names[c.id])
        node(item,'span','ops-time',(c.state==='OK'?'Since ':c.state==='ALARM'?'Failed since ':'Unknown since ')+date(c.changed))
      }
      node(box,'h2','ops-recovery','Message recovery')
      const counts=node(box,'div','ops-counts')
      for(const [key,label] of [['recovered','Resolved'],['open','Pending'],['quarantined','For review']]){
        const counter=node(counts,'div',queue[key]?'ops-'+key:'')
        node(counter,'strong','',queue[key])
        node(counter,'span','',label)
      }
      if(d.replay) {
        const r=d.replay
        const replay=node(box,'details','ops-replay')
        replay.open=!!body.querySelector('.ops-replay[open]')
        node(replay,'summary','','Historical replay')
        node(replay,'p','ops-range',date(r.from)+' – '+date(r.to))
        node(replay,'p','',r.forecasts+' reconstructed forecasts and '+r.warmup+' warm-up readings. Live predictions are unchanged.')
      }
    }
    const restoreFocus=body.contains(document.activeElement)
    body.replaceChildren(box)
    if(restoreFocus)body.querySelector('.ops-replay summary')?.focus({preventScroll:true})
  }
  async function poll(){
    if(document.hidden||busy)return
    busy=true
    try{
      const r=await fetch('/api/data?kind=operations',{cache:'no-store',signal:AbortSignal.timeout(12000)})
      if(!r.ok)throw Error()
      draw(await r.json())
    } catch {draw(null)} finally {busy=false}
  }
  addEventListener('hashchange',()=>{if(last!==null)draw(data)})
  document.addEventListener('visibilitychange',poll)
  poll();setInterval(poll,30000)
})()
