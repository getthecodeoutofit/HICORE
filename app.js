'use strict';
const CONFIG=window.HICORE_CONFIG;
const POLL_MS=Math.max(250,Number(CONFIG.intervalMs)||500);
const HISTORY_MS=5000, PREDICTION_MS=5000;
// Diagnostics for the selected machine; inspect window.HICORE_DEBUG in the console.
window.HICORE_DEBUG={pollMs:POLL_MS, latest:null};
const $=id=>document.getElementById(id);
const fmt=(v,d=1)=>Number.isFinite(v)?v.toFixed(d):'—';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=name=>`<svg fill="none" stroke="currentColor" stroke-width="1.7"><use href="#i-${name}"/></svg>`;
const pill=status=>`<span class="pill ${status==='Normal'?'':status==='Degradation indicated'||status==='Check sensor'?'warn':'neutral'}"><span class="dot"></span>${esc(status)}</span>`;
const fields=[
 ['oil_temperature_c','Oil temperature','°C',2],
 ['oil_flow_lpm','Oil flow','L/min',3],
 ['oil_level_pct','Oil level','%',2],
 ['pump_vibration_rms_mm_s','Pump vibration RMS','mm/s',3],
 ['dust_contamination_particles_ge_4um_per_ml','Particle count ≥4 µm','particles/mL',1],
 ['filter_inlet_pressure_bar_g','Filter inlet pressure','bar(g)',4],
 ['filter_outlet_pressure_bar_g','Filter outlet pressure','bar(g)',4],
 ['pump_inlet_pressure_bar_g','Pump inlet pressure','bar(g)',4],
 ['pump_outlet_pressure_bar_g','Pump outlet pressure','bar(g)',3],
 ['filter_drop_bar','Filter differential pressure','bar',4],
 ['pump_rise_bar','Pump pressure rise','bar',4]
];
let machine='sim-01',activePage='overview',running=true,history=[],predictions=[],telemetryError='',predictionError='',generation=0;
const timeLabel=t=>Number.isFinite(Date.parse(t))?new Date(t).toLocaleString():'—';
const latest=()=>history.at(-1);
const latestPrediction=()=>predictions.at(-1);
const stale=d=>!d||!Number.isFinite(Date.parse(d.timestamp))||Date.now()-Date.parse(d.timestamp)>CONFIG.staleAfterMs||Date.parse(d.timestamp)-Date.now()>CONFIG.staleAfterMs;
const score=(d,key)=>{const n=d?.probabilities?.[key];return typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1?n*100:null;};
function componentScore(d,type){const m=CONFIG.classMap;if(!m)return null;const a=score(d,m[type]),b=score(d,m.both);return a===null||b===null?null:a+b;}
function assessment(type){const d=latest(),p=latestPrediction(),m=CONFIG.classMap;if(!d||telemetryError||stale(d))return 'Unavailable';if(d.data_quality!=='basic_validation_passed')return 'Check sensor';if(!p||predictionError||p.timestamp!==d.timestamp)return 'Awaiting current prediction';if(!m)return 'Class mapping pending';const c=p.predicted_condition;if(c===m.both||c===m[type])return 'Degradation indicated';if(c===m.healthy||c===m[type==='pump'?'filter':'pump'])return 'Normal';return 'Unmapped class';}
function chart(rows, series, fixed=false){
 const data=rows.map(r=>({r,t:Date.parse(r.timestamp)})).filter(x=>Number.isFinite(x.t));
 if(!data.length)return '<p class="note">No data available.</p>';
 const vals=data.flatMap(({r})=>series.map(s=>s.value(r)).filter(Number.isFinite));
 if(!vals.length)return '<p class="note">No numeric samples available.</p>';
 const W=520,H=180,L=55,R=17,T=12,B=32;
 const start=data[0].t,end=data.at(-1).t;
 let lo=fixed?0:Math.min(...vals),hi=fixed?100:Math.max(...vals);
 if(!fixed){const pad=Math.max((hi-lo)*.12,Math.abs(hi)*.015,.01);lo-=pad;hi+=pad;}
 const X=t=>L+(end===start?.5:(t-start)/(end-start))*(W-L-R),Y=v=>T+(hi-v)/(hi-lo)*(H-T-B);
 let out=`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Historical readings">`;
 for(let i=0;i<5;i++){const v=lo+(hi-lo)*i/4,y=Y(v);out+=`<line x1="${L}" x2="${W-R}" y1="${y}" y2="${y}" stroke="#e1e6e8"/><text x="${L-7}" y="${y+3}" text-anchor="end" font-size="10" fill="#687580">${fmt(v,fixed?0:2)}</text>`;}
 const ticks=end===start?[start]:[start,(start+end)/2,end];
 ticks.forEach(t=>out+=`<text x="${X(t)}" y="${H-10}" text-anchor="${t===start&&start!==end?'start':t===end&&start!==end?'end':'middle'}" font-size="10" fill="#687580">${esc(new Date(t).toLocaleTimeString())}</text>`);
 for(const s of series){let path='',open=false;for(const {r,t} of data){const v=s.value(r);if(!Number.isFinite(v)){open=false;continue;}path+=`${open?'L':'M'}${X(t).toFixed(2)} ${Y(v).toFixed(2)} `;open=true;}out+=`<path d="${path}" fill="none" stroke="${s.color}" stroke-width="2.2" stroke-linejoin="round"/>`;const last=data.filter(x=>Number.isFinite(s.value(x.r))).at(-1);if(last)out+=`<circle cx="${X(last.t)}" cy="${Y(s.value(last.r))}" r="3" fill="${s.color}"/>`;}
 return out+'</svg><div class="legend">'+series.map(s=>`<span><i style="border-color:${s.color}"></i>${esc(s.name)}</span>`).join('')+'</div>';
}
const single=(key,name)=>chart(history.slice(-60),[{name,color:'#176b70',value:r=>r[key]}]);
function spark(key){const vals=history.slice(-18).map(r=>r[key]).filter(Number.isFinite);if(vals.length<2)return '—';const lo=Math.min(...vals),range=Math.max(Math.max(...vals)-lo,.001);return `<svg class="spark" viewBox="0 0 85 28" role="img" aria-label="Recent trend"><path d="${vals.map((v,i)=>`${i?'L':'M'}${2+i*81/(vals.length-1)},${25-(v-lo)/range*22}`).join(' ')}" fill="none" stroke="#176b70" stroke-width="1.5"/></svg>`;}
function renderOverview(){const d=latest(),p=latestPrediction();const states=['pump','filter'].map(assessment);const known=states.every(s=>s==='Normal'||s==='Degradation indicated');const valid=d&&!telemetryError&&!stale(d)&&d.data_quality==='basic_validation_passed';const current=valid&&p&&!predictionError&&p.timestamp===d.timestamp;const n=states.filter(s=>s==='Normal').length;const alerts=states.filter(s=>s==='Degradation indicated').length;
 $('machine-status').textContent=!d?'Awaiting data':telemetryError||stale(d)?'Stale / unavailable':d.data_quality!=='basic_validation_passed'?'Check sensor':current?String(p.predicted_condition??'Unclassified'):'Awaiting prediction';
 $('machine-note').textContent=current?'XGBoost classification · not an OEM diagnosis':telemetryError||'Live readings and model outputs are independent';
 $('normal-count').textContent=known?`${n} / 2`:'—';$('alert-count').textContent=known?String(alerts):'—';$('alert-note').textContent=known?(alerts?'Review model indications':'No modeled degradation indicated'):'Awaiting current mapped prediction';
 const component=(type,name,label,value,unit,other,otherValue,otherUnit)=>{const s=assessment(type),v=current?componentScore(p,type):null;return `<div class="card"><div class="component-head"><div class="component-icon">${icon(type)}</div><div><h2>${name}</h2><small>Model-based assessment</small></div>${pill(s)}</div><div class="component-metrics"><div class="metric"><span>${label}</span><strong>${fmt(value,2)}<em>${unit}</em></strong></div><div class="metric"><span>${other}</span><strong>${fmt(otherValue,2)}<em>${otherUnit}</em></strong></div></div><div class="component-foot"><span>Model fault score</span><strong>${v===null?'—':fmt(v,1)+'%'}</strong></div></div>`;};
 $('components').innerHTML=component('pump','Hydraulic pump','Discharge flow',d?.oil_flow_lpm,'L/min','Vibration RMS',d?.pump_vibration_rms_mm_s,'mm/s')+component('filter','Hydraulic filter','Differential pressure',d?.filter_drop_bar,'bar','Inlet pressure',d?.filter_inlet_pressure_bar_g,'bar(g)');
 $('overview-flow').textContent=fmt(d?.oil_flow_lpm,2)+' L/min';$('overview-dp').textContent=fmt(d?.filter_drop_bar,3)+' bar';$('chart-flow').innerHTML=single('oil_flow_lpm','Oil flow');$('chart-dp').innerHTML=single('filter_drop_bar','Filter ΔP');
 $('events').innerHTML=p?`<div class="event-row"><div class="event-marker"></div><div><strong>${esc(p.predicted_condition??'Unclassified')}</strong><p>${current?'Current reading assessed':'Historical prediction — not current health'} · ${esc(timeLabel(p.timestamp))}</p></div></div>`:'<p class="muted">Awaiting model output.</p>';
}
function renderParameters(){const d=latest();$('parameter-rows').innerHTML=fields.map(([key,name,unit,digits],i)=>{const source=i>=9?'Derived':machine!=='mvp-01'?'CSV replay':i>=5?'Simulated pressure':'Sensor-derived';const status=!Number.isFinite(d?.[key])?'Unavailable':telemetryError||stale(d)?'Stale':d.data_quality==='basic_validation_passed'?'Received':'Check sensor';return `<tr><td><strong>${esc(name)}</strong></td><td><span class="value">${fmt(d?.[key],digits)}</span> <span class="muted">${esc(unit)}</span></td><td><span class="source">${source}</span></td><td>Not OEM-validated</td><td>${spark(key)}</td><td>${pill(status)}</td></tr>`;}).join('');}
function renderPredictions(){const p=latestPrediction(),d=latest();const keys=[...new Set(predictions.flatMap(r=>Object.keys(r.probabilities||{})))];const colors=['#176b70','#a36b22','#547695','#65717a','#8b647e'];const series=keys.map((k,i)=>({name:k,color:colors[i%colors.length],value:r=>score(r,k)}));const m=CONFIG.classMap;
 $('forecasts').innerHTML=`<div class="card chart-card"><div class="chart-head"><div><h3>Model class scores (%)</h3><p>Stored XGBoost outputs</p></div></div>${series.length?chart(predictions,series,true):'<p class="note">Awaiting predictions from AWS.</p>'}</div>`+(m?`<div class="card chart-card"><h3>Component fault scores (%)</h3>${chart(predictions,[{name:'Pump',color:colors[0],value:r=>componentScore(r,'pump')},{name:'Filter',color:colors[1],value:r=>componentScore(r,'filter')}],true)}</div>`:'<div class="card"><h3>Component score mapping</h3><p class="note">Set classMap in config.js using the verified four mutually exclusive model labels to enable separate pump and filter scores.</p></div>');
 $('prediction-details').innerHTML=predictionError?`<p class="muted">${esc(predictionError)}</p>`:!p?'<p class="muted">No prediction records yet.</p>':`<h2>${esc(p.predicted_condition??'Unclassified')}</h2><p class="note">Input timestamp: ${esc(timeLabel(p.timestamp))}<br>Inference timestamp: ${esc(timeLabel(p.prediction_timestamp))}<br>${d&&p.timestamp===d.timestamp&&!stale(d)&&!telemetryError&&d.data_quality==='basic_validation_passed'?'Matches current telemetry':'Historical / delayed result — not current health'}</p>${keys.map(k=>`<div class="event-row"><strong>${esc(k)}</strong><span class="event-time">${score(p,k)===null?'—':fmt(score(p,k),1)+'%'}</span></div>`).join('')}`;
}
function render(){const d=latest();$('machine-label').textContent=machine.toUpperCase();document.querySelectorAll('[data-stamp]').forEach(e=>e.textContent=d?`Reading ${timeLabel(d.timestamp)}${stale(d)?' · stale':''}`:'Awaiting telemetry');$('scenario-note').textContent=telemetryError||`AWS telemetry · Checks every ${POLL_MS/1000}s`;if(activePage==='overview')renderOverview();if(activePage==='parameters')renderParameters();if(activePage==='predictions')renderPredictions();syncLive();}
let previousRenderKey=null;
function renderIfChanged(){
 const d=latest();
 const key=JSON.stringify([generation,activePage,running,telemetryError,predictionError,stale(d),history.map(r=>r.timestamp),predictions.map(r=>[r.timestamp,r.prediction_timestamp])]);
 if(key!==previousRenderKey){previousRenderKey=key;render();}
}
function setPage(page){activePage=page;document.querySelectorAll('.page').forEach(e=>e.classList.toggle('active',e.id===page));document.querySelectorAll('.nav button').forEach(b=>{const active=b.dataset.page===page;b.classList.toggle('active',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});if(page==='maintenance')renderRecords();render();}
function syncLive(){const label=!running?'Cloud paused':telemetryError?'Cloud unavailable':!latest()?'Awaiting telemetry':stale(latest())?'Telemetry stale':'Cloud connected';$('live').innerHTML='<span class="dot"></span>'+label;$('live').style.color=running&&!telemetryError&&!stale(latest())?'var(--accent)':'var(--muted)';$('pause').innerHTML=icon(running?'pause':'play')+(running?'Pause':'Resume');$('pause').setAttribute('aria-label',running?'Pause updates':'Resume updates');}
// Independent HTTP requests; no changes to the AWS API are required.
async function get(path, expectArray=true){
 const base=CONFIG.apiUrl.replace(/\/+$/,'');
 if(!base.startsWith('https://'))throw Error('Configure API URL in config.js');
 const headers={};
 if(CONFIG.getAccessToken){const token=await CONFIG.getAccessToken();if(!token)throw Error('Sign in required');headers.Authorization='Bearer '+token;}
 const r=await fetch(base+path,{headers,cache:'no-store',signal:AbortSignal.timeout(8000)});
 if(!r.ok){const e=Error('HTTP '+r.status);e.status=r.status;throw e;}
 const data=await r.json();
 if(expectArray?!Array.isArray(data):(!data||typeof data!=='object'||Array.isArray(data)))throw Error('Unexpected API response');
 return data;
}
function sorted(rows,id){return rows.filter(r=>r&&r.machine_id===id&&Number.isFinite(Date.parse(r.timestamp))).sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp)||a.timestamp.localeCompare(b.timestamp));}
function mergeHistory(rows,id){
 const unique=new Map([...history,...rows].filter(r=>r&&r.machine_id===id).map(r=>[r.timestamp,r]));
 const all=sorted([...unique.values()],id), last=all.at(-1);
 // Keep current CSV session only; don't connect unrelated runs.
 history=(last?.run_id?all.filter(r=>r.run_id===last.run_id):all).slice(-120);
}
let jobs={};
function runJob(name,force,work,onError){
 if(!running&&!force)return Promise.resolve();
 const id=machine,g=generation;
 if(jobs[name]===g)return Promise.resolve();
 jobs[name]=g;
 return (async()=>{try{await work(id,g);}catch(e){if(g===generation)onError(e);}finally{if(jobs[name]===g)delete jobs[name];if(g===generation)renderIfChanged();}})();
}
function tick(force=false){return runJob('latest',force,async(id,g)=>{
 const started=performance.now();
 const row=await get(`/machines/${id}/latest`,false);
 if(g!==generation)return;
 if(!sorted([row],id).length)throw Error('Invalid machine or timestamp');
 const previous=latest();
 const now=Date.now();
 const received=typeof row.received_at==='number'?row.received_at:null;
 window.HICORE_DEBUG.latest={machine:id,run:row.run_id,sequence:row.seq,apiLatencyMs:Math.round(performance.now()-started),dataAgeMs:now-Date.parse(row.timestamp),receivedAgeMs:received===null?null:now-received,newReading:previous?.timestamp!==row.timestamp,checkedAt:new Date(now).toISOString()};
 mergeHistory([row],id);telemetryError='';
},e=>{telemetryError=e.status===404?'No telemetry yet':'Telemetry unavailable: '+e.message;});}
function tickHistory(force=false){return runJob('history',force,async(id,g)=>{
 const rows=await get(`/machines/${id}/history`);
 if(g!==generation)return;
 mergeHistory(rows,id);
},e=>{console.warn('History refresh:',e.message);});}
function tickPredictions(force=false){return runJob('predictions',force,async(id,g)=>{
 const rows=await get(`/machines/${id}/predictions`);
 if(g!==generation)return;
 predictions=sorted(rows,id);predictionError='';
},e=>{predictionError='Predictions unavailable: '+e.message;});}
function refreshAll(force=false){tick(force);tickHistory(force);tickPredictions(force);}
// Schedule the next request after completion; no overlapping latest requests.
async function pollLatest(){const started=performance.now();await tick();setTimeout(pollLatest,Math.max(50,POLL_MS-(performance.now()-started)));}
document.querySelectorAll('[data-page],[data-go]').forEach(b=>b.addEventListener('click',()=>setPage(b.dataset.page||b.dataset.go)));
$('scenario').addEventListener('change',e=>{machine=e.target.value;generation++;history=[];predictions=[];telemetryError='';predictionError='';render();refreshAll(true);});
$('reset').addEventListener('click',()=>refreshAll(true));
$('pause').addEventListener('click',()=>{running=!running;syncLive();if(running)refreshAll();});
const STORAGE='hicore-maintenance-live-v1';let storageOK=true;const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};const past=n=>{const d=new Date();d.setDate(d.getDate()-n);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
const seed=[];let records;try{const raw=localStorage.getItem(STORAGE);records=raw===null?seed:JSON.parse(raw);if(!Array.isArray(records))throw Error();}catch{records=seed;storageOK=false;}
function persist(){try{localStorage.setItem(STORAGE,JSON.stringify(records));storageOK=true;}catch{storageOK=false;}}let toastTimer;function toast(msg){$('toast').textContent=msg;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,3000);}
function renderRecords(){const q=$('search').value.trim().toLowerCase(),filter=$('component-filter').value;const rows=records.filter(r=>(filter==='all'||r.component===filter)&&[r.date,r.component,r.action,r.technician,r.status,r.notes].join(' ').toLowerCase().includes(q)).sort((a,b)=>b.date.localeCompare(a.date));$('record-rows').innerHTML=rows.length?rows.map(r=>`<tr><td>${esc(r.date)}</td><td><strong>${esc(r.component)}</strong></td><td style="white-space:normal;min-width:220px;max-width:360px"><strong>${esc(r.action)}</strong>${r.notes?`<span class="detail">${esc(r.notes)}</span>`:''}</td><td>${esc(r.technician||'—')}</td><td><span class="pill ${r.status==='Completed'?'':'neutral'}">${esc(r.status)}</span></td><td><div class="row-actions"><button class="icon-btn" data-edit="${esc(r.id)}" aria-label="Edit ${esc(r.action)}">${icon('edit')}</button><button class="icon-btn" data-delete="${esc(r.id)}" aria-label="Remove ${esc(r.action)}">${icon('trash')}</button></div></td></tr>`).join(''):'<tr><td class="empty" colspan="6">No maintenance records found.</td></tr>';$('record-count').textContent=`${rows.length} of ${records.length} records · ${storageOK?'Stored locally in this browser':'Session only — local storage unavailable'}`;}
$('search').addEventListener('input',renderRecords);$('component-filter').addEventListener('change',renderRecords);let editing=null,deleteId=null;
function openRecord(id=null){editing=id;const r=records.find(r=>r.id===id);$('dialog-title').textContent=r?'Edit maintenance record':'Add maintenance record';$('rec-date').value=r?.date||today();$('rec-component').value=r?.component||'Pump';$('rec-action').value=r?.action||'';$('rec-tech').value=r?.technician||'';$('rec-status').value=r?.status||'Completed';$('rec-notes').value=r?.notes||'';$('record-dialog').showModal();}
$('add-record').addEventListener('click',()=>openRecord());['close-dialog','cancel-record'].forEach(id=>$(id).addEventListener('click',()=>$('record-dialog').close()));$('record-form').addEventListener('submit',e=>{e.preventDefault();const action=$('rec-action').value.trim();if(!action){$('rec-action').setCustomValidity('Enter a maintenance activity');$('rec-action').reportValidity();return;}const r={id:editing||(globalThis.crypto?.randomUUID?.()??'record-'+Date.now()+'-'+Math.random().toString(36).slice(2)),date:$('rec-date').value,component:$('rec-component').value,action,technician:$('rec-tech').value.trim(),status:$('rec-status').value,notes:$('rec-notes').value.trim()};if(editing)records=records.map(x=>x.id===editing?r:x);else records.unshift(r);persist();$('record-dialog').close();renderRecords();toast(storageOK?'Maintenance record saved':'Saved for this session only');});$('rec-action').addEventListener('input',()=>$('rec-action').setCustomValidity(''));
$('record-rows').addEventListener('click',e=>{const edit=e.target.closest('[data-edit]'),del=e.target.closest('[data-delete]');if(edit)openRecord(edit.dataset.edit);if(del){deleteId=del.dataset.delete;$('delete-dialog').showModal();}});$('cancel-delete').addEventListener('click',()=>$('delete-dialog').close());$('confirm-delete').addEventListener('click',()=>{records=records.filter(x=>x.id!==deleteId);persist();$('delete-dialog').close();renderRecords();toast('Maintenance record removed');});
$('export').addEventListener('click',()=>{const csvCell=v=>'"'+String(v??'').replace(/^[=+\-@\t\r]/,"'$&").replace(/"/g,'""')+'"';const csv=[['Date','Component','Activity','Technician','Status','Notes'],...records.map(r=>[r.date,r.component,r.action,r.technician,r.status,r.notes])].map(r=>r.map(csvCell).join(',')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='HICORE-maintenance.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
render();pollLatest();tickHistory();tickPredictions();setInterval(()=>tickHistory(),HISTORY_MS);setInterval(()=>tickPredictions(),PREDICTION_MS);
