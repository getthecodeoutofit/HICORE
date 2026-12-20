window.Rig = (() => {
  let channel=0, spec, config, raw=false
  const cache=new Map()
  const $=id=>document.getElementById(id)
  const names=['Oil temperature','Flow','Oil cleanliness','Level','Vibration','Filter pressure drop','Pump pressure','Filter blockage','Pump efficiency','Level']
  const benchNames=['Bench temperature','Flow pulses','Light sensor','Echo time','Vibration','Filter pressure','Pump pressure']
  const ready=fetch('/spec.json').then(r=>r.json()).then(d=>{config=d;spec=d.spec})
  const states=['healthy','warning','critical']
  const stamp=ms=>new Date(ms).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'medium'})
  function bench(l){
    const read=(i,k,scale=1)=>l && !l.can_fault && (l.sensor_ok & (1<<i)) && Number.isFinite(l[k]) ? l[k]*scale : null
    const temp=read(0,'bench_temp_c'),echo=read(3,'echo_us')
    const level=temp==null || echo==null ? null : Math.max(0,Math.min(100,(spec.height+spec.full_gap-echo*(331.3+.606*temp)/20000)*100/spec.height))
    return [temp,read(1,'flow_pulses_per_s',1/spec.hz),level,read(4,'vibration_raw_rms',spec.mm_s),read(2,'turbidity_pct'),read(5,'filter_dp_bar'),read(6,'pump_dp_bar')]
  }
  const validRisk=v=>Number.isFinite(v)&&v>=0&&v<=1
  const risk=c=>c.probabilities?.[8]??c.probability
  const partName={pump:'Pump',filter:'Filter',oil:'Oil'}
  const source=m=>[(m.bundle?.live?.source==='sim'||m.bundle?.live?.fw_version==='hardcoded-test-1'||m.id!=='hicore-node-1')&&'Test machine',m.bundle?.online?'Live':'Not connected'].filter(Boolean).join(' · ')
  const hours=n=>n+' '+(n===1?'hour':'hours')
  function serviceTime(p,c){
    if(!p?.trained)return null
    const mid=c?.rul_h??c?.rul?.q50,lo=c?.rul?.q10,hi=c?.rul?.q90
    if(!Number.isFinite(mid)||mid<0)return null
    const range=Number.isFinite(lo)&&Number.isFinite(hi)&&lo>=0&&lo<=mid&&mid<=hi&&Math.round(lo)<Math.round(hi)?[Math.round(lo),Math.round(hi)]:null
    const n=Math.round(mid)
    return {mid,range,short:n?n+' h':mid?'<1 h':'Now',when:n?'in about '+hours(n):mid?'in under an hour':'now'}
  }
  function parts(m){
    const p=m.sensor?null:m.bundle?.currentForecast
    const order=Object.keys(m.bundle?.prediction?.components||{}).filter(key=>Object.hasOwn(partName,key))
    return [...new Set([...order,...Object.keys(config.costs)])].map(key=>{
      const c=p?.components?.[key]
      const rank=Math.max(states.indexOf(c?.status),p?.trained&&c&&validRisk(risk(c))&&risk(c)>=.5?1:-1)
      return {key,c,name:partName[key],rank,time:serviceTime(p,c)}
    })
  }
  function focus(m){
    if(!m.bundle?.online||m.sensor||m.st==='nd')return
    const warning=m.st==='act'||m.st==='plan'
    return parts(m).filter(x=>warning?x.rank>0:x.rank===0&&x.time)
      .sort((a,b)=>b.rank-a.rank||(a.time?.mid??Infinity)-(b.time?.mid??Infinity))[0]
  }
  function outlook(m){
    const x=focus(m)
    if(!x?.time)return ''
    const {when,range}=x.time
    return x.rank?x.name+' needs service '+when+(range?' (between '+range.join(' and ')+')':'')+'.':
      'Next service expected '+when+'.'
  }
  // Internal sort bands. A short-term risk estimate alone cannot represent condition.
  function healthBand(rank,comps){
    if(rank===2)return 0
    const likely=h=>Object.values(comps).some(c=>validRisk(c?.probabilities?.[h])&&c.probabilities[h]>=.5)
    if(likely(8))return 25
    if(rank===1||likely(50))return 50
    return likely(250)?75:100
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
    cache.set(id,{history,live:l,prediction:p})
    const now=HC.api.now()
    const recent=ts=>Number.isFinite(ts)&&ts<=now+5000&&now-ts<=120000
    const online=!mismatch && recent(l?.ts_epoch_ms)
    const currentForecast=online && recent(p?.observed_ms) && p.profile_hash===config.profile_hash &&
      (!p.asset_id||p.asset_id===id) && (!p.trained||!/^persistence/i.test(p.model_version||'')) ? p : null
    const bundle={...b,live:l,prediction:p,history,mismatch,currentForecast,online}
    const result={machine_id:id,condition:'nodata',bundle,last_reading_at:l?.timestamp||history.at(-1)?.timestamp}
    if(!online)return result
    const comps=currentForecast?.components||{}
    const scores=Object.fromEntries(Object.entries(comps).filter(([k,c])=>currentForecast?.trained&&partName[k]&&c&&validRisk(risk(c))).map(([k,c])=>[k,risk(c)]))
    const part=Object.keys(scores).sort((a,b)=>scores[b]-scores[a])[0]
    const readings={oil_temperature_c:l.oil_temp_c,oil_flow_lpm:l.flow_lpm,oil_level_pct:l.oil_level_pct,pump_vibration_rms_mm_s:l.vibration_rms_mms,filter_delta_p_bar:l.filter_dp_bar,pump_pressure_rise_bar:l.pump_dp_bar,turbidity_ldr:l.oil_cleanliness_iso4um,vibration:l.vibration_rms_mms,oil_level_cm:l.oil_level_cm}
    const issues=(l.issues||[]).filter(x=>/^(flat|invalid|spike):/.test(x))
    const invalid=spec.fields.filter((k,i)=>Number.isInteger(l.sensor_ok)&&!(l.sensor_ok & (1<<i)) || issues.some(x=>x.endsWith(':'+k)))
    const sensorIssue=invalid.length||l.can_fault
    const rank=Math.max(states.indexOf(l.status),sensorIssue?-1:states.indexOf(currentForecast?.status),
      ...Object.values(comps).map(c=>sensorIssue?-1:states.indexOf(c?.status)),
      !sensorIssue&&(l.fault_flag||scores[part]>=.5)?1:-1)
    if(sensorIssue)result.sensor_fault={
      sensor:[...(l.can_fault?['CAN']:[]),...invalid.map(k=>names[spec.fields.indexOf(k)])].join(', '),
      value:issues.join(', ')||'Check connection',reason:'Verify the connection and readings. Some values may be held from earlier samples.'}
    const condition=['ok','plan','act'][rank]||'nodata'
    const affected=rank>0&&!sensorIssue?focus({bundle,st:condition}):null
    return Object.assign(result,{readings,part_scores:scores,condition,
      health:currentForecast?.trained&&part&&!result.sensor_fault?healthBand(rank,comps):null,
      assessed_at:l.timestamp,inspect_now:rank===2,problem:affected?.key||null,
      note:l.source==='sim'?'Test machine':'Live'})
  }
  function summary(m){
    if(m.bundle.mismatch)return 'Readings paused. Contact HICORE support.'
    if(!m.bundle.online)return 'Not connected'
    if(m.sensor&&m.st==='ok')return m.sensor+' · Check the sensor'
    const label=m.st==='act'?'Act now':m.st==='plan'?'Plan service':m.st==='ok'?'All normal':'Waiting for readings'
    return [label,...parts(m).filter(x=>x.rank>0).map(x=>x.name)].join(' · ')
  }
  let chart=null, lastPlot=null, replay=null
  const fmt=n=>Number(n.toFixed(3)).toString()
  const reading=(v,unit)=>unit==='ratio'?fmt(v*100)+'%':fmt(v)+' '+unit
  const pct=n=>n>0&&n<.01?'<1%':n<1&&n>.99?'>99%':Math.round(n*100)+'%'
  const clock=t=>new Date(t).toLocaleTimeString('en-GB',{hour12:false})
  function validReading(r,k,index=channel){
    const inputs=[[0],[1],[2],[3],[4],[5],[6],[0,1,5],[1,6],[3]][index]
    return Number.isFinite(r[k])&&!r.can_fault&&inputs.every(i=>
      (!Number.isInteger(r.sensor_ok)||(r.sensor_ok&(1<<i)))&&
      !(r.issues||[]).some(s=>/^(flat|invalid|spike):/.test(s)&&[spec.fields[i],spec.raw[i]].includes(s.split(':')[1])))
  }
  function sensorPlot(m,p,k,unit){
    const b=m.bundle
    const history=b.mismatch?[]:b.history.map(r=>({t:r.ts_epoch_ms,v:validReading(r,k)?r[k]:null}))
    const latest=history.at(-1), value=latest?.v
    const future=(raw||!b.online||!p?.trained||value==null||!Array.isArray(p?.curve)?[]:p.curve)
      .filter(v=>config.profile.horizons.includes(v?.hours)&&Array.isArray(v[k])&&v[k].length===3&&
        v[k].every(Number.isFinite)&&v[k][0]<=v[k][1]&&v[k][1]<=v[k][2])
      .map(v=>({h:v.hours,v:v[k][1],range:v[k]})).sort((a,b)=>a.h-b.h)
    const desc=b.online?source(m):'Earlier readings'
    const count=history.filter(d=>d.v!=null).length
    const label=(raw?benchNames:names)[channel]
    const title=value==null?label+' · '+(count?'Latest reading unavailable':'No readings yet'):
      (b.online?label+' now: ':'Last '+label.toLowerCase()+': ')+reading(value,unit)
    const mode=future.length?'Dashed line shows the forecast. Shading shows the estimated range.':raw?'Raw readings only':''
    const breaks=history.some((r,i)=>i>0&&(r.t-history[i-1].t>120000||r.v==null))
    const x=!raw&&focus(m)
    const related=x&&channels[x.key].includes(channel)
    const service=related&&future.length&&(p.service_hours||b.service_hours||x.time?.range)
    const note=[related&&x.time&&x.name+' service '+x.time.when,desc+' · '+count+(count===1?' reading':' readings'),mode,breaks&&'Gaps in history',
      b.online&&latest&&'Updated '+clock(latest.t)].filter(Boolean).join(' · ')
    const limits=!raw&&config.thresholds[k]
    const qualified=channel===8?b.history.at(-1)?.pump_dp_bar>=80:
      channel!==5||b.history.at(-1)?.pump_on!==false&&!(b.history.at(-1)?.oil_temp_c<40&&value<config.profile.bypass)
    showPlot({id:m.id+'-'+k,history,future,unit,title,note,limits:qualified&&limits,
      service,marker:b.online?'Latest':'Last',kind:'Forecast'})
  }
  function stopReplay(){
    if(!replay)return
    clearInterval(replay.timer)
    replay=null
    $('rig-sensor').value=String(channel)
  }
  function replayFrame(){
    if(!replay)return
    if(!$('rig-controls').closest('.view.on')||!HC.auth.user())return stopReplay()
    const end=30+replay.step, rows=HC.pumpReplay.slice(end-30,end+1)
    const [hour,v,p8,p50,...ranges]=rows.at(-1)
    const history=rows.map(([t,v])=>({t,v}))
    const future=ranges.map((range,i)=>({h:config.profile.horizons[i],v:range[1],range}))
    const state=replay.step===60?'Finished':replay.paused?'Paused':'Playing'
    showPlot({id:'demo',history,future,unit:'ratio',limits:config.thresholds.pump_vol_eff_index,
      title:'Simulation · Pump efficiency: '+reading(v,'ratio'),
      note:`Recorded pump demo · Hour ${hour} · Failure risk in 8 h ${pct(p8)} · In 50 h ${pct(p50)} · Dashed forecast · ${state} · Tap chart or press Space to ${state==='Finished'?'restart':replay.paused?'resume':'pause'}`,
      marker:'Demo',kind:'Simulated forecast'})
  }
  function startReplay(){
    stopReplay()
    $('rig-sensor').value='replay'
    replay={asset:$('rig-asset').value,step:0,paused:false}
    replay.timer=setInterval(()=>{
      if(replay&&!replay.paused&&replay.step<60){
        replay.step++
        replayFrame()
        if(replay?.step===60)clearInterval(replay.timer)
      }
    },1000)
    replayFrame()
  }
  function toggleReplay(){
    if(!replay)return
    if(replay.step===60)return startReplay()
    replay.paused=!replay.paused
    replayFrame()
  }
  function showPlot(next){
    chart=next
    const svg=$('hc'),tip=$('tip'),count=next.history.some(d=>d.v!=null)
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
    const {history,future,limits,unit,marker,id,kind,service}=chart
    const demo=id==='demo', narrow=W<540, H=narrow?230:290, top=10,bottom=H-31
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
    const axis=v=>unit==='ratio'?Number((v*100).toFixed(1))+'%':Number(v.toFixed(precision)).toString()
    const left=Math.max(34,Math.max(axis(hi).length,axis(lo).length)*7.8+9),right=W-28
    const split=future.length?left+(right-left)*(narrow ? .53 : .65):right
    const y=v=>top+(hi-v)/(hi-lo)*(bottom-top)
    const first=history[0].t,last=history.at(-1).t
    const spacing=(split-left)/Math.max(1,history.length-1)
    const observed=history.map((d,i)=>({...d,x:split-(history.length-1-i)*spacing}))
    const projected=future.map((d,i)=>({...d,x:split+(i+1)*(right-split)/future.length}))
    const points=observed.filter(d=>d.v!=null).concat(projected)
    const signature=JSON.stringify([id,W,marker,kind,limits,service,history,future])
    if(signature===lastPlot?.signature&&svg.querySelector('.node-history'))return
    const prior=lastPlot?.id===id&&lastPlot.width===W?lastPlot:null
    const moved=prior&&prior.last<last&&(demo||marker==='Latest')&&!matchMedia('(prefers-reduced-motion: reduce)').matches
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
    const time=t=>demo?t+' h':last-first>=86400000?new Date(t).toLocaleDateString('en-IN',{day:'numeric',month:'short'})+' '+clock(t).slice(0,5):clock(t)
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
      html+=line([head,...projected],'stroke-dasharray="6 5"')
      if(Array.isArray(service)&&service.length===2&&service.every(Number.isFinite)&&
        service[0]>=0&&service[0]<service[1]&&service[1]<=projected.at(-1).h){
        const toX=h=>{
          const i=projected.findIndex(d=>d.h>=h)
          const start=projected[i-1]||{h:0,x:split}
          return start.x+(h-start.h)/(projected[i].h-start.h)*(projected[i].x-start.x)
        }
        const a=toX(service[0]),b=toX(service[1])
        html+=`<line x1="${a}" x2="${b}" y1="${top+9}" y2="${top+9}" stroke="var(--plan)" stroke-width="6" stroke-linecap="round"/>`
        html+=tick(Math.min(W-60,(a+b)/2),top+27,'Service window','middle',true)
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
      if(d.v==null||(!demo&&segment.length&&d.t-segment.at(-1).t>120000)){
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
      const at=d.h?kind+' +'+d.h+' h':demo?'Demo hour '+d.t:stamp(d.t)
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
    svg.onclick=demo?toggleReplay:null
    svg.onkeydown=e=>{
      if(e.key==='Escape')return hide()
      if(demo&&[' ','Enter'].includes(e.key)){e.preventDefault();toggleReplay();return}
      const i={ArrowLeft:selected-1,ArrowRight:selected+1,Home:0,End:points.length-1}[e.key]
      if(Number.isInteger(i)){e.preventDefault();inspect(i)}
    }
  }

  const channels={pump:[8,4,6],filter:[5,7],oil:[0,2,3,9]}
  let selectedAsset,manual=false
  function defaultChannel(m,keys){
    const x=focus(m),l=m.bundle.live
    if(!x)return 0
    const available=channels[x.key].filter(i=>i!==9&&Number.isFinite(l[keys[i]]))
    if(x.key==='filter'&&available.includes(7)&&m.bundle.currentForecast.trained&&m.bundle.currentForecast.curve?.some(point=>Array.isArray(point?.filter_dp_norm)))return 7
    const flagged=available.find(i=>{
      const k=keys[i],limit=config.thresholds[k]
      return limit&&(i!==8||l.pump_dp_bar>=80)&&(l[k]-limit[0])*limit[2]>=0
    })
    return flagged??available[0]??channels[x.key][0]
  }
  function cardSignal(m){
    const b=m.bundle, last=b?.live||b?.history.at(-1)
    if(!last||b.mismatch||last.can_fault||m.sensor||last.issues?.length)return null
    const keys=[...spec.fields,'filter_dp_norm','pump_vol_eff_index']
    const p=b.online?b.currentForecast:b.prediction
    const compatible=p?.profile_hash===config.profile_hash&&(!p.asset_id||p.asset_id===m.id)&&
      p.observed_ms<=last.ts_epoch_ms&&last.ts_epoch_ms-p.observed_ms<=120000
    const parts=compatible?Object.keys(channels).filter(k=>states.indexOf(p.components?.[k]?.status)>0)
      .sort((a,c)=>states.indexOf(p.components[c].status)-states.indexOf(p.components[a].status)):[]
    const focusKey=focus(m)?.key||parts[0]
    const valid=i=>validReading(last,keys[i],i)&&(i!==8||last.pump_dp_bar>=80)
    const flagged=i=>{
      const rule=config.thresholds[keys[i]]
      return rule&&valid(i)&&(last[keys[i]]-rule[0])*rule[2]>=0
    }
    const candidates=focusKey?channels[focusKey].filter(i=>i!==9):[0,2,3,5,8,4]
    const flag=candidates.find(flagged)
    const index=flag??candidates.find(valid)
    if(index==null)return null
    const k=keys[index],unit=index===8?'ratio':index===2?'ISO (estimated)':spec.units[index]
    const name=index===2?'Oil particle code':names[index]
    const points=[]
    let next=last.ts_epoch_ms
    for(let i=b.history.length-1;i>=0&&points.length<30;i--){
      const r=b.history[i]
      if(next-r.ts_epoch_ms>120000||!validReading(r,k,index))break
      points.unshift(r[k]);next=r.ts_epoch_ms
    }
    const issue=flag!=null&&['warning','critical'].includes(last.status)
      ? ({0:'Oil running hot',2:'More particles in the oil',3:'Oil level low',4:'Pump vibration high',5:'Filter pressure drop high',8:'Pump efficiency low'})[index]
      : parts.length?parts.map(key=>partName[key]).join(' / ')+' alert':''
    const value=index===8?fmt(Number((last[k]*100).toFixed(2)))+'%':reading(Number(last[k].toFixed(2)),unit)
    return {issue,name,value,points}
  }
  function render(m,chip,rates){
    const box=$('rig-controls'),b=m.bundle
    box.hidden=!b
    $('rig-tools').hidden=!b
    if(replay&&(!b||replay.asset!==m.id))stopReplay()
    if(!b){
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
    const last=b.live||b.history.at(-1)
    const p=m.sensor?null:b.currentForecast
    $('rig-summary').textContent=[source(m),last?'Last reading '+stamp(last.ts_epoch_ms):'Waiting for the first reading'].join(' · ')
    if(selectedAsset!==m.id){
      selectedAsset=m.id
      manual=raw=$('rig-raw').checked=false
    }
    const keys=raw?['bench_temp_c',...spec.raw.slice(1)]:[...spec.fields,'filter_dp_norm','pump_vol_eff_index','oil_level_cm']
    if(!manual&&!replay)$('rig-sensor').value=channel=defaultChannel(m,keys)
    const units=raw?['°C','pulses/s','ADC','µs','RMS counts','ADC','ADC']:[...spec.units,'bar','ratio','cm']
    if(!raw)units[2]='ISO (estimated)'
    for(const opt of $('rig-sensor').options){
      opt.disabled=raw&&(opt.value==='replay'||Number(opt.value)>6)
      if(Number(opt.value)<7)opt.textContent=(raw?benchNames:names)[opt.value]
    }
    if(raw&&channel>6){channel=0;$('rig-sensor').value=0}
    const k=keys[channel]
    if(replay)replayFrame()
    else sensorPlot(m,p,k,units[channel])
    const cards=$('rig-cards')
    const open=new Set([...cards.querySelectorAll('details[open]')].map(d=>d.dataset.part))
    const focused=cards.contains(document.activeElement)&&document.activeElement.closest('details')?.dataset.part
    const fragment=document.createDocumentFragment()
    for(const {key,c,name,rank,time} of parts(m)){
      const el=document.createElement('div')
      el.className='cbx'
      const title=document.createElement('h3'),text=document.createElement('p')
      title.textContent=name.toUpperCase()+' '
      title.insertAdjacentHTML('beforeend',chip(['ok','plan','act'][rank]||'nd'))
      text.textContent=!b.online?'No current readings':m.sensor?'Check the sensor first':!time?'Forecast not ready yet':
        (rank?'Needs service ':'Next service expected ')+time.when+(time.range?' ('+time.range.join('–')+')':'')+'.'
      el.append(title,text)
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
        caption.textContent='Failure risk by operating hour'
        values.textContent=probs.map(([h,v])=>'Within '+hours(Number(h))+': '+pct(v)).join(' · ')
        details.append(caption,values)
        el.append(details)
      }
      fragment.append(el)
    }
    cards.replaceChildren(fragment)
    if(focused)cards.querySelector('details[data-part="'+focused+'"] summary')?.focus({preventScroll:true})
    const alert=summary(m)
    if($('rig-alert').textContent!==alert)$('rig-alert').textContent=alert
  }
  function init(refresh){
    const menu=$('rig-sensor')
    menu.add(new Option('Pump replay · 60 s','replay'))
    $('rig-raw').onchange=e=>{stopReplay();raw=e.target.checked;manual=true;refresh()}
    $('rig-asset').onchange=e=>{stopReplay();location.hash='m-'+e.target.value}
    menu.onchange=e=>{
      if(e.target.value==='replay')return startReplay()
      manual=true
      channel=Number(e.target.value)
      stopReplay()
      refresh()
    }
    window.addEventListener('hashchange',()=>{if(replay&&location.hash!=='#m-'+replay.asset)stopReplay()})
    document.addEventListener('visibilitychange',()=>{
      if(replay&&document.hidden)replay.paused=true
      if(!document.hidden&&replay)replayFrame()
    })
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
  return {ready,map,render,init,summary,bench,outlook,source,focus,parts,cardSignal}
})()
