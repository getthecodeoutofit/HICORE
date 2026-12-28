(() => {
  const banner=document.getElementById('ops-banner'), panel=document.getElementById('ops-panel')
  const names = {IngestErrors:'Sensor intake',AggregateErrors:'Reading summaries',PredictErrors:'Forecast generation',
    ReadErrors:'Dashboard data',SocketErrors:'Live connection',PushErrors:'Live updates',Rejected:'Failed messages'}
  const date = n => new Date(n).toLocaleString('en-IN',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hour12:false})
  let busy=false, last=null, data=null
  function draw(d) {
    data=d
    if (typeof window !== 'undefined' && window.dispatchEvent && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('hicore:operations',{detail:d}))
    }
    const active=d?.checks.filter(c=>c.state==='ALARM') || []
    const unknown=d?.checks.filter(c=>c.state==='INSUFFICIENT_DATA') || []
    const queue=d?.counts || {}
    const title=!d?'System status unavailable':active.length?active.map(c=>names[c.id]).join(' · '):
      queue.open?'Recovery pending':unknown.length?'Some system checks are unavailable':''
    const notes=[]
    if (queue.open) notes.push(queue.open+' pending')
    if (queue.quarantined) notes.push(queue.quarantined+' set aside for review')
    if (queue.recovered) notes.push(queue.recovered+' resolved')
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
    const box=document.createDocumentFragment()
    function row(tag,txt,cls='') {
      const node=document.createElement(tag)
      node.className=cls;node.textContent=txt;box.append(node)
    }
    row('h2','System alerts')
    row('p',title || 'All seven delivery checks passed',title?'ops-issue':'')
    if(!d)row('p',message)
    else {
      row('p','Last checked '+date(d.checked)+(notes.length?' · '+notes.join(' · '):''),'ops-sub')
      for(const c of [...active,...unknown])
        row('p',names[c.id]+(c.state==='ALARM'?' · Action needed':' · No recent status')+' · '+date(c.changed))
      if (d.replay) {
        const r=d.replay
        row('p','Historical replay · '+date(r.from)+' – '+date(r.to)+' · '+r.forecasts+
          ' reconstructed forecasts and '+r.warmup+' warm-up readings. Live predictions are unchanged.','ops-sub')
      }
      const ok=d.checks.filter(c=>c.state==='OK').sort((a,b)=>b.changed-a.changed)
      if(ok.length) {
        const details=document.createElement('details')
        const header=document.createElement('summary')
        header.textContent='Passing checks ('+ok.length+')';details.append(header)
        details.open=!!panel.querySelector('details[open]')
        for(const c of ok) {
          const p=document.createElement('p')
          p.textContent=names[c.id]+' · OK since '+date(c.changed);details.append(p)
        }
        box.append(details)
      }
    }
    panel.replaceChildren(box)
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
