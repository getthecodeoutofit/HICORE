window.Rig = (() => {
  let channel=0, spec, config, raw=false
  const cache=new Map()
  const $=id=>document.getElementById(id)
  const names=['Oil temperature','Flow','Cleanliness proxy','Level','Vibration','Filter ΔP','Pump ΔP','Normalized filter ΔP','Pump efficiency index','Level']
  const ready=fetch('/spec.json').then(r=>r.json()).then(d=>{config=d;spec=d.spec})
  const states=['healthy','warning','critical']
  function map(b){
    const id=b.asset_id
    if(b.history.length)cache.set(id,b.history)
    const mismatch=b.live && (b.live.profile_hash!==config.profile_hash||b.live.thresholds_hash!==config.thresholds_hash)
    if(mismatch)return {machine_id:id,condition:'nodata',bundle:{...b,live:null,history:[],prediction:null,mismatch:true}}
    b.history=(cache.get(id)||[]).filter(r=>r.profile_hash===config.profile_hash)
    cache.set(id,b.history)
    if(b.prediction?.profile_hash!==config.profile_hash)b.prediction=null
    const l=b.live,p=b.prediction
    const result={machine_id:id,condition:'nodata',bundle:{...b,history:cache.get(id)||[]}}
    if(!l)return result
    const comps=p?.components||{}
    const scores=Object.fromEntries(Object.entries(comps).map(([k,c])=>[k,c.probability]))
    const rank=Math.max(states.indexOf(l.status),states.indexOf(p?.status),Number(l.fault_flag))
    const part=Object.keys(comps).sort((a,b)=>scores[b]-scores[a])[0]
    const readings={oil_temperature_c:l.oil_temp_c,oil_flow_lpm:l.flow_lpm,oil_level_pct:l.oil_level_pct,pump_vibration_rms_mm_s:l.vibration_rms_mms,filter_delta_p_bar:l.filter_dp_bar,pump_pressure_rise_bar:l.pump_dp_bar,turbidity_ldr:l.oil_cleanliness_iso4um,vibration:l.vibration_rms_mms,oil_level_cm:l.oil_level_cm}
    return Object.assign(result,{readings,part_scores:scores,condition:Date.now()-l.ts_epoch_ms>120000?'nodata':['ok','plan','act'][rank],health:p?.trained?Math.round(100*(1-Math.max(0,...Object.values(scores)))):null,last_reading_at:l.timestamp,problem:rank&&scores[part]>.5?part:null,note:l.source==='sim'?'Simulated rig':'Bench rig'})
  }
  function render(m){
    const box=$('rig-controls'),b=m.bundle
    box.hidden=!b
    if(!b)return
    $('rig-asset').value=b.asset_id
    const p=b.prediction,l=b.live
    const keys=raw?['bench_temp_c',...spec.raw.slice(1)]:[...spec.fields,'filter_dp_norm','pump_vol_eff_index','oil_level_cm']
    const units=raw?['°C','pulses/s','ADC','µs','RMS counts','ADC','ADC']:[...spec.units,'bar','ratio','cm']
    for(const opt of $('rig-sensor').options)opt.disabled=raw&&Number(opt.value)>6
    if(raw&&channel>6){channel=0;$('rig-sensor').value=0}
    const k=keys[channel]
    const series=b.history.slice(-90).map(r=>r[k]).filter(Number.isFinite)
    if(l&&l.ts_epoch_ms!==b.history.at(-1)?.ts_epoch_ms)series.push(l[k])
    const future=raw?[]:(p?.curve||[]).filter(v=>v[k]?.every(Number.isFinite))
    $('cht').textContent=(raw?'Raw bench · ':'Excavator equivalent · ')+names[channel]+' · '+(l?Number(l[k].toFixed(3))+' '+units[channel]:'Offline')
    $('chs').textContent=(l?.timestamp||'Last observations')+' · '+series.length+' readings'+(future.length?(p.trained?' · Forecast with 80% interval':' · Persistence baseline and observed spread · No trained model'):'')
    $('cb').hidden=!series.length
    $('mrisk').textContent=''
    const cards=$('rig-cards')
    cards.replaceChildren()
    for(const [key,c] of Object.entries(p?.components||Object.fromEntries(Object.entries(config.costs).map(([k,cost])=>[k,{cost,status:'pending'}])))){
      const el=document.createElement('div')
      el.className='cbx'
      const probs=c.probabilities||{}
      const risk=p?.trained?Object.entries(probs).map(([h,v])=>h+' h '+Math.round(v*100)+'%').join(' · '):'Awaiting trained model'
      const rul=c.rul_h==null?'':(' · RUL '+Math.round(c.rul_h)+' h ('+Math.round(c.rul.q10)+'–'+Math.round(c.rul.q90)+')')
      el.textContent=key.toUpperCase()+' · '+c.status+' · '+risk+rul+' · Failure estimate ₹'+c.cost.toLocaleString('en-IN')
      cards.append(el)
    }
    $('rig-alert').textContent='Alerts · '+[b.mismatch?'Profile mismatch — check firmware':l?.status||'offline',...(l?.issues||[]),p?(p.trained?'Prediction ':'Thresholds ')+p.status:''].filter(Boolean).join(' · ')
    if(!series.length)return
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
        if(!data.url)return
        const ws=new WebSocket(data.url)
        ws.onmessage=()=>refresh(true)
        ws.onclose=()=>setTimeout(connect,15000)
      }catch{setTimeout(connect,30000)}
    }
    connect()
  }
  return {ready,map,render,init}
})()
