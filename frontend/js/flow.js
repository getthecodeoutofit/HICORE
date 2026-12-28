// Staff view. Show the existing monitor's fleet-wide checks separately from each node's latest packet.
(() => {
  const el = id => document.getElementById(id);
  const stages = [
    ['IngestErrors','Intake','Readings arrive from the gateway or a simulator.'],
    ['AggregateErrors','Summaries','The pipeline groups sensor readings into time windows for the model.'],
    ['PredictErrors','Forecast','The model assesses the pump, filter and hydraulic oil.'],
    ['ReadErrors','Dashboard','The dashboard requests fleet status and the selected machine’s history.'],
    ['SocketErrors','Connection','The dashboard opens the live connection and continues polling for readings.'],
    ['PushErrors','Updates','The cloud signals when new readings are available.'],
    ['Rejected','Recovery','Failed messages enter the recovery queue for review.']
  ];
  let selected = 0, live = {}, monitor = null;
  const nodes = Object.keys(window.HICORE_CONFIG.liveMachines);
  const when = ms => Number.isFinite(ms) ? new Date(ms).toLocaleString('en-IN') : 'Unavailable';
  const picker = el('flow-machine');
  for (const id of nodes) picker.add(new Option(HC.machineName(id),id));
  const buttons = stages.map(([id,label],i) => {
    const button = document.createElement('button');
    button.type='button';
    button.innerHTML='<small>0'+(i+1)+'</small><strong>'+label+'</strong><span></span>';
    button.onclick=()=>{selected=i; draw();};
    el('flow-stages').append(button);
    return button;
  });
  function draw() {
    if (!el('flow-stages').closest('.view.on') || HC.auth.user()?.role!=='admin') return;
    const m=live[picker.value], b=m?.bundle;
    const count=nodes.filter(id=>live[id]?.bundle?.online).length;
    el('flow-summary').textContent=count+' of '+nodes.length+' reporting · '+(monitor?'System checked '+when(monitor.checked):'System checks unavailable');
    const checks=stages.map(([id])=>monitor?.checks?.find(c=>c.id===id));
    buttons.forEach((button,i)=>{
      const state=checks[i]?.state;
      button.dataset.state=state || '';
      button.setAttribute('aria-pressed',String(i===selected));
      button.querySelector('span').textContent=state==='OK'?'Passing':state==='ALARM'?'Needs review':'Unknown';
    });
    const [id,label,detail]=stages[selected];
    const check=checks[selected];
    el('flow-title').textContent=label;
    el('flow-explain').textContent=detail;
    el('flow-check').textContent=check?'Last status change · '+when(check.changed):'No current check for this stage.';
    const stats=monitor?.counts;
    el('flow-queue').textContent=stats?stats.open+' pending · '+stats.quarantined+' set aside · '+stats.recovered+' resolved':'Recovery counts unavailable';
    const last=b?.live||b?.history?.at(-1);
    const snapshot=[
      ['Node',picker.value],['Source',last?.source || 'No source reported'],
      ['Connection',b?.mismatch?'Profile mismatch':b?.online?'Reporting':'Offline'],
      ['Last packet',when(last?.ts_epoch_ms)],
      ['Last sensor check',!last?'No packet':last.can_fault?'CAN communication fault':last.sensor_ok===127&&!last.issues?.length?'All channels valid':'Check readings'],
      ['Recent readings',b?.history?.length ?? 0],
      ['Current model',b?.currentForecast?.model_version || 'No current forecast'],
      ['Forecast based on',when(b?.currentForecast?.observed_ms)]
    ];
    const table=el('flow-values');
    table.replaceChildren();
    for(const [name,value] of snapshot) {
      const term=document.createElement('dt'), desc=document.createElement('dd');
      term.textContent=name; desc.textContent=value; table.append(term,desc);
    }
    el('flow-open').href='#m-'+picker.value;
  }
  picker.onchange=draw;
  addEventListener('hicore:operations', e=>{monitor=e.detail;draw();});
  HC.flow = rows=>{live=rows;draw();};
})();
