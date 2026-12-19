window.Rig = (() => {
  let channel=0, spec
  const cache=new Map()
  const $=id=>document.getElementById(id)
  const names=['Oil temperature','Flow','Turbidity','Level','Vibration','Filter ΔP','Pump ΔP']
  const ready=fetch('/spec.json').then(r=>r.json()).then(d=>spec=d.spec)
  const states=['healthy','warning','critical']
  function map(b){
    const id=b.asset_id
    if(b.history.length)cache.set(id,b.history)
    const l=b.live,p=b.prediction
    const result={machine_id:id,condition:'nodata',bundle:{...b,history:cache.get(id)||[]}}
    if(!l)return result
    const comps=p?.components||{}
    const scores=Object.fromEntries(Object.entries(comps).map(([k,c])=>[k,c.probability]))
    const rank=Math.max(states.indexOf(l.status),states.indexOf(p?.status),Number(l.fault_flag))
    const part=Object.keys(comps).sort((a,b)=>scores[b]-scores[a])[0]
    const readings={oil_temperature_c:l.oil_temp_c,oil_flow_lpm:l.flow_lpm,oil_level_pct:l.oil_level_cm*100/(spec.height*spec[l.scaling_profile][3]),pump_vibration_rms_mm_s:l.vibration_rms_mms,filter_delta_p_bar:l.filter_dp_bar,pump_pressure_rise_bar:l.pump_dp_bar,turbidity_ldr:l.turbidity_pct,vibration:l.vibration_rms_mms,oil_level_cm:l.oil_level_cm}
    return Object.assign(result,{readings,part_scores:scores,condition:Date.now()-l.ts_epoch_ms>120000?'nodata':['ok','plan','act'][rank],health:p?Math.round(100*(1-Math.max(0,...Object.values(scores)))):null,last_reading_at:l.timestamp,problem:rank&&scores[part]>.5?part:null,note:l.source==='sim'?'Simulated rig':'Bench rig'})
  }
  function render(m){
    const box=$('rig-controls'),b=m.bundle
    box.hidden=!b
    if(!b)return
    $('rig-asset').value=b.asset_id
    const p=b.prediction,l=b.live,k=spec.fields[channel]
    const series=b.history.slice(-90).map(r=>r[k])
    if(l&&l.ts_epoch_ms!==b.history.at(-1)?.ts_epoch_ms)series.push(l[k])
    const future=p?.curve||[]
    $('cht').textContent=names[channel]+' · '+(l?l[k]+' '+spec.units[channel]:'Offline')
    $('chs').textContent=(l?.timestamp||'Last observations')+' · '+series.length+' readings'+(p?' · Dashed forecast and nominal 90% band · Synthetic model':' · Awaiting prediction')
    $('cb').hidden=!series.length
    $('mrisk').textContent=''
    const cards=$('rig-cards')
    cards.replaceChildren()
    for(const [key,c] of Object.entries(p?.components||{})){
      const el=document.createElement('div')
      el.className='cbx'
      el.textContent=key.toUpperCase()+' · '+c.status+' · '+Math.round(100*c.probability)+'% within 1 h · RUL '+(c.rul_h==null?'unavailable':c.rul_h+' h')+' · Failure estimate ₹'+c.cost.toLocaleString('en-IN')
      cards.append(el)
    }
    $('rig-alert').textContent='Alerts · '+[l?.status||'offline',...(l?.issues||[]),p?'Prediction '+p.status:''].filter(Boolean).join(' · ')
    if(!series.length)return
    const svg=$('hc'),values=series.concat(future.flatMap(v=>v[k])),lo=Math.min(...values),span=Math.max(.01,Math.max(...values)-lo)
    const y=v=>206-175*(v-lo)/span,x=i=>30+423*i/Math.max(1,series.length-1),xf=i=>453+263*future[i].minutes/60
    const hist=series.map((v,i)=>x(i)+','+y(v)).join(' ')
    const start='453,'+y(series.at(-1))
    const line=j=>future.map((v,i)=>xf(i)+','+y(v[k][j]))
    svg.setAttribute('viewBox','0 0 760 245')
    svg.innerHTML='<polyline fill="none" stroke="var(--ok)" stroke-width="3" points="'+hist+'"/><circle cx="453" cy="'+y(series.at(-1))+'" r="4" fill="var(--ink)"/><text class="ax" x="30" y="20">'+(lo+span).toFixed(2)+'</text><text class="ax" x="30" y="230">'+lo.toFixed(2)+'</text><text class="ax" x="420" y="230">Latest</text>'
    if(future.length)svg.innerHTML+='<polygon fill="var(--ok)" opacity=".17" points="'+[start,...line(0),...line(2).reverse()].join(' ')+'"/><polyline fill="none" stroke="var(--ink)" stroke-width="2" stroke-dasharray="6 5" points="'+[start,...line(1)].join(' ')+'"/>'+future.map((v,i)=>'<text class="ax" x="'+(xf(i)-12)+'" y="230">+'+Number(v.minutes)+'m</text>').join('')
  }
  function init(refresh){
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
