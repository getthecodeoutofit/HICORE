'use strict';
const CONFIG=window.HICORE_CONFIG;
const POLL_MS=Math.max(250,Number(CONFIG.intervalMs)||500);
const HISTORY_MS=5000, PREDICTION_MS=5000, RETENTION_MS=300000;
// Diagnostics for the selected machine; inspect window.HICORE_DEBUG in the console.
window.HICORE_DEBUG={build:"graph5m2",pollMs:POLL_MS, latest:null};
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
// Display-only trend settings. Never change readings sent to the ML model.
let chartWindowSeconds=300, showTrend=true;
const scaleCache=new Map();
const minSpans={oil_temperature_c:10,oil_flow_lpm:50,oil_level_pct:10,pump_vibration_rms_mm_s:2,dust_contamination_particles_ge_4um_per_ml:1000,filter_inlet_pressure_bar_g:.5,filter_outlet_pressure_bar_g:.5,pump_inlet_pressure_bar_g:.3,pump_outlet_pressure_bar_g:50,filter_drop_bar:.5,pump_rise_bar:50};
function niceStep(v){const power=10**Math.floor(Math.log10(v));const q=v/power;return (q<=1?1:q<=2?2:q<=2.5?2.5:q<=5?5:10)*power;}
function axisBounds(values,key,fixed=false){
 if(fixed)return [0,100];
 const min=Math.min(...values),max=Math.max(...values),mid=(min+max)/2;
 const span=Math.max((max-min)*1.20,minSpans[key]||.1);
 const step=niceStep(span/4);
 let lo=Math.floor((mid-span/2)/step)*step,hi=Math.ceil((mid+span/2)/step)*step;
 if(key!=='pump_inlet_pressure_bar_g'&&min>=0&&lo<0)lo=0;
 const previous=scaleCache.get(key);
 if(previous){lo=Math.min(lo,previous[0]);hi=Math.max(hi,previous[1]);}
 if(hi<=lo)hi=lo+step;
 scaleCache.set(key,[lo,hi]);return [lo,hi];
}
function gapLimit(data){const gaps=data.slice(1).map((x,i)=>x.t-data[i].t).filter(x=>x>0).sort((a,b)=>a-b);return Math.max(10000,Math.min(30000,gaps.length>=3?3*gaps[Math.floor((gaps.length-1)/2)]:10000));}
function chart(rows, series, fixed=false, options={}){
 const ordered=rows.map(r=>({r,t:Date.parse(r.timestamp)})).filter(x=>Number.isFinite(x.t)).sort((a,b)=>a.t-b.t);
 const end=ordered.at(-1)?.t;
 const start=end-chartWindowSeconds*1000;
 const data=ordered.filter(x=>x.t>=start&&x.t<=end);
 const vals=data.flatMap(({r})=>series.map(s=>s.value(r)).filter(Number.isFinite));
 if(!vals.length)return '<div class="chart-empty"><strong>No samples yet</strong><span>Waiting for readings from AWS.</span></div>';
 const W=1000,H=295,L=76,R=30,T=18,B=49;
 const gap=fixed?150000:gapLimit(data);
 const [lo,hi]=axisBounds(vals,options.key||'model',fixed);
 const X=t=>L+(t-start)/(end-start)*(W-L-R),Y=v=>T+(hi-v)/(hi-lo)*(H-T-B);
 const decimals=fixed?0:Math.max(0,Math.min(4,Math.ceil(-Math.log10((hi-lo)/4))+1));
 const axisLabel=v=>Number(v.toFixed(decimals)).toLocaleString(undefined,{maximumFractionDigits:decimals});
 const clock=t=>new Date(t).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
 const trend=!fixed&&showTrend&&series.length===1;
 let out=`<div class="time-chart-scroll" tabindex="0" role="region" aria-label="Scrollable time series chart"><svg class="chart enhanced-chart wide-time-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(options.key||'Model scores')} historical readings">`;
 for(let i=0;i<5;i++){const v=lo+(hi-lo)*i/4,y=Y(v);out+=`<line x1="${L}" x2="${W-R}" y1="${y}" y2="${y}" stroke="#e4e9ec"/><text x="${L-9}" y="${y+4}" text-anchor="end" class="axis-label">${esc(axisLabel(v))}</text>`;}
 const tickCount=11;
 for(let i=0;i<tickCount;i++){const t=start+(end-start)*i/(tickCount-1),x=X(t);out+=`<line x1="${x}" x2="${x}" y1="${T}" y2="${H-B}" stroke="#e7ecee" stroke-dasharray="3 4"/><text x="${x}" y="${H-25}" text-anchor="${i===0?'start':i===tickCount-1?'end':'middle'}" class="axis-label">${esc(clock(t))}</text>`;}
 out+=`<text x="${(L+W-R)/2}" y="${H-6}" text-anchor="middle" class="axis-caption">Local time · ${chartWindowSeconds/60}-minute window ending at latest record</text>`;
 let trendCount=0;
 for(const s of series){
  let raw='',smooth='',prev=null,window=[],trendOpen=false,points='',meanPoints='';
  for(const {r,t} of data){const v=s.value(r);if(!Number.isFinite(v)){prev=null;window=[];trendOpen=false;continue;}
   const contiguous=prev!==null&&t-prev<=gap;
   if(!contiguous){window=[];trendOpen=false;}
   const x=X(t).toFixed(2),y=Y(v).toFixed(2);
   raw+=`${contiguous?'L':'M'}${x} ${y} `;
   points+=`<circle cx="${x}" cy="${y}" r="${data.length<12?3.5:data.length>120?1.65:2.4}" fill="${s.color}" fill-opacity="${trend?.65:.9}"><title>${esc(s.name)}: ${esc(String(v))}${options.unit?' '+esc(options.unit):fixed?'%':''} · ${esc(clock(t))}</title></circle>`;
   window.push(v);if(window.length>5)window.shift();
   if(trend&&window.length>=3){const mean=window.reduce((a,b)=>a+b,0)/window.length;smooth+=`${trendOpen?'L':'M'}${x} ${Y(mean).toFixed(2)} `;trendOpen=true;trendCount++;meanPoints+=`<circle cx="${x}" cy="${Y(mean).toFixed(2)}" r="1.6" fill="${s.color}"><title>Rolling mean: ${esc(String(Number(mean.toPrecision(6))))}</title></circle>`;}
   prev=t;
  }
  out+=`<path d="${raw}" fill="none" stroke="${s.color}" stroke-opacity="${trend?.33:.85}" stroke-width="${trend?1.15:2}" stroke-linejoin="round"/>`;
  if(smooth)out+=`<path d="${smooth}" fill="none" stroke="${s.color}" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/>`;
  out+=points+meanPoints;
 }
 out+='</svg></div><div class="legend chart-legend">'+series.map(s=>`<span><i class="sample-mark" style="background:${s.color}"></i>${esc(s.name)}${fixed?'':' · raw'}</span>`).join('')+(trend&&trendCount?'<span><i></i>5-sample rolling mean (min. 3)</span>':'')+'</div>';
 const samples=data.filter(({r})=>series.some(s=>Number.isFinite(s.value(r)))).length;
 const validTimes=data.filter(({r})=>series.some(s=>Number.isFinite(s.value(r)))).map(x=>x.t);
 const span=(validTimes.at(-1)-validTimes[0])/1000;
 const spanText=span>=60?`${Math.floor(span/60)}m ${Math.floor(span%60)}s`:`${Math.round(span)}s`;
 const stats=series.length===1&&!fixed?`<div class="chart-summary"><span>Minimum <strong>${esc(axisLabel(Math.min(...vals)))}</strong></span><span>Mean <strong>${esc(axisLabel(vals.reduce((a,b)=>a+b,0)/vals.length))}</strong></span><span>Maximum <strong>${esc(axisLabel(Math.max(...vals)))}</strong></span><span>Data span <strong>${spanText}</strong></span></div>`:'';
 return out+stats+`<div class="chart-meta"><span>${samples} actual sample${samples===1?'':'s'} · ${spanText} observed · ${fixed?'0–100% scale':'stable display scale'}</span><span>${samples<11?'Collecting more readings — blank time is unobserved':trend?'Raw points retained · trend is display only':'Raw data only'}</span></div>`;
}
const single=(key,name)=>chart(history,[{name,color:'#176b70',value:r=>r[key]}],false,{key,unit:fields.find(f=>f[0]===key)?.[2]||''});
function spark(key){const data=history.slice(-18).map(r=>({t:Date.parse(r.timestamp),v:r[key]}));const valid=data.filter(x=>Number.isFinite(x.v)&&Number.isFinite(x.t));if(!valid.length)return '—';const [lo,hi]=axisBounds(valid.map(x=>x.v),key);const start=Math.min(valid[0].t,valid.at(-1).t-30000),end=valid.at(-1).t,gap=gapLimit(valid);const X=t=>2+(t-start)/(end-start)*81,Y=v=>25-(v-lo)/(hi-lo)*22;let path='',prev=null;for(const x of data){if(!Number.isFinite(x.v)||!Number.isFinite(x.t)){prev=null;continue;}path+=`${prev!==null&&x.t-prev<=gap?'L':'M'}${X(x.t)} ${Y(x.v)} `;prev=x.t;}const last=valid.at(-1);return `<svg class="spark" viewBox="0 0 85 28" role="img" aria-label="Recent raw trend on stable scale"><path d="${path}" fill="none" stroke="#176b70" stroke-width="1.5"/><circle cx="${X(last.t)}" cy="${Y(last.v)}" r="2" fill="#176b70"/></svg>`;}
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
function renderContent(){const d=latest();$('chart-tools').hidden=activePage==='maintenance';$('trend-mode').disabled=activePage==='predictions';$('live-samples').textContent=String(history.length);$('live-seq').textContent=d?.seq??'—';$('live-source').textContent=!d?'—':machine==='mvp-01'?'Hybrid MVP':'CSV replay';$('live-quality').textContent=!d?'—':d.data_quality==='basic_validation_passed'?'Basic checks passed':'Check data';$('machine-label').textContent=machine.toUpperCase();document.querySelectorAll('[data-stamp]').forEach(e=>e.textContent=d?`Reading ${timeLabel(d.timestamp)}${stale(d)?' · stale':''}`:'Awaiting telemetry');$('scenario-note').textContent=telemetryError||`AWS telemetry · Checks every ${POLL_MS/1000}s · API ${window.HICORE_DEBUG.latest?.machine===machine?window.HICORE_DEBUG.latest.apiLatencyMs+' ms':'—'}`;if(activePage==='overview')renderOverview();if(activePage==='parameters'){renderParameters();renderSensorChart();}if(activePage==='predictions')renderPredictions();syncLive();}
// Preserve chart scroll position during live updates on narrow screens.
function render(){
 const ids=['chart-flow','chart-dp','sensor-detail-chart','forecasts'];
 const saved=new Map(ids.map(id=>[id,Array.from($(id).querySelectorAll('.time-chart-scroll')).map(el=>({left:el.scrollLeft,atEnd:el.scrollWidth-el.clientWidth-el.scrollLeft<5,focused:document.activeElement===el}))]));
 renderContent();
 for(const id of ids){
  Array.from($(id).querySelectorAll('.time-chart-scroll')).forEach((el,i)=>{
   const old=saved.get(id)[i];
   if(!el.clientWidth)return;
   if(!old||old.atEnd)el.scrollLeft=el.scrollWidth-el.clientWidth;
   else el.scrollLeft=old.left;
   if(old?.focused)el.focus({preventScroll:true});
  });
 }
}
let previousRenderKey=null;
function renderIfChanged(){
 const d=latest();
 const key=JSON.stringify([generation,activePage,running,telemetryError,predictionError,stale(d),Math.floor((window.HICORE_DEBUG.latest?.apiLatencyMs||0)/100),history.map(r=>r.timestamp),predictions.map(r=>[r.timestamp,r.prediction_timestamp])]);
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
 const previous=latest();const all=sorted([...unique.values()],id).filter(r=>Date.parse(r.timestamp)>=Date.now()-RETENTION_MS && (r.expires_at==null || Number(r.expires_at)*1000>Date.now())), last=all.at(-1);if(previous?.run_id!==last?.run_id)scaleCache.clear();
 // Keep current CSV session only; don't connect unrelated runs.
 history=(last?.run_id?all.filter(r=>r.run_id===last.run_id):all).slice(-300);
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
},e=>{mergeHistory([],machine);telemetryError=e.status===404?'No telemetry in the last 5 minutes':'Telemetry unavailable: '+e.message;});}
function tickHistory(force=false){return runJob('history',force,async(id,g)=>{
 const rows=await get(`/machines/${id}/history`);
 if(g!==generation)return;
 mergeHistory(rows,id);
},e=>{console.warn('History refresh:',e.message);});}
function tickPredictions(force=false){return runJob('predictions',force,async(id,g)=>{
 const rows=await get(`/machines/${id}/predictions`);
 if(g!==generation)return;
 const all=sorted(rows,id);const run=latest()?.run_id;predictions=run?all.filter(r=>!r.run_id||r.run_id===run):all;predictionError='';
},e=>{predictionError='Predictions unavailable: '+e.message;});}
function refreshAll(force=false){tick(force);tickHistory(force);tickPredictions(force);}
// Schedule the next request after completion; no overlapping latest requests.
async function pollLatest(){const started=performance.now();await tick();setTimeout(pollLatest,Math.max(50,POLL_MS-(performance.now()-started)));}
document.querySelectorAll('[data-page],[data-go]').forEach(b=>b.addEventListener('click',()=>setPage(b.dataset.page||b.dataset.go)));
$('scenario').addEventListener('change',e=>{machine=e.target.value;generation++;scaleCache.clear();history=[];predictions=[];telemetryError='';predictionError='';render();refreshAll(true);});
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
function renderSensorChart(){const key=$('sensor-chart-select').value;const f=fields.find(x=>x[0]===key);if(f)$('sensor-detail-chart').innerHTML=single(key,f[1]);}
$('sensor-chart-select').innerHTML=fields.map(f=>`<option value="${esc(f[0])}">${esc(f[1])} (${esc(f[2])})</option>`).join('');
$('sensor-chart-select').value='oil_flow_lpm';
$('sensor-chart-select').addEventListener('change',renderSensorChart);
$('chart-window').addEventListener('change',e=>{chartWindowSeconds=Number(e.target.value);render();});
$('trend-mode').addEventListener('change',e=>{showTrend=e.target.value==='trend';render();});
$('reset-scale').addEventListener('click',()=>{scaleCache.clear();render();});
render();pollLatest();tickHistory();tickPredictions();setInterval(()=>tickHistory(),HISTORY_MS);setInterval(()=>tickPredictions(),PREDICTION_MS);
