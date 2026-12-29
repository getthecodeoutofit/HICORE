window.Rig = (() => {
  let channel=-1, spec, config, names, units
  const cache=new Map()
  const $=id=>document.getElementById(id)
  const ready=fetch('/spec.json').then(r=>r.json()).then(d=>{
    config=d
    spec=d.spec
    const byField=new Map(HC.rigChannels.map(c=>[c[4],c]))
    names=spec.fields.map(k=>byField.get(k)?.[1])
    units=spec.fields.map(k=>byField.get(k)?.[2])
  })
  const states=['healthy','warning','critical']
  const stamp=ms=>new Date(ms).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'medium',timeZone:'Asia/Kolkata'})+' IST'
  const validRisk=v=>Number.isFinite(v)&&v>=0&&v<=1
  const risk=c=>c.probabilities?.[8]??c.probability
  const partName={pump:'Pump',filter:'Filter',oil:'Hydraulic oil'}
  const source=m=>m.bundle?.online?'Reporting':'Offline'
  const hours=n=>n+' '+(n===1?'hour':'hours')
  const serviceTime=window.Hydraulics.serviceTime
  function parts(m){
    const p=m.sensor?null:m.bundle?.currentForecast
    return ['pump','filter','oil'].map(key=>{
      const c=p?.components?.[key]
      const rank=c?.evidence?.conflict?-1:Math.max(states.indexOf(c?.status),p?.trained&&!c?.evidence&&c&&validRisk(risk(c))&&risk(c)>=.5?1:-1)
      return {key,c,name:partName[key],rank,time:serviceTime(p,c)}
    })
  }
  function overviewParts(m,archived){
    const row=archived?.row||m.bundle?.live
    const valid=!m.sensor&&row?.pump_on&&row.sensor_ok===127&&!row.can_fault&&!row.issues?.length
    return parts(archived?{bundle:{currentForecast:archived.p}}:m).map(part=>({
      ...part,reading:valid?Hydraulics.partRank(part.key,row,config):-1
    }))
  }
  function focus(m){
    if(!m.bundle?.online||m.sensor||m.st==='nd')return
    const warning=m.st==='act'||m.st==='plan'
    return parts(m).filter(x=>warning?x.rank>0:x.rank===0&&x.time)
      .sort((a,b)=>b.rank-a.rank||(a.time?.mid??Infinity)-(b.time?.mid??Infinity))[0]
  }
  function outlook(m){
    const x=focus(m)
    if(x?.rank===2)return x.name+' needs inspection now.'
    if(!x?.time)return x?.rank>0?Hydraulics.actionFor(x.key,false)+'.':''
    if(x.time.planned)return x.name+' check '+(x.time.mid?'within '+x.time.short:'due now')+'.'
    if(x.time.noDeadline)return (x.rank?Hydraulics.actionFor(x.key,false)+'. ':x.name+' · ')+'Estimated part life '+x.time.short+'.'
    const {when,rangeText}=x.time
    const bounds=rangeText?' ('+rangeText+')':''
    return x.rank?x.name+' needs service '+when+bounds+'.':'Next service expected '+when+'.'
  }
  const healthBand=window.Hydraulics.healthBand
  function machineHealth(rank,components,p){
    if(p?.asset_id==='hicore-node-1'&&p.trained&&Object.hasOwn(p,'health_score')){
      const score=p.health_score
      return Number.isFinite(score)&&score>=0&&score<=100?Math.round(score):null
    }
    return Object.values(components).some(c=>c&&validRisk(risk(c)))?healthBand(rank,components,p):null
  }
  // Keep archived records separate from the live assessment and all booking rules.
  function savedForecast(b){
    const p=b?.prediction
    if(!b||(b.online&&!b.staleForecast)||b.mismatch||!p?.trained||!/^hicore-7-xgb-lstm-/.test(p.model_version)||
      p.asset_id!==b.asset_id||p.profile_hash!==config.profile_hash||p.thresholds_hash!==config.thresholds_hash||
      !Number.isSafeInteger(p.observed_ms)||p.observed_ms>HC.api.now()||!p.events)return null
    const last=b.live||b.history.at(-1)
    if(!last||last.source+'/'+last.fw_version!==p.stream||last.ts_epoch_ms<p.observed_ms||last.ts_epoch_ms-p.observed_ms>15000||
      last.can_fault||last.sensor_ok!==127||last.issues?.length||!last.pump_on||Hydraulics.readingIssue(last,config))return null
    const row=b.history.find(r=>r.ts_epoch_ms===p.observed_ms&&r.asset_id===b.asset_id)
    if(!row?.pump_on||window.Hydraulics.readingIssue(row,config)||row.can_fault||row.sensor_ok!==127||row.issues?.length||
      row.profile_hash!==p.profile_hash||row.thresholds_hash!==p.thresholds_hash||
      row.source+'/'+row.fw_version!==p.stream||!spec.fields.every(k=>Number.isFinite(row[k])))return null
    const components=p.components||{}
    const rank=Math.max(states.indexOf(row.status),states.indexOf(p.status),
      ...Object.values(components).map(c=>states.indexOf(c?.status)),row.fault_flag?1:-1)
    const score=machineHealth(rank,components,p)
    return {row,p,score}
  }
  function map(b){
    const id=b.asset_id
    const saved=cache.get(id)
    const belongs=r=>r&&(!r.asset_id||r.asset_id===id)&&Number.isSafeInteger(r.ts_epoch_ms)&&r.ts_epoch_ms>0
    let l=belongs(b.live)?b.live:null,p=b.prediction
    if(l&&saved?.live?.ts_epoch_ms>l.ts_epoch_ms&&saved.live.ts_epoch_ms<=HC.api.now()+5000)l=saved.live
    if(p&&saved?.prediction?.observed_ms>p.observed_ms)p=saved.prediction
    const mismatch=l && (l.profile_hash!==config.profile_hash||l.thresholds_hash!==config.thresholds_hash)
    const rows=new Map()
    for(const r of [...(saved?.history||[]),...(b.history||[]),l]){
      if(belongs(r)&&r.profile_hash===config.profile_hash&&(!r.thresholds_hash||r.thresholds_hash===config.thresholds_hash))rows.set(r.ts_epoch_ms,r)
    }
    const history=[...rows.values()].sort((a,b)=>a.ts_epoch_ms-b.ts_epoch_ms).slice(-90)
    const hybrid=/^hicore-7-xgb-lstm-/.test(p?.model_version||'')
    const issue=window.Hydraulics.readingIssue(l,config)
    const aligned=!issue && l?.pump_on && l?.sensor_ok===127 && !l?.can_fault && !l?.issues?.length &&
      p?.thresholds_hash===config.thresholds_hash && p?.profile_hash===config.profile_hash &&
      p?.asset_id===id && p?.stream===l.source+'/'+l.fw_version &&
      p?.observed_ms<=l.ts_epoch_ms && l.ts_epoch_ms-p.observed_ms<=15000
    const now=HC.api.now()
    const timely=ts=>Number.isSafeInteger(ts)&&ts<=now+5000&&now-ts<=30000
    const candidate=hybrid ? aligned&&p.trained&&p.events ? {events:p.events,version:p.model_version,synthetic_training:true,observed_ms:p.observed_ms}:null :
      p?.model_version==='seven-warmup'?null:Object.hasOwn(b,'hydraulic_outlook')?b.hydraulic_outlook:saved?.outlook
    const outlook=candidate && timely(candidate.observed_ms) && l && l.pump_on && l.sensor_ok===127 && !l.can_fault && !l.issues?.length &&
      candidate.observed_ms<=l.ts_epoch_ms &&
      l.ts_epoch_ms-candidate.observed_ms<=15000 ? candidate : null
    cache.set(id,{history,live:l,prediction:p,outlook})
    const recent=ts=>Number.isFinite(ts)&&ts<=now+5000&&now-ts<=120000
    const online=!mismatch && recent(l?.ts_epoch_ms)
    const assessment=online && timely(p?.observed_ms) && p.profile_hash===config.profile_hash &&
      (!p.asset_id||p.asset_id===id) && (hybrid||p.model_version==='seven-warmup'?aligned:
        !/^persistence/i.test(p.model_version||'')&&p.observed_ms<=l.ts_epoch_ms&&l.ts_epoch_ms-p.observed_ms<=15000) ? p : null
    const currentForecast=assessment?.trained===true?assessment:null
    const staleForecast=online&&aligned&&hybrid&&p.trained&&!timely(p.observed_ms)&&now-p.observed_ms>30000
    const bundle={...b,staleForecast,live:l,prediction:p,history,mismatch,assessment,currentForecast,online,outlook:online?outlook:null}
    const result={machine_id:id,condition:'nodata',bundle,last_reading_at:l?.timestamp||history.at(-1)?.timestamp}
    if(!online)return result
    const comps=assessment?.components||{}
    const scores=Object.fromEntries(Object.entries(comps).filter(([k,c])=>currentForecast?.trained&&partName[k]&&c&&validRisk(risk(c))).map(([k,c])=>[k,risk(c)]))
    const part=Object.keys(scores).sort((a,b)=>scores[b]-scores[a])[0]
    const readings=readingsFor(l)
    const issues=(l.issues||[]).filter(x=>/^(flat|invalid|spike):/.test(x))
    const invalid=spec.fields.filter((k,i)=>Number.isInteger(l.sensor_ok)&&!(l.sensor_ok & (1<<i)) || issues.some(x=>x.endsWith(':'+k)))
    const sensorIssue=issue||invalid.length||l.can_fault
    const rank=Math.max(states.indexOf(l.status),sensorIssue?-1:states.indexOf(assessment?.status),
      ...Object.values(comps).map(c=>sensorIssue?-1:states.indexOf(c?.status)),
      !sensorIssue&&(l.fault_flag||(!currentForecast?.components?.[part]?.evidence&&scores[part]>=.5))?1:-1)
    if(issue)result.sensor_fault={sensor:'Pressure and flow',value:issue,reason:issue}
    else if(sensorIssue)result.sensor_fault={
      sensor:[...(l.can_fault?['CAN']:[]),...invalid.map(k=>names[spec.fields.indexOf(k)])].join(', '),
      value:issues.join(', ')||'Check connection',reason:'Verify the connection and readings. Some values may be held from earlier readings.'}
    const condition=['ok','plan','act'][rank]||'nodata'
    const affected=rank>0&&!sensorIssue?focus({bundle,st:condition}):null
    return Object.assign(result,{readings,part_scores:scores,condition,
      health:currentForecast?.trained&&!result.sensor_fault?machineHealth(rank,comps,currentForecast):null,
      assessed_at:l.timestamp,inspect_now:rank===2,problem:affected?.key||null,
      note:''})
  }
  function summary(m){
    if(m.bundle.mismatch)return 'Readings paused. Contact HICORE support.'
    if(!m.bundle.online)return 'Not connected'
    if(m.sensor&&m.st==='ok')return m.sensor+' · Check the sensor'
    if(m.bundle.staleForecast)return 'Waiting for fresh readings'
    if(m.st==='ok'&&!m.bundle.currentForecast)return !m.bundle.live?.pump_on?'Pump stopped':window.Hydraulics.collecting(m.bundle.assessment)
    const label=m.st==='act'?'Act now':m.st==='plan'?'Plan service':m.st==='ok'?'All normal':'Waiting for readings'
    return [label,...parts(m).filter(x=>x.rank>0).map(x=>x.name)].join(' · ')
  }
  let chart=null, lastPlot=null
  const fmt=n=>Number(n.toFixed(3)).toString()
  const reading=(v,unit)=>fmt(v)+' '+unit
  const pct=n=>n>0&&n<.01?'<1%':n<1&&n>.99?'>99%':Math.round(n*100)+'%'
  const clock=t=>new Date(t).toLocaleTimeString('en-GB',{hour12:false,timeZone:'Asia/Kolkata'})
  function readingsFor(row){
    return Object.fromEntries(HC.rigChannels.map(([,,,,k])=>[k,Hydraulics.sensorValid(row,k,spec)?row[k]:null]))
  }
  function isRecent(b){
    return b.online&&HC.api.now()-b.live.ts_epoch_ms<=30000
  }
  function showHistory(m,p){
    const series=Hydraulics.lifeHistory(p)
    const count=series.some(row=>Object.values(row.v).some(Number.isFinite))
    showPlot({multi:true,channels:Hydraulics.lifeChannels,history:series,future:[],marker:m.bundle.currentForecast?'Latest':'Saved',
      title:'Estimated remaining life · History',count,note:count?
        (Hydraulics.lifeChange(series)||'Waiting for consecutive estimates')+' · Estimated operating hours remaining for each component.':
        'Waiting for a calibrated life estimate for this machine.'})
  }
  function allReadings(m,p){
    const b=m.bundle,last=b.live||b.history.at(-1)
    const history=b.mismatch?[]:Hydraulics.chartRows(b.history,last)
      .map(r=>({t:r.ts_epoch_ms,v:readingsFor(r)}))
    const latest=history.at(-1)
    const future=Hydraulics.projectedReadings(last?.pump_on?p:null,latest,spec.fields)
    const count=history.some(r=>Object.values(r.v).some(Number.isFinite))
    const note=[!count?'Waiting for valid readings.':!isRecent(b)&&'Last recorded readings.',
      count&&'Each line uses its own scale. Select a point for values and time.',
      future.length&&'Dashed lines show '+(isRecent(b)?'':'saved ')+'estimates in operating hours.'].filter(Boolean).join(' ')
    showPlot({multi:true,history,future,marker:isRecent(b)?'Latest':'Saved',title:'All seven readings',note,count})
  }
  function sensorPlot(m,p,k,unit){
    const b=m.bundle
    const history=b.mismatch?[]:Hydraulics.chartRows(b.history,b.live||b.history.at(-1)).map(r=>({t:r.ts_epoch_ms,v:Hydraulics.sensorValid(r,k,spec)?r[k]:null}))
    const latest=history.at(-1), value=latest?.v
    const future=(!p?.trained||value==null||!Array.isArray(p?.curve)?[]:p.curve)
      .filter(v=>config.profile.horizons.includes(v?.hours)&&Array.isArray(v[k])&&v[k].length===3&&
        v[k].every(Number.isFinite)&&v[k][0]<=v[k][1]&&v[k][1]<=v[k][2])
      .map(v=>({h:v.hours,v:v[k][1],range:v[k]})).sort((a,b)=>a.h-b.h)
    const desc=isRecent(b)?'Recorded':'Earlier readings'
    const count=history.filter(d=>d.v!=null).length
    const label=names[channel]
    const title=value==null?label+' · '+(count?'Latest reading unavailable':'No readings yet'):
      (isRecent(b)?label+' now: ':'Last '+label.toLowerCase()+': ')+reading(value,unit)
    const mode=future.length?'Dashes estimate future readings at similar load. Shading shows the range. Forecast axis in operating hours.':''
    const breaks=history.some((r,i)=>i>0&&(r.t-history[i-1].t>120000||r.v==null))
    const x=focus(m)
    const related=x&&channels[x.key].includes(channel)
    const own=parts(m).find(part=>channels[part.key].includes(channel))
    const service=future.length&&own?.time?.bounds
    const note=[own?.time&&own.name+(own.time.planned?' check within ':' estimated remaining ')+own.time.short,desc+' · '+count+(count===1?' reading':' readings'),mode,breaks&&'Gaps in history',
      latest&&'Recorded '+clock(latest.t)+' IST'].filter(Boolean).join(' · ')
    const limits=config.thresholds[k]
    const qualified=channel!==5||b.history.at(-1)?.pump_on!==false&&!(b.history.at(-1)?.oil_temp_c<40&&value<config.profile.bypass)
    showPlot({id:m.id+'-'+k,history,future,unit,title,note,limits:qualified&&limits,
      service,marker:isRecent(b)?'Latest':'Saved',kind:'Forecast'})
  }
  function showPlot(next){
    if(next.multi||chart?.multi)lastPlot=null
    chart=next
    const svg=$('hc'),tip=$('tip'),count=next.count??next.history.some(d=>d.v!=null)
    $('cht').textContent=next.title
    $('chs').textContent=next.note
    $('mrisk').textContent=''
    $('cb').hidden=!count
    if(!count){svg.replaceChildren();$('tip').hidden=true;lastPlot=null;return}
    svg.setAttribute('tabindex','0')
    tip.setAttribute('role','status')
    svg.setAttribute('aria-label',next.title+' · '+next.note+'. Use arrow keys to explore readings.')
    paint()
  }
  function paint(){
    const svg=$('hc'), box=$('cb'), tip=$('tip'), W=box.clientWidth
    if(!chart||!W||box.hidden||$('rig-controls').hidden)return
    if(chart.multi)return Hydraulics.combinedPlot(svg,tip,chart.channels||HC.rigChannels,chart.history,chart.future,chart.marker)
    const {history,future,limits,unit,marker,id,kind,service}=chart
    const narrow=W<540, H=narrow?230:290, top=10,bottom=H-31
    const values=history.filter(d=>d.v!=null).map(d=>d.v).concat(future.flatMap(d=>d.range))
    if(!values.length)return
    const min=Math.min(...values), max=Math.max(...values)
    const padding=Math.max(.005,(max-min)*.13,Math.abs(max)*.005)
    let lo=min-padding,hi=max+padding
    if(limits){
      const [w,c]=limits,delta=Math.abs(w-c)
      lo=Math.min(lo,min-delta*.52,Math.min(w,c)-delta*.8)
      hi=Math.max(hi,max+delta*.52,Math.max(w,c)+delta*.8)
    }
    const precision=hi-lo<1?3:hi-lo<5?2:hi-lo<20?1:0
    const axis=v=>Number(v.toFixed(precision)).toString()
    const left=Math.max(34,Math.max(axis(hi).length,axis(lo).length)*7.8+9),right=W-28
    const split=future.length?left+(right-left)*(narrow ? .53 : .65):right
    const y=v=>top+(hi-v)/(hi-lo)*(bottom-top)
    const first=history[0].t,last=history.at(-1).t
    const observed=history.map(d=>({...d,x:first===last?split:left+(split-left)*(d.t-first)/(last-first)}))
    const projected=future.map(d=>({...d,x:Hydraulics.hourX(d.h,future.at(-1).h,split,right)}))
    const points=observed.filter(d=>d.v!=null).concat(projected)
    const signature=JSON.stringify([id,W,marker,kind,limits,service,history,future])
    if(signature===lastPlot?.signature&&svg.querySelector('.node-history'))return
    const prior=lastPlot?.id===id&&lastPlot.width===W?lastPlot:null
    const moved=prior&&prior.last<last&&marker==='Latest'&&!matchMedia('(prefers-reduced-motion: reduce)').matches
    lastPlot={id,width:W,signature,last}
    tip.hidden=true
    svg.setAttribute('viewBox',`0 0 ${W} ${H}`)
    svg.style.height=H+'px'
    const tick=(a,b,label,anchor='middle',bold=false)=>`<text class="ax" x="${a}" y="${b}" text-anchor="${anchor}" font-weight="${bold?700:400}">${label}</text>`
    let html='',labels=''
    function band(a,b,st,label){
      const py=y(b),h=y(a)-py
      html+=`<rect x="${left}" y="${py}" width="${W-left-6}" height="${h}" fill="var(--${st}b)"/>`
      const near=observed.filter(d=>d.x<=left+93&&d.v!=null)
      const labelY=h>38&&near.some(d=>Math.abs(y(d.v)-(py+h-10))<12)?py+15:py+h-6
      if(h>=17)labels+=`<text class="bl" x="${left+6}" y="${labelY}" fill="var(--${st}t)" stroke="var(--${st}b)" stroke-width="3" paint-order="stroke">${label}</text>`
    }
    let ticks
    if(limits){
      const [w,c,direction]=limits
      const low=Math.min(w,c),high=Math.max(w,c)
      const highBad=direction>0
      band(lo,low,highBad?'ok':'act',highBad?'Healthy':'Act now')
      band(low,high,'plan','Plan service')
      band(high,hi,highBad?'act':'ok',highBad?'Act now':'Healthy')
      ticks=[hi,high,low,lo]
    }else{
      ticks=Array.from({length:5},(_,i)=>lo+(hi-lo)*i/4)
      for(const t of ticks)html+=`<line x1="${left}" x2="${right}" y1="${y(t)}" y2="${y(t)}" stroke="var(--line)"/>`
    }
    let previous=-Infinity
    for(const v of ticks.sort((a,b)=>b-a))if(y(v)-previous>14){
      html+=tick(left-6,y(v)+4,axis(v),'end')
      previous=y(v)
    }
    const time=t=>last-first>=86400000?new Date(t).toLocaleDateString('en-IN',{day:'numeric',month:'short'})+' '+clock(t).slice(0,5):clock(t)
    const n=Math.min(history.length-1,Math.floor((split-left)/(last-first>=86400000?145:98)))
    for(let j=0;j<n;j++){
      const pt=observed[Math.round((history.length-1)*j/n)]
      html+=tick(pt.x,bottom+21,time(pt.t),j===0?'start':'middle')
    }
    html+=`<line x1="${split}" x2="${split}" y1="${top}" y2="${bottom}" stroke="var(--ink)" opacity=".5" stroke-dasharray="3 4"/>`
    html+=tick(split,bottom+21,marker,'middle',true)
    const xy=d=>d.x+','+y(d.v)
    const line=(pts,extra='')=>`<polyline fill="none" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${pts.map(xy).join(' ')}" ${extra}/>`
    const head=observed.at(-1)
    if(projected.length&&head.v!=null){
      const edge=i=>projected.map(d=>d.x+','+y(d.range[i]))
      html+=`<polygon fill="var(--ink)" opacity=".13" points="${[xy(head),...edge(0),...edge(2).reverse()].join(' ')}"/>`
      html+=line([head,...projected],`class="${marker==='Latest'?'forecast-motion':''}" stroke-dasharray="5 5"`)
      if(Array.isArray(service)&&service.length===2&&service.every(Number.isFinite)&&
        service[0]>=0&&service[0]<service[1]&&service[1]<=projected.at(-1).h){
        const toX=h=>{
          const i=projected.findIndex(d=>d.h>=h)
          const start=projected[i-1]||{h:0,x:split}
          return start.x+(h-start.h)/(projected[i].h-start.h)*(projected[i].x-start.x)
        }
        const a=toX(service[0]),b=toX(service[1])
        html+=`<line x1="${a}" x2="${b}" y1="${top+9}" y2="${top+9}" stroke="var(--plan)" stroke-width="6" stroke-linecap="round"/>`
        html+=tick(Math.min(W-60,(a+b)/2),top+27,'Life range','middle',true)
      }
      let next=split+54
      for(const d of projected){
        const end=d===projected.at(-1)
        html+=`<circle cx="${d.x}" cy="${y(d.v)}" r="3" fill="var(--bg)" stroke="var(--ink)" stroke-width="1.5"/>`
        if(end||(d.x>=next&&right-d.x>53)){
          html+=tick(d.x,bottom+21,'+'+d.h+'h','middle')
          next=d.x+52
        }
      }
    }
    const segments=[]
    let segment=[]
    for(const d of observed){
      if(d.v==null||(segment.length&&d.t-segment.at(-1).t>120000)){
        if(segment.length)segments.push(segment)
        segment=[]
      }
      if(d.v!=null)segment.push(d)
    }
    if(segment.length)segments.push(segment)
    html+=' <g class="node-history">'
    for(const group of segments)html+=group.length===1?`<circle cx="${group[0].x}" cy="${y(group[0].v)}" r="3" fill="var(--ink)"/>`:line(group)
    html+='</g>'+labels
    if(head.v!=null)html+=`<circle class="node-now" cx="${split}" cy="${y(head.v)}" r="4.5" fill="var(--ink)"/>`
    html+=`<g class="node-cursor" visibility="hidden"><line y1="${top}" y2="${bottom}" stroke="var(--mut)"/><circle r="5" fill="var(--bg)" stroke="var(--ink)" stroke-width="2"/></g>`
    svg.innerHTML=html
    if(moved&&svg.animate&&head.v!=null){
      const delta=split-(observed.find(d=>d.t===prior.last)?.x??split)
      if(delta>0&&delta<=(split-left)*.4)svg.querySelector('.node-history').animate(
        [{transform:`translateX(${delta}px)`},{transform:'translateX(0)'}],{duration:280,easing:'ease-out'})
    }
    const cursor=svg.querySelector('.node-cursor')
    let selected=points.length-projected.length-1
    function inspect(index){
      selected=Math.max(0,Math.min(index,points.length-1))
      const d=points[selected]
      cursor.setAttribute('visibility','visible')
      cursor.setAttribute('transform',`translate(${d.x} 0)`)
      cursor.lastChild.setAttribute('cy',y(d.v))
      const at=d.h?kind+' +'+d.h+' h':stamp(d.t)
      tip.textContent=at+' · '+reading(d.v,unit)+(d.range?' ('+reading(d.range[0],unit)+'–'+reading(d.range[2],unit)+')':'')
      tip.hidden=false
      const half=tip.offsetWidth/2
      tip.style.left=Math.max(half,Math.min(W-half,d.x))+'px'
      tip.style.top=Math.max(0,y(d.v)-tip.offsetHeight-9)+'px'
    }
    const hide=()=>{cursor.setAttribute('visibility','hidden');tip.hidden=true}
    svg.onpointermove=svg.onpointerdown=e=>{
      const px=e.clientX-svg.getBoundingClientRect().left
      inspect(points.reduce((best,d,i)=>Math.abs(px-d.x)<Math.abs(px-points[best].x)?i:best,0))
    }
    svg.onpointerleave=svg.onblur=hide
    svg.onkeydown=e=>{
      if(e.key==='Escape')return hide()
      const i={ArrowLeft:selected-1,ArrowRight:selected+1,Home:0,End:points.length-1}[e.key]
      if(Number.isInteger(i)){e.preventDefault();inspect(i)}
    }
  }

  const channels={pump:[4,6,1],filter:[5],oil:[0,2,3]}
  let selectedAsset,activePrediction,redraw
  function cardSignal(m){
    const b=m.bundle, last=b?.live||b?.history.at(-1)
    if(!last||b.mismatch||last.can_fault||m.sensor||last.issues?.length)return null
    const keys=spec.fields
    const p=b.currentForecast||savedForecast(b)?.p
    const compatible=p?.profile_hash===config.profile_hash&&(!p.asset_id||p.asset_id===m.id)&&
      p.observed_ms<=last.ts_epoch_ms&&last.ts_epoch_ms-p.observed_ms<=15000&&(!p.stream||p.stream===last.source+'/'+last.fw_version)
    const parts=compatible?Object.keys(channels).filter(k=>states.indexOf(p.components?.[k]?.status)>0)
      .sort((a,c)=>states.indexOf(p.components[c].status)-states.indexOf(p.components[a].status)):[]
    const focusKey=focus(m)?.key||parts[0]
    const valid=i=>Hydraulics.sensorValid(last,keys[i],spec)
    const flagged=i=>{
      const rule=config.thresholds[keys[i]]
      return rule&&valid(i)&&(last[keys[i]]-rule[0])*rule[2]>=0
    }
    const candidates=focusKey?channels[focusKey]:[0,2,3,5,4,6,1]
    const flag=candidates.find(flagged)
    const index=flag??candidates.find(valid)
    if(index==null)return null
    const k=keys[index],unit=units[index],name=names[index]
    const issue=flag!=null&&['warning','critical'].includes(last.status)
      ? ({0:'Oil running hot',2:'High oil contamination',3:'Oil level low',4:'Pump vibration high',5:'High pressure drop across the filter'})[index]
      : parts.length?parts.map(key=>partName[key]).join(' / ')+' alert':''
    const amount=Number(last[k].toFixed(2))
    return {issue,name,amount,unit,value:reading(amount,unit)}
  }
  function render(m,chip,rates,componentCard){
    const box=$('rig-controls'),b=m.bundle
    box.hidden=!b
    $('rig-outlook').hidden=!b
    if(!b){
      selectedAsset=activePrediction=null
      if(chart){
        chart=lastPlot=null
        const svg=$('hc')
        svg.removeAttribute('tabindex')
        svg.onpointermove=svg.onpointerdown=svg.onpointerleave=svg.onblur=svg.onclick=svg.onkeydown=null
        $('tip').hidden=true
      }
      return
    }
    $('rig-asset').value=b.asset_id
    const archived=savedForecast(b),historical=!b.online||!!archived
    $('hydraulic-link').href='/hydraulics.html?asset='+b.asset_id.slice(-1)
    $('hydraulic-link').textContent=historical?'View saved readings':'Open forecast view'
    const last=b.live||b.history.at(-1)
    const p=m.sensor?null:b.currentForecast
    const display=archived?.p||p
    const plotPrediction=archived&&archived.row.ts_epoch_ms===last?.ts_epoch_ms?archived.p:p
    $('rig-summary').textContent=[source(m),last?'Last reading '+stamp(last.ts_epoch_ms):'Waiting for the first reading'].join(' · ')
    if(selectedAsset!==m.id){
      $('tip').hidden=true
      selectedAsset=m.id
      channel=-1
    }
    $('rig-sensor').value=channel===-1?'all':String(channel)
    HC.renderReadings($('rig-values'),HC.rigChannels,b.mismatch?{}:readingsFor(last),channel===-1)
    activePrediction=display
    if(channel===-2)showHistory(m,display)
    else if(channel===-1)allReadings(m,plotPrediction)
    else sensorPlot(m,plotPrediction,spec.fields[channel],units[channel])
    const cards=$('rig-cards')
    const hybrid=display?.trained&&/^hicore-7-xgb-lstm-/.test(display.model_version)
    if(!hybrid)$('pf-context').textContent=!b.online?'No current forecast. Check the connection.':m.sensor?'Verify the sensor connection before using predictions.':
      !last?.pump_on?'Waiting for the pump to run.':!p?.trained?Hydraulics.collecting(b.assessment)+'.':'Service outlook'
    if(hybrid){
      const rows=Hydraulics.lifeHistory(display,()=>{
        if(selectedAsset!==m.id||activePrediction!==display||$('rig-controls').hidden)return
        redraw?.()
      })
      $('pf-context').textContent=[archived?'At last assessment':'',Hydraulics.helpFor(display),Hydraulics.lifeChange(rows)].filter(Boolean).join(' · ')
    }
    const open=new Set([...cards.querySelectorAll('details[open]')].map(d=>d.dataset.part))
    const focused=cards.contains(document.activeElement)&&document.activeElement.closest('details')?.dataset.part
    const fragment=document.createDocumentFragment()
    const modelParts=overviewParts(m,archived)
    for(const {key,c,name,rank,time,reading} of modelParts){
      if(!display?.trained||(hybrid&&(rank<0||c?.evidence?.conflict||(!time&&!Number.isFinite(c?.rul_h)&&rank===0)))){
        const waiting=!b.online?'No current readings':m.sensor?m.sensorWhy||'Check the sensor first':!last?.pump_on?'Waiting for flow':
          last.oil_temp_c<40?'Waiting for oil ≥ 40 °C':last.flow_lpm<60?'Waiting for flow ≥ 60 L/min':
          last.pump_dp_bar<80?'Waiting for pump pressure of at least 80 bar':hybrid?'Awaiting consistent evidence':Hydraulics.collecting(b.assessment)
        const canCompare=b.online&&!m.sensor&&last?.sensor_ok===127&&!last.can_fault&&!last.issues?.length
        const why=canCompare?Hydraulics.why(key,last,config)+Hydraulics.guidance(display,last,key,false,b.history):
          m.sensor==='Pressure and flow'?Hydraulics.why(key,last,config)+Hydraulics.pending(waiting):Hydraulics.pending(waiting)
        const slot=document.createElement('template')
        slot.innerHTML=componentCard(key,canCompare&&reading>0?['ok','plan','act'][reading]:'nd',null,Hydraulics.pending(waiting),why)
        fragment.append(slot.content.firstElementChild)
        continue
      }
      if(hybrid){
        const idx={pump:4,filter:5,oil:2}[key]
        const why=Hydraulics.why(key,archived?.row||last,config,!!archived)+Hydraulics.guidance(display,archived?.row||last,key,!!archived,b.history)
        const button=document.createElement('button')
        button.type='button'
        button.className='pf-choose'
        button.dataset.channel=String(idx)
        button.textContent='View trend'
        button.setAttribute('aria-label','View '+names[idx].toLowerCase()+' trend')
        const slot=document.createElement('template')
        const forecast=Hydraulics.render(time,c,rank,!!archived,key)
        const score=healthBand(rank,{[key]:c},display)
        slot.innerHTML=componentCard(key,['ok','plan','act'][rank],score,forecast,why,!!archived)
        const card=slot.content.firstElementChild
        const footer=document.createElement('div')
        footer.className='pf-footer'
        card.querySelector('.ccb').append(footer)
        footer.append(button)
        if(rank>0&&!archived){
          const amount=document.createElement('small')
          const price=HC.COST[key],extra=price.b(rates)-price.e(rates)
          amount.textContent=extra>0?'A breakdown could cost ₹'+extra.toLocaleString('en-IN')+' more':
            'Est. breakdown cost ₹'+price.b(rates).toLocaleString('en-IN')
          footer.append(amount)
        }
        fragment.append(card)
        continue
      }
      const el=document.createElement('div')
      el.className='cbx'
      const title=document.createElement('h3'),text=document.createElement('p')
      title.textContent=name+' '
      title.insertAdjacentHTML('beforeend',chip(['ok','plan','act'][rank]||'nd'))
      text.textContent=!time?'Forecast not ready yet':
        time.noDeadline?(rank?Hydraulics.actionFor(key,rank===2)+'. ':'')+'Estimated part life '+time.short+'.':
        (rank?'Needs service ':'Next service expected ')+time.when+(time.rangeText?' ('+time.rangeText+')':'')+'.'
      el.append(title)
      el.append(text)
      if(rank>0){
        const cost=document.createElement('small')
        cost.textContent='If it breaks: ₹'+HC.COST[key].b(rates).toLocaleString('en-IN')
        el.append(cost)
      }
      const probs=p?.trained?Object.entries(c?.probabilities||{}).filter(([h,v])=>config.profile.horizons.includes(Number(h))&&validRisk(v)):[]
      if(probs.length){
        const details=document.createElement('details'),caption=document.createElement('summary'),values=document.createElement('small')
        details.dataset.part=m.id+'-'+key
        details.open=open.has(details.dataset.part)
        caption.textContent='Estimated service risk over time'
        values.textContent=probs.map(([h,v])=>'Within '+hours(Number(h))+': '+pct(v)).join(' · ')
        details.append(caption,values)
        el.append(details)
      }
      fragment.append(el)
    }
    Hydraulics.updateCards(cards,fragment)
    if(focused)cards.querySelector('details[data-part="'+focused+'"] summary')?.focus({preventScroll:true})
    const alert=archived||hybrid?'':summary(m)
    if($('rig-alert').textContent!==alert)$('rig-alert').textContent=alert
  }
  function init(refresh,openReadings){
    redraw=refresh
    const menu=$('rig-sensor')
    $('rig-cards').addEventListener('click',event=>{
      const button=event.target.closest('button[data-channel]')
      if(!button)return
      openReadings()
      menu.value=button.dataset.channel
      menu.dispatchEvent(new Event('change'))
      $('cht').scrollIntoView({block:'center'})
      menu.focus({preventScroll:true})
    })
    menu.add(new Option('All readings','all'))
    menu.add(new Option('Service forecast history','-2'))
    ready.then(()=>{
      for(const [,,,,field] of HC.rigChannels){
        const index=spec.fields.indexOf(field)
        menu.add(new Option(names[index],String(index)))
      }
    })
    for(const id of Object.keys(HICORE_CONFIG.liveMachines)){
      if(/^hicore-node-[1-5]$/.test(id))$('rig-asset').add(new Option(HC.machineName(id),id))
    }
    $('rig-asset').onchange=e=>{location.hash='m-'+e.target.value}
    menu.onchange=e=>{
      $('tip').hidden=true
      channel=e.target.value==='all'?-1:Number(e.target.value)
      refresh()
    }
    if(window.ResizeObserver)new ResizeObserver(paint).observe($('cb'))
    else window.addEventListener('resize',paint)
    async function connect(){
      try{
        const data=await fetch('/api/data?kind=socket').then(r=>r.json())
        if(!data.url){setTimeout(connect,30000);return}
        const ws=new WebSocket(data.url)
        ws.onmessage=()=>refresh(true)
        ws.onclose=()=>setTimeout(connect,15000)
      }catch{setTimeout(connect,30000)}
    }
    connect()
  }
  return {ready,get rules(){return config},map,overviewParts,render,init,summary,readingsFor,savedForecast,outlook,source,focus,parts,cardSignal}
})()
