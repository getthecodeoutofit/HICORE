// The demo roster is separate from the cloud connection, sample replay and AWS node counters.
(() => {
  const $ = id => document.getElementById(id);
  const stamp = new Intl.DateTimeFormat('en-GB', {timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const sim = HC.excavators = { rows: [], state:'loading', requested:'', service:'' };
  let loading = false, version = 0, current = null;
  sim.events = Hydraulics.eventNames;
  const bands = Hydraulics.stateNames;
  sim.eventLabel = e => e && Object.hasOwn(bands,e.state) ? Hydraulics.eventState(e.state,true)+(e.state==='indicated'?'':' · '+e.hours+' h') : '—';
  const eventBox=$('event-outlook');
  Hydraulics.bindFlow(eventBox);
  function hydraulics(m,components) {
    const node=!!m.bundle||/^hicore-node-[1-5]$/.test(m.id);
    const archived=Rig.savedForecast(m.bundle);
    const row=archived?.row||m.bundle?.live;
    const forecast=m.demo?m.outlook:archived?.p||m.bundle?.outlook;
    const sample=m.src==='sample'?HC.sampleReadings(m):null;
    const flow=node?row?.flow_lpm:sample?.flow[0]??m.readings?.oil_flow_lpm;
    const level=node?row?.oil_level_pct:sample?.level[0]??m.readings?.oil_level_pct;
    const parked=m.demo&&sim.state==='ready'&&m.activity?.phase==='Parked'&&m.st!=='nd'&&!m.sensor;
    const paused=!archived&&(m.st==='nd'||!!m.sensor||!Number.isFinite(flow)||flow<=0||
      (m.demo&&(m.activity?.phase==='Parked'||sim.state!=='ready'))||
      (node&&(!m.bundle?.online||m.bundle.mismatch||!row?.pump_on||row.sensor_ok!==127||row.issues?.length||row.can_fault)));
    const events=!paused&&forecast?.events;
    const parts=node?Rig.overviewParts(m,archived):components.map(({c,st})=>({key:c.key,rank:['ok','plan','act'].indexOf(st)}));
    if(paused)for(const part of parts)part.time=null;
    return {node,archived,forecast,paused,events,parts,flow,level:paused&&!parked?null:level,sample,parked,stopped:paused||!!archived};
  }
  const pausedCards=new Set();
  sim.cardLoop=(m,components,key)=>{
    const state=hydraulics(m,components);
    const paused=pausedCards.has(m.key);
    const loop=Hydraulics.hydraulicOverview({...state,demo:true,paused});
    return `<div class="card-loop${paused?' flow-paused':''}" data-loop="${key}">${loop}</div>`;
  };
  document.addEventListener('click',e=>{
    const button=e.target.closest('.card-loop .flow-toggle');
    if(!button)return;
    const id=button.closest('.card-loop').dataset.loop,paused=!pausedCards.has(id);
    if(paused)pausedCards.add(id);else pausedCards.delete(id);
    for(const box of document.querySelectorAll('.card-loop')){
      if(box.dataset.loop!==id)continue;
      box.classList.toggle('flow-paused',paused);
      box.querySelector('.flow-toggle')?.setAttribute('aria-pressed',String(paused));
    }
  });
  sim.eventPanel = (m,components) => {
    const box=eventBox;
    const state=hydraulics(m,components);
    const {node,archived,forecast,paused,events,sample}=state;
    box.hidden=false;
    if(box.dataset.machine!==m.key){
      box.classList.remove('flow-paused');
      box.dataset.machine=m.key;
    }
    const loop=Hydraulics.hydraulicOverview({...state,demo:!node,paused:box.classList.contains('flow-paused')});
    if(!node&&!m.demo){
      const data=sample?Object.fromEntries(HC.CH.map(([key,,,,field])=>[field,sample[key][0]])):m.readings;
      const values=document.createElement('div');
      values.className='hydraulic-values';
      HC.renderReadings(values,HC.CH,m.st==='nd'||m.sensor?{}:data||{});
      const caption=m.sensor?'Check sensor':m.st==='nd'?'No current readings':sample?'Fleet record':'Latest readings';
      Hydraulics.updateCards(box,`<div class="ex-head"><h2>Hydraulic readings</h2><span class="forecast-time">${caption}</span></div>
        <div class="hydraulic-overview demo-loop record-loop">${loop}${values.outerHTML}</div>`);
      return;
    }
    let caption=events?'Operating hours':'Collecting readings';
    if(archived)caption='Last saved forecast · '+new Date(archived.p.observed_ms).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'});
    else if(paused)caption=state.parked?'Parked · last operating assessment':'Forecast paused';
    else if(events&&!m.demo&&Number.isFinite(forecast.observed_ms))caption=Hydraulics.phase(m.bundle.currentForecast)+' · Forecast at '+stamp.format(forecast.observed_ms)+' IST';
    else if(node&&m.bundle?.assessment)caption=Hydraulics.safe(Hydraulics.phase(m.bundle.assessment));
    const title='<div class="ex-head"><h2>Hydraulic forecasts</h2><span class="forecast-time">'+caption+'</span></div>';
    const cards=Object.entries(sim.events).map(([key,label])=>{
      const e=events?.[key];
      const ok=e&&Object.hasOwn(bands,e.state)&&Number.isFinite(e.hours);
      const view=node&&ok&&Hydraulics.eventView(archived?.p||m.bundle?.currentForecast,key,!!archived);
      const state=view?.state||(ok?e.state:'pending');
      const risk=view?.text||(!ok?paused?'Paused':'Pending':Hydraulics.eventState(state,!!archived));
      const when=view?.when||(!ok?'Awaiting assessment':Hydraulics.eventTiming(state,e.hours,!!archived));
      return `<div class="${state}"><span>${label}</span><b>${risk}</b><small>${when}</small></div>`;
    });
    const note=archived?'This forecast describes the last reading. Reconnect the machine to check its current condition.':
      paused?m.sensor?Hydraulics.safe(m.sensorWhy||'Check the sensor connection before relying on forecasts.'):m.activity?.phase==='Parked'||m.bundle?.live?.pump_on===false?'Forecasts resume when the machine is operating.':'Waiting for current operating data.':
      !events?(m.bundle?Hydraulics.safe(Hydraulics.collecting(m.bundle.assessment))+'.':'Allow about 90 seconds of valid readings with warm hydraulics under load.'):
      'Operating hours count only while the machine runs. Urgent warnings take priority over estimates. Field accuracy is unverified.';
    const layout=m.demo?' demo-loop':'';
    const markup=title+'<div class="hydraulic-overview'+layout+'">'+loop+'<div class="event-bands">'+cards.join('')+'</div></div><p class="mut sm">'+note+'</p>';
    Hydraulics.updateCards(box,markup);
  };
  sim.params = (kind, id) => {
    const q = new URLSearchParams({kind,source:'demo'});
    if (id) q.set('machine',id);
    if (sim.service) q.set('service',sim.service);
    return q;
  };
  function convert(row) {
    const a = row.machine, s = a?.site;
    if (row.source !== 'demo' || !row.simulation_only || a?.id !== row.machine_id ||
        !/^(SEM|SMN|SIP)-\d{4}$/.test(a.id) || !/^[a-z]{3}$/.test(s.id) ||
        !Number.isFinite(s.lat) || !Number.isFinite(s.lon) || !HC.MECH[s.mechanic] ||
        row.activity.traceFields.length !== HC.demoChannels.length ||
        !HC.demoChannels.every(([, , , , field]) => row.activity.traceFields.includes(field) && Number.isFinite(row.readings[field])) ||
        row.activity.trace.length !== 37 || !row.activity.trace.every(v=>v.length===1+HC.demoChannels.length && v.every(Number.isFinite))) throw Error('Bad demo response');
    if (!HC.SITE[s.id]) {
      s.amb=s.amb.replace(/ · simulated$/i,'');
      HC.SITES.push(s);
      HC.SITE[s.id] = s;
      const covers = HC.MECH[s.mechanic].covers;
      if (!covers.includes(s.id)) covers.push(s.id);
    }
    const m = HC.api.toMachine({id:a.id, site:s.id, type:a.type, unit:a.unit}, {ok:true,data:row});
    return Object.assign(m, {src:'demo', demo:a, activity:row.activity, outlook:row.hydraulic_outlook,
      today:a.task + ' · ' + row.activity.phase, tag:'Fleet', cu:a.id.slice(0,3)});
  }
  sim.reset = () => {
    version++; sim.rows=[]; loading=false; sim.state='loading'; sim.requested=''; sim.service='';
    current=null;
  };
  sim.refresh = async (jobs, changed, force=false) => {
    if (loading && !force) return;
    const revision = ++version;
    const repairs = new Map();
    for(const j of jobs) if(j.excavator && j.s==='done' && Number.isFinite(j.doneAt))
      repairs.set(j.m,Math.max(repairs.get(j.m)||0,Math.floor(j.doneAt)));
    sim.service = [...repairs].map(([id,t])=>id+'.'+t).join(',');
    loading=true;
    try {
      const res=await fetch('/api/data?'+sim.params('fleet'),{cache:'no-store',signal:AbortSignal.timeout(12000)});
      if (!res.ok) throw Error('Demo unavailable');
      const rows = await res.json();
      if (revision!==version) return;
      if (!Array.isArray(rows) || !rows.length) throw Error('Empty demo');
      sim.rows = rows.map(convert);
      sim.state='ready';
    } catch {
      if (revision!==version) return;
      sim.state='paused';
      for (const m of sim.rows) {
        m.last=Math.max(0,Math.round((HC.api.now()-Date.parse(m.assessedAt))/60000));
        if (m.last>=2) Object.assign(m,{st:'nd',h:null,svc:null,f:null,reason:'Updates paused. Showing the last readings.'});
      }
    } finally {
      if (revision===version) { loading=false; changed(); }
    }
  };
  sim.search = m => [HC.machineName(m.id),m.id,m.type,m.unit,m.site,m.s==='lab'?'excavator chennai':'',m.demo?.name,m.demo?.model,m.demo?.serial,
    m.demo?.site.address,m.demo?.zone,m.demo?.task].filter(Boolean).join(' ').toLowerCase();
  sim.coords = s => s.lat.toFixed(4)+'° N, '+s.lon.toFixed(4)+'° E';
  sim.details = (m,esc) => {
    if (!m.demo) return '';
    const a=m.demo,s=a.site;
    const fmt = h => String(h%24).padStart(2,'0')+':00';
    return [['Fleet name',a.name],['Model',a.model],['Machine serial',a.serial.replace(/^DEMO-/,'')],['Bucket',a.capacity+' m³'],
      ['Assignment',a.task],['Work zone',a.zone],['Address',s.address],['Site coordinates',sim.coords(s)],
      ['Operating window',fmt(s.start)+'–'+fmt(s.start+s.hpd)+' IST'],['Site lead',s.lead.name]]
      .map(([label,value])=>'<dt>'+label+'</dt><dd>'+esc(value)+'</dd>').join('');
  };
  // Both feeds use the same seven labels, with source-specific units and fields.
  HC.renderReadings = (box,channels,values,combined=false) => {
    box.innerHTML=channels.map(([,name,unit,dp,field],i)=>{
      const v=values[field];
      const color=combined?' class="signal-key signal-'+i+'"':'';
      return `<div${color}><span>${name}</span><strong>${Number.isFinite(v)?Number(v.toFixed(dp)):'—'} <small>${unit}</small></strong></div>`;
    }).join('');
  };
  $('ex-channel').add(new Option('All readings','all'));
  HC.demoChannels.forEach(([,label,unit],i)=>$('ex-channel').add(new Option(label+' · '+unit,String(i+1))));
  function plot() {
    if (!current) return;
    const box=$('ex-plot'),combined=$('ex-channel').value==='all';
    const {traceFields,trace}=current.activity;
    HC.renderReadings($('ex-values'),HC.demoChannels,current.readings,combined);
    box.classList.toggle('combined',combined);
    if(combined){
      if(!box.querySelector('.tip'))box.innerHTML='<div class="sm mut">Each line uses its own low and high. Select a parameter for its scale.</div><svg role="img"></svg><div class="tip" hidden></div>';
      const history=trace.map(([t,...v])=>({t,v:Object.fromEntries(traceFields.map((k,i)=>[k,v[i]]))}));
      Hydraulics.combinedPlot(box.querySelector('svg'),box.querySelector('.tip'),HC.demoChannels,history,[],'Latest');
      return;
    }
    const field=HC.demoChannels[Number($('ex-channel').value)-1][4];
    const channel=traceFields.indexOf(field)+1;
    const values=trace.map(p=>p[channel]);
    const max=Math.max(0.1,...values);
    const step=10**Math.floor(Math.log10(max)-1);
    const top=Number((Math.ceil(max/step)*step).toPrecision(3));
    const points=values.map((v,i)=> (i*900/(values.length-1)).toFixed(1)+','+(112-v*110/top).toFixed(2)).join(' ');
    const label=$('ex-channel').selectedOptions[0].textContent;
    $('ex-plot').innerHTML = `<div class="ex-scale"><span>${top}</span><span>${Number((top/2).toPrecision(3))}</span><span>0</span></div><svg viewBox="0 0 900 116" preserveAspectRatio="none" role="img" aria-label="${label} · minimum ${Math.min(...values)}, maximum ${Math.max(...values)}">
      <defs><linearGradient id="ex-fill" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".23"/><stop offset="1" stop-color="currentColor" stop-opacity=".02"/></linearGradient></defs>
      <path d="M0 2H900 M0 57H900 M0 112H900" stroke="var(--line)" fill="none"/>
      <polygon points="0,112 ${points} 900,112" fill="url(#ex-fill)"/><polyline points="${points}" stroke="currentColor" stroke-width="2.4" vector-effect="non-scaling-stroke" stroke-linejoin="round" fill="none"/></svg>
      <div class="ex-axis">${[0,12,24,36].map(i=>'<span>'+stamp.format(trace[i][0])+'</span>').join('')}</div>`;
  }
  $('ex-channel').onchange=plot;
  if(window.ResizeObserver)new ResizeObserver(()=>{
    if(current&&$('ex-channel').value==='all')plot();
  }).observe($('ex-plot'));
  sim.panel = (m, mechanic, esc) => {
    const a=m.demo;
    $('ex-panel').hidden=!a;
    if(!a){ current=null; return; }
    const x=m.activity,s=a.site;
    $('ex-work').textContent=a.task+' · '+x.phase;
    $('ex-time').textContent=stamp.format(Date.parse(m.assessedAt))+' IST · '+(sim.state==='paused'?'Updates paused':'5-second readings');
    for(const id of ['ex-locate','ex-records']) $(id).hidden=mechanic;
    $('ex-locate').dataset.locate=m.id;
    $('ex-records').dataset.records=m.id;
    $('ex-place').innerHTML=`<b>${esc(s.name)} · ${esc(a.zone)}</b><span>${esc(s.address)} · ${sim.coords(s)}</span>`;
    if(current?.id!==m.id) $('ex-channel').value='all';
    current=m;
    plot();
  };
})();
