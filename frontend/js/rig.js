window.Rig = (() => {
  let channel=0, spec, config, raw=false
  const cache=new Map()
  const $=id=>document.getElementById(id)
  const names=['Oil temperature','Flow','Cleanliness proxy','Level','Vibration','Filter ΔP','Pump ΔP','Normalized filter ΔP','Pump efficiency index','Level']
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
  function outlook(m){
    const p=m.bundle?.currentForecast
    if(!p?.trained||m.sensor)return ''
    const parts=Object.entries(p.components||{}).filter(([k,c])=>partName[k]&&c)
    const top=parts.filter(([,c])=>validRisk(risk(c))).sort((a,b)=>risk(b[1])-risk(a[1]))[0]
    const soon=parts.filter(([,c])=>Number.isFinite(c.rul_h)&&c.rul_h>=0).sort((a,b)=>a[1].rul_h-b[1].rul_h)[0]
    return [top&&partName[top[0]]+' risk '+Math.round(risk(top[1])*100)+'% in 8 h',
      soon&&(soon[0]===top?.[0]?'~':partName[soon[0]]+' ~')+Math.round(soon[1].rul_h)+' h left'].filter(Boolean).join(' · ')
  }
  function map(b){
    const id=b.asset_id,l=b.live,p=b.prediction
    const mismatch=l && (l.profile_hash!==config.profile_hash||l.thresholds_hash!==config.thresholds_hash)
    const stored=b.history?.length?b.history:cache.get(id)||[]
    const history=stored.filter(r=>r.profile_hash===config.profile_hash).slice(-90)
    if(l&&!mismatch&&(!history.length||history.at(-1).ts_epoch_ms<l.ts_epoch_ms))history.push(l)
    cache.set(id,history)
    const now=HC.api.now()
    const recent=ts=>Number.isFinite(ts)&&ts<=now+5000&&now-ts<=120000
    const online=!mismatch && recent(l?.ts_epoch_ms)
    const currentForecast=online && recent(p?.observed_ms) && p.profile_hash===config.profile_hash &&
      (!p.asset_id||p.asset_id===id) && (!p.trained||!/^persistence/i.test(p.model_version||'')) ? p : null
    const bundle={...b,history,mismatch,currentForecast,online}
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
    return Object.assign(result,{readings,part_scores:scores,condition:['ok','plan','act'][rank]||'nodata',
      health:currentForecast?.trained&&part&&!result.sensor_fault?Math.round(100*(1-scores[part])):null,
      assessed_at:l.timestamp,inspect_now:rank===2,problem:rank>0&&!sensorIssue&&scores[part]>=.5?part:null,
      note:l.source==='sim'?'PC simulator':'ESP32 gateway'})
  }
  function summary(m){
    const {online,mismatch,live,currentForecast:p}=m.bundle
    if(mismatch)return 'Check the device profile'
    if(!online)return 'No current readings'
    const components=Object.entries(p?.components||{}).filter(([k,c])=>c&&partName[k]&&(states.indexOf(c?.status)>0||p.trained&&validRisk(risk(c))&&risk(c)>=.5))
      .sort((a,b)=>states.indexOf(b[1].status)-states.indexOf(a[1].status)).map(([k])=>partName[k])
    const label=m.st==='act'?'Critical':m.st==='plan'?'Warning':'Within thresholds'
    if(m.sensor && live.status==='healthy')return m.sensor+' · Check signal'
    return [label,components.join(', ')].filter(Boolean).join(' · ')
  }
  function render(m,chip){
    const box=$('rig-controls'),b=m.bundle
    box.hidden=!b
    if(!b)return
    $('rig-asset').value=b.asset_id
    const l=b.live, last=l||b.history.at(-1)
    // Retain historical curves for review, never as a live forecast.
    const p=m.sensor ? null : b.currentForecast || (!b.online && !b.mismatch && b.prediction?.profile_hash===config.profile_hash && last && Math.abs(b.prediction.observed_ms-last.ts_epoch_ms)<=120000 ? b.prediction : null)
    $('rig-summary').textContent=[m.id.endsWith('-1')?'ESP32 gateway':'PC simulator',
      b.online?'Live':'Offline',last?'Last reading '+stamp(last.ts_epoch_ms):'Waiting for the first reading',
      p?(b.online?'':'Archived · ')+(p.trained?'Trained forecast':'Persistence baseline · No trained model'):'No current forecast'].join(' · ')
    const keys=raw?['bench_temp_c',...spec.raw.slice(1)]:[...spec.fields,'filter_dp_norm','pump_vol_eff_index','oil_level_cm']
    const units=raw?['°C','pulses/s','ADC','µs','RMS counts','ADC','ADC']:[...spec.units,'bar','ratio','cm']
    for(const opt of $('rig-sensor').options)opt.disabled=raw&&Number(opt.value)>6
    if(raw&&channel>6){channel=0;$('rig-sensor').value=0}
    const k=keys[channel]
    const series=b.history.slice(-90).map(r=>r[k]).filter(Number.isFinite)

    const future=raw?[]:(p?.curve||[]).filter(v=>Array.isArray(v?.[k])&&v[k].length===3&&v[k].every(Number.isFinite))
    $('cht').textContent=(raw?'Raw bench · ':'Excavator equivalent · ')+names[channel]+' · '+(b.online&&Number.isFinite(l[k])?Number(l[k].toFixed(3))+' '+units[channel]:!b.mismatch&&series.length?'Last stored '+Number(series.at(-1).toFixed(3))+' '+units[channel]:'No reading')
    $('chs').textContent=(b.online?'Current readings':'Archived observations')+' · '+series.length+(series.length===1?' reading':' readings')+(future.length?(p.trained?' · Forecast with 80% interval':' · Persistence baseline and observed spread · No trained model'):'')
    $('cb').hidden=!series.length
    $('mrisk').textContent=''
    const cards=$('rig-cards')
    cards.replaceChildren()
    for(const [key,c] of Object.entries(p?.components||Object.fromEntries(Object.entries(config.costs).map(([k,cost])=>[k,{cost,status:'pending'}])))){
      const el=document.createElement('div')
      el.className='cbx'
      const probs=c.probabilities||{}
      const risk=p?.trained?(Object.entries(probs).filter(([,v])=>validRisk(v)).map(([h,v])=>h+' h '+Math.round(v*100)+'%').join(' · ')||'Risk unavailable'):'Awaiting trained model'
      const band=[c.rul?.q10,c.rul?.q90]
      const rul=p?.trained&&Number.isFinite(c.rul_h)&&c.rul_h>=0?' · Estimated life '+Math.round(c.rul_h)+' h'+(band.every(Number.isFinite)?' ('+band.map(Math.round).join('–')+')':''):''
      const title=document.createElement('h3'),text=document.createElement('p')
      title.textContent=key.toUpperCase()+' '
      const status=b.online?({critical:'act',warning:'plan',healthy:'ok'}[c.status]||'nd'):'nd'
      title.insertAdjacentHTML('beforeend',chip(status))
      text.textContent=(p&&!b.online?'Last stored · '+c.status+' · ':'')+risk+rul
      el.append(title,text)
      if(Number.isFinite(c.cost)){
        const cost=document.createElement('small')
        cost.textContent='Failure estimate ₹'+c.cost.toLocaleString('en-IN')
        el.append(cost)
      }
      cards.append(el)
    }
    const alert=[summary(m),...(b.online?l.issues||[]:[])].join(' · ')
    if($('rig-alert').textContent!==alert)$('rig-alert').textContent=alert
    $('hc').setAttribute('aria-label',$('cht').textContent+' · '+$('chs').textContent)
    if(!series.length){ $('hc').replaceChildren(); return }
    const svg=$('hc'),values=series.concat(future.flatMap(v=>v[k])),lo=Math.min(...values),span=Math.max(.01,Math.max(...values)-lo)
    const y=v=>206-175*(v-lo)/span,x=i=>30+423*i/Math.max(1,series.length-1),xf=i=>453+263*(i+1)/future.length
    const hist=series.map((v,i)=>x(i)+','+y(v)).join(' ')
    const start='453,'+y(series.at(-1))
    const line=j=>future.map((v,i)=>xf(i)+','+y(v[k][j]))
    svg.setAttribute('viewBox','0 0 760 245')
    svg.innerHTML='<polyline fill="none" stroke="var(--ok)" stroke-width="3" points="'+hist+'"/><circle cx="453" cy="'+y(series.at(-1))+'" r="4" fill="var(--ink)"/><text class="ax" x="30" y="20">'+(lo+span).toFixed(2)+'</text><text class="ax" x="30" y="230">'+lo.toFixed(2)+'</text><text class="ax" x="420" y="230">Latest</text>'
    if(future.length)svg.innerHTML+='<polygon fill="var(--ok)" opacity=".17" points="'+[start,...line(0),...line(2).reverse()].join(' ')+'"/><polyline fill="none" stroke="var(--ink)" stroke-width="2" stroke-dasharray="6 5" points="'+[start,...line(1)].join(' ')+'"/>'+future.map((v,i)=>'<text class="ax" x="'+(xf(i)-12)+'" y="230">+'+Number(v.hours)+'h</text>').join('')
  }
  function init(refresh){
    $('rig-raw').onchange=e=>{raw=e.target.checked;refresh()}
    $('rig-asset').onchange=e=>location.hash='m-'+e.target.value
    $('rig-sensor').onchange=e=>{channel=Number(e.target.value);refresh()}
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
  return {ready,map,render,init,summary,bench,outlook}
})()
