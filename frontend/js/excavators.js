// The demo roster is separate from the cloud connection, sample replay and AWS node counters.
(() => {
  const sim = HC.excavators = { rows: [], state:'loading', requested:'', service:'' };
  let loading = false, version = 0;
  sim.events = Hydraulics.eventNames;
  const bands = Hydraulics.stateNames;
  sim.eventLabel = e => e && Object.hasOwn(bands,e.state) ? Hydraulics.eventState(e.state,true)+(e.state==='indicated'?'':' · '+e.hours+' h') : '—';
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
})();
