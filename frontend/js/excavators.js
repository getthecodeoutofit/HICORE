// The demo roster is separate from the cloud connection, sample replay and AWS node counters.
(() => {
  const $ = id => document.getElementById(id);
  const stamp = new Intl.DateTimeFormat('en-GB', {timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const sim = HC.excavators = { rows: [], state:'loading', requested:'', service:'' };
  let loading = false, version = 0, current = null;
  sim.events = {
    pump_wear:'Pump wear',pump_failure:'Pump failure',filter_clogging:'Filter clogging',
    filter_failure:'Filter failure',oil_degradation:'Hydraulic oil quality decline'
  };
  const bands={low:'Low risk',watch:'Watch',elevated:'Elevated risk',indicated:'Indicated now'};
  sim.eventLabel = e => e && bands[e.state] ? bands[e.state]+(e.state==='indicated'?'':' · '+e.hours+' h') : '—';
  sim.eventPanel = m => {
    const box=$('event-outlook');
    box.hidden=!m.demo && !m.bundle;
    if (box.hidden) return;
    const forecast=m.demo?m.outlook:m.bundle.outlook;
    const paused=m.st==='nd' || m.sensor || m.activity?.phase==='Parked' || (m.demo && sim.state==='paused');
    const data=!paused && forecast?.synthetic_training && forecast.events;
    const method=/^hicore-7-xgb-lstm-/.test(forecast?.version||'')?'XGBoost + LSTM':m.demo?'Demo preview':'ML preview';
    const title='<div class="ex-head"><h2>Hydraulic forecasts</h2><span class="tag">'+method+' · synthetic training</span></div>';
    if (!data) {
      const reason=paused?'Forecast paused. Current, valid operating data is required.':'Waiting for 90 seconds of valid readings with the hydraulics warm and under load.';
      box.innerHTML=title+'<p class="mut sm">'+reason+'</p>';
      return;
    }
    const cards=Object.entries(sim.events).map(([key,label])=>{
      const e=data[key];
      if (!e || !Object.hasOwn(bands,e.state) || !Number.isFinite(e.hours)) return '';
      return `<div class="${e.state}"><span>${label}</span><b>${bands[e.state]}</b><small>${e.state==='indicated'?'Current pattern':'Next '+e.hours+' operating h'}</small></div>`;
    });
    box.innerHTML=title+'<div class="event-bands">'+cards.join('')+'</div>'+
      '<p class="mut sm">Failure means reaching the simulator’s end-of-life threshold. Oil quality uses estimated contamination. These forecasts have not been validated on field failures.</p>';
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
      HC.SITES.push(s);
      HC.SITE[s.id] = s;
      const covers = HC.MECH[s.mechanic].covers;
      if (!covers.includes(s.id)) covers.push(s.id);
    }
    const m = HC.api.toMachine({id:a.id, site:s.id, type:a.type, unit:a.unit}, {ok:true,data:row});
    return Object.assign(m, {src:'demo', demo:a, activity:row.activity, outlook:row.hydraulic_outlook,
      today:a.task + ' · ' + row.activity.phase, tag:'Simulated', cu:a.id.slice(0,3)});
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
        if (m.last>=2) Object.assign(m,{st:'nd',h:null,svc:null,f:null,reason:'Simulation paused. The values below are the last sample.'});
      }
    } finally {
      if (revision===version) { loading=false; changed(); }
    }
  };
  sim.search = m => [HC.machineName(m.id),m.id,m.type,m.unit,m.site,m.s==='lab'?'test rig':'',m.demo?.name,m.demo?.model,m.demo?.serial,
    m.demo?.site.address,m.demo?.zone,m.demo?.task].filter(Boolean).join(' ').toLowerCase();
  sim.coords = s => s.lat.toFixed(4)+'° N, '+s.lon.toFixed(4)+'° E';
  sim.details = (m,esc) => {
    if (!m.demo) return '';
    const a=m.demo,s=a.site;
    const fmt = h => String(h%24).padStart(2,'0')+':00';
    return [['Fleet name',a.name],['Model',a.model],['Machine serial',a.serial],['Bucket',a.capacity+' m³'],
      ['Assignment',a.task],['Work zone',a.zone],['Address',s.address],['Site coordinates',sim.coords(s)],
      ['Operating window',fmt(s.start)+'–'+fmt(s.start+s.hpd)+' IST'],['Site lead',s.lead.name]]
      .map(([label,value])=>'<dt>'+label+'</dt><dd>'+esc(value)+'</dd>').join('');
  };
  // Both feeds use the same seven labels, with source-specific units and fields.
  HC.renderReadings = (box,channels,values) => {
    box.innerHTML=channels.map(([,name,unit,dp,field])=>{
      const v=values[field];
      return `<div><span>${name}</span><strong>${Number.isFinite(v)?Number(v.toFixed(dp)):'—'} <small>${unit}</small></strong></div>`;
    }).join('');
  };
  HC.demoChannels.forEach(([,label,unit],i)=>$('ex-channel').add(new Option(label+' · '+unit,String(i+1))));
  function plot() {
    if (!current) return;
    const field=HC.demoChannels[Number($('ex-channel').value)-1][4];
    const {traceFields,trace}=current.activity;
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
  sim.panel = (m, mechanic, esc) => {
    const a=m.demo;
    $('ex-panel').hidden=!a;
    if(!a){ current=null; return; }
    const x=m.activity,r=m.readings,s=a.site;
    $('ex-work').textContent=a.task+' · '+x.phase;
    $('ex-time').textContent='Simulated · '+stamp.format(Date.parse(m.assessedAt))+' IST · '+(sim.state==='paused'?'Updates paused':'5-second readings');
    for(const id of ['ex-locate','ex-records']) $(id).hidden=mechanic;
    $('ex-locate').dataset.locate=m.id;
    $('ex-records').dataset.records=m.id;
    HC.renderReadings($('ex-values'),HC.demoChannels,r);
    $('ex-place').innerHTML=`<b>${esc(s.name)} · ${esc(a.zone)}</b><span>${esc(s.address)} · ${sim.coords(s)}</span>`;
    if(current?.id!==m.id) $('ex-channel').value='1';
    current=m;
    plot();
  };
})();
