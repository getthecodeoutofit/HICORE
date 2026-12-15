'use strict';
const $=id=>document.getElementById(id), keys=['pump','filter','oil'], names=['Pump','Filter','Oil'];
const state={inspection:['Inspect','#aa3324','#ffede9'],warning:['Plan service','#995301','#fff2d9'],uncertain:['Watch','#395c99','#edf2ff'],normal:['Normal','#00735f','#e4f6ef'],offline:['Waiting','#626f79','#edf2f2']};
const ids=['sim-01','sim-02','sim-03','mvp-01'], query=new URLSearchParams(location.search);
let demo=location.protocol==='file:'||query.get('preview')==='1', paused=false, alerts=false, selected=0, pick='', count=6, step=8, cloud=[], busy=false, last='', reviews=[], ack={}, expanded=new Set();
const local=location.protocol==='file:';
const role=$('role'),site=$('site'),source=$('source'),path=location.pathname.split('/').pop();
role.value=({'driver.html':'driver','mechanic.html':'mechanic','developer.html':'developer'})[path]||'owner';
const route=location.hash.slice(1).split('/');
selected=Math.max(0,ids.indexOf(route[1]||query.get('machine')));
if(keys.includes(route[2]))pick=route[2];
if(local)source.hidden=true;
let group='all', autoSelect=!route[1]&&!query.has('machine');
const inGroup=(m,g)=>g==='all'||(g==='plan'?['warning','uncertain'].includes(m.status):m.status===g);
const urgency=m=>Object.keys(state).indexOf(m.status);

try{
 let saved=JSON.parse(localStorage.getItem('hicore-fleet-v12')||'{}');
 
 if(Array.isArray(saved.reviews))reviews=saved.reviews;
 ack=saved.ack||{};
}catch{}
function save(){try{localStorage.setItem('hicore-fleet-v12',JSON.stringify({count,reviews,ack}))}catch{}}
const esc=x=>String(x??'').replace(/[&<>"']/g,a=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[a]));
const num=(x,n=0)=>Number.isFinite(x)?x.toFixed(n):'—';
const style=s=>'style="--tone:'+state[s][1]+';--tint:'+state[s][2]+'"';
const tag=s=>'<span class="badge" '+style(s)+'>'+state[s][0]+'</span>';
const title=i=>'Machine '+(i+1), area=i=>[0,2,4].includes(i)?'Palakkad':'Kochi';
const empty=()=>({status:'offline',score:null,h:null});
const current=i=>demo?replay[i][step]:cloud[i]||empty();
function normalize(m){
 if(m?.status==='COLLECTING')return {...empty(),message:'Collecting readings · '+num(m.sample_count)+' / 21'};
 if(m?.status!=='SUCCESS'||!m.components||!Number.isFinite(m.health_index))return empty();
 let a={h:m.operating_hours,score:m.health_index,status:m.overall,sensor:m.latest,raw:m};
 for(const k of keys){
  let t=m.components[k];
  if(!t||!Object.hasOwn(state,t.status)||!Number.isFinite(t.health_index))return empty();
  a[k]={drivers:(t.model_drivers||[]).slice(0,2).map(d=>d.label),score:t.health_index,status:t.status,hours:t.estimated_hours_remaining,range:t.estimated_range_h,risk:t.risk_by_horizon,limit:t.reference_limit_reached};
 }
 if(!Object.hasOwn(state,a.status)||!a.sensor)return empty();
 return a;
}
async function refresh(){
 if(demo||busy)return;
 busy=true;
 try{cloud=await Promise.all(ids.map(async id=>{
  try{
   const r=await fetch('/api/data?kind=forecast&machine='+id,{cache:'no-store',signal:AbortSignal.timeout(15000)});
   if(!r.ok)return {...empty(),message:'Connection unavailable. Try Refresh.'};
   const m=await r.json();
   if(m.machine_id!==id||m.simulation_only!==true)return empty();
   return normalize(m);
  }catch{return {...empty(),message:'Connection unavailable. Try Refresh.'}}
 }));last=new Date().toLocaleTimeString()}finally{busy=false;render()}
}
const priority=m=>keys.slice().sort((a,b)=>Object.keys(state).indexOf(m[a].status)-Object.keys(state).indexOf(m[b].status)||m[a].score-m[b].score)[0];

function pending(i,m){return flagged(m).some(k=>!ack[keyFor(i,m,k)])}
function chart(rows){
 if(rows.length<2)return '';
 const y=v=>112-v*.99, x=i=>38+510*(rows[i].h-rows[0].h)/Math.max(.01,rows.at(-1).h-rows[0].h);
 const pts=rows.map((r,i)=>x(i).toFixed(1)+','+y(r.score).toFixed(1)).join(' ');
 const change=rows.at(-1).score-rows[0].score;
 return '<div class="chart"><div class="row"><h3>Health trend</h3><small>'+(change>0?'+':'')+num(change,1)+' points in '+num(rows.at(-1).h-rows[0].h,1)+' h</small></div><svg viewBox="0 0 564 143" role="img" aria-label="Health score by operating hour"><defs><linearGradient id="fade" x2="0" y2="1"><stop stop-color="#159a86" stop-opacity=".22"/><stop offset="1" stop-color="#159a86" stop-opacity=".01"/></linearGradient></defs>'+
 [100,50,0].map(v=>'<path d="M38 '+y(v)+'H548" stroke="#dfe8e9" stroke-dasharray="4 4"/><text x="1" y="'+(y(v)+4)+'" fill="#58747c" font-size="13">'+v+'</text>').join('')+
 '<polygon points="38,112 '+pts+' 548,112" fill="url(#fade)"/><polyline points="'+pts+'" stroke="#008374" fill="none" stroke-linejoin="round" stroke-width="3"/><circle cx="548" cy="'+y(rows.at(-1).score)+'" r="5" fill="#008374"/><g fill="#58747c" font-size="13"><text x="38" y="137">'+num(rows[0].h,1)+' h</text><text x="548" y="137" text-anchor="end">'+num(rows.at(-1).h,1)+' h</text></g></svg></div>';
}
function readings(s){
 return [['Case drain',s.pump_case_drain_flow_lpm,'L/min'],['Delivery',s.oil_flow_lpm,'L/min'],['Vibration',s.pump_vibration_rms_mm_s,'mm/s'],['Pressure drop',s.filter_inlet_pressure_bar_g-s.filter_outlet_pressure_bar_g,'bar'],['Inlet',s.filter_inlet_pressure_bar_g,'bar'],['Outlet',s.filter_outlet_pressure_bar_g,'bar'],['Particles ≥4 μm',s.dust_contamination_particles_ge_4um_per_ml,'/mL'],['Oil temperature',s.oil_temperature_c,'°C'],['Oil level',s.oil_level_pct,'%'],['Pump inlet',s.pump_inlet_pressure_bar_g,'bar'],['Pump outlet',s.pump_outlet_pressure_bar_g,'bar']];
}
function detail(id,label,body){return '<details id="'+id+'" '+(expanded.has(id)?'open':'')+'><summary>'+label+'</summary>'+body+'</details>'}
const faults={pump:'Pump wear',filter:'Filter restriction',oil:'Oil contamination or overheating'};
const effects={
 pump:'Internal leakage could reduce pump output and slow boom or bucket movement.',
 filter:'A more restricted filter could raise pressure drop and trigger bypass if fitted.',
 oil:'Excess particles or heat could accelerate wear in the pump and valves.'
};
function nextFault(k,c){
 if(c.status==='normal')return 'Low '+k+' service risk over the next 100 h';
 if(c.status==='uncertain')return 'Watch for '+faults[k].toLowerCase();
 if(c.status==='inspection'&&c.limit)return faults[k]+' may already require service';
 return {pump:'Pump wear may reduce hydraulic flow',filter:'The filter may become too restricted',oil:'Oil may become too dirty or too hot'}[k];
}
function panel(i,m){
 let header='<div class="row"><div><h2>'+title(i)+'</h2><small>'+area(i)+' · '+num(m.h,1)+' h</small></div>'+tag(m.status)+'</div>';
 if(m.status==='offline')return header+'<p class="empty">'+esc(m.message||'Waiting for readings…')+'</p>';
 const k=(role.value==='driver'?'':pick)||priority(m),j=keys.indexOf(k),c=m[k], sensor=readings(m.sensor),values=sensor.slice(j*3,j*3+3);
 const problem=nextFault(k,c);
 const effect=c.status==='normal'?'':effects[k];
 const others=keys.filter(x=>x!==k&&['inspection','warning'].includes(m[x].status))
 .sort((a,b)=>urgency(m[a])-urgency(m[b])||m[a].hours-m[b].hours)
 .map(x=>faults[x]+' · '+(m[x].status==='inspection'?'inspect now':Number.isFinite(m[x].hours)&&m[x].hours>0?'check in ≈ '+num(m[x].hours)+' h':'plan a check'));
 const action=c.status==='normal'?'Continue scheduled checks.':['Compare drain and delivery at equal load.','Verify filter pressure drop and indicator.','Check cooling and sample the oil.'][j];
 const due=c.status==='warning'&&Number.isFinite(c.hours)&&c.hours>0&&!c.limit;
 let when=due?(c.hours<1?'<1 h':'≈ '+num(c.hours)+' h'):c.status==='inspection'?'Inspect now':c.status==='normal'?'Routine checks':'Monitor trend';
 let interval=due&&Array.isArray(c.range)?'Range '+Math.floor(c.range[0])+'–'+Math.ceil(c.range[1])+' h · Meter ≈ '+num(m.h+c.hours)+' h':'';
 let tabs='<div class="tabs">'+keys.map((a,b)=>'<button data-pick="'+a+'" class="'+(a===k?'active':'')+'" '+style(m[a].status)+'>'+names[b]+'<strong>'+num(m[a].score)+'</strong><div class="track"><div style="width:'+num(m[a].score)+'%"></div></div><span class="dot">'+state[m[a].status][0]+'</span></button>').join('')+'</div>';
 const driver=role.value==='driver';
 if(!demo&&m.raw?.generated_at){
  const stamp=new Date(m.raw.generated_at);
  if(Number.isFinite(stamp.getTime()))header+='<small>Forecast updated '+stamp.toLocaleTimeString()+'</small>';
 }
 let outlook='<div class="outlook"><div class="row"><div class="prediction"><small>'+(c.limit?'Current risk':'What could go wrong')+'</small><h3>'+problem+'</h3></div><div class="right"><small>'+(due?(j===2?'Oil check in':'Service in'):'Next step')+'</small><b>'+when+'</b><small>'+interval+'</small></div></div>'+(effect?'<p class="effect"><strong>Possible impact</strong> · '+effect+'</p>':'')+'<div class="action"><strong>Action</strong> · '+(driver?(m.status==='normal'?'Complete your pre-start checks.':'Notify your supervisor. Follow site procedures.'):action)+'</div>'+(others.length?'<div class="also"><small>Other risks</small>'+others.join('<br>')+'</div>':'')+'</div>';
 const voiceRows=timeline(i,m),first=voiceRows[0];
 const voice=first&&m.h>first.h&&Number.isFinite(first[k]?.score)?'<small class="voice">My '+k+' health '+(first[k].score>c.score?'fell from ':first[k].score<c.score?'rose from ':'held at ')+num(first[k].score,1)+(first[k].score!==c.score?' to '+num(c.score,1):'')+' over '+num(m.h-first.h,1)+' operating hours.</small>':'';
 outlook=outlook.replace('<div class="action">',voice+'<div class="action">');
 const links='<div class="controls">'+openButton(i,k,'intelligence','Why')+openButton(i,k,'history','History')+openButton(i,k,'predictions','Predictions')+'</div>';
 if(driver)return header+outlook+links;
 let rows=demo?replay[i].slice(0,step+1).map(a=>({h:a.h,score:a[k].score})):(m.raw.forecast_history||[]).map(a=>({h:a.operating_hours,score:a[k+'_health']})).filter(a=>Number.isFinite(a.h)&&Number.isFinite(a.score));
 const previous=demo?replay[i][step-1]?.sensor:m.raw?.history?.at(-6);
 const past=previous?readings(previous):[];
 const elapsed=demo?m.h-replay[i][step-1]?.h:m.h-previous?.operating_hours;
 let info='<div class="readings">'+values.map(([n,v,u],index)=>{
  const delta=v-past[j*3+index]?.[1],dp=u==='/mL'?0:2;
  return '<div><small>'+n+'</small><b>'+num(v,dp)+' '+u+'</b>'+(Number.isFinite(delta)&&elapsed>0?'<small class="delta">'+(delta>0?'+':'')+num(delta,dp)+' in '+num(elapsed,2)+' h</small>':'')+'</div>'
 }).join('')+'</div>';
 const why=['Higher case drain with lower delivery at comparable load can indicate leakage.','The model adjusts the pressure drop for flow and temperature.','Particle count, heat and level indicate cleanliness and thermal risk. Chemical oil life requires testing.'][j];
 const factors=c.status!=='normal'&&c.drivers?.length?'<p><b>Top risk factors</b> · '+c.drivers.map(esc).join(' · ')+'</p>':'';
 let learn=detail('basis','Why this forecast?', factors+'<p>'+why+'</p><p>Machine health uses the lowest component score. Each score estimates remaining condition from 21 readings. It is not a failure probability.</p><p>Estimated risk of reaching the service limit</p><div class="row">'+[10,25,50,100].map(n=>'<div><small>'+n+' h</small>'+num(c.risk?.[n]*100)+'%</div>').join('')+'</div><p>Estimates can change with use. Follow inspection alerts first.</p>');
 let list=detail('sensors','Sensor readings',sensor.map(([n,v,u])=>'<div class="row"><span>'+n+'</span><b>'+num(v,2)+' '+u+'</b></div>').join(''));
 let notes=detail('notes','Inspection history · '+reviews.filter(r=>r.machine===i&&r.demo===demo&&(r.run||'')===(m.raw?.run_id||'')).length,'<div class="feedback"><button data-verdict="Confirmed">Fault confirmed</button><button data-verdict="Clear">No fault found</button><button id="export">Export history</button></div>'+reviews.filter(r=>r.machine===i&&r.demo===demo&&(r.run||'')===(m.raw?.run_id||'')).slice(-6).reverse().map(r=>'<p>'+esc(r.component)+' · '+esc(r.result)+' · '+num(r.meter,1)+' h</p>').join(''));
 const prior=reviews.filter(r=>r.demo===demo&&r.component===k&&r.forecast?.status===c.status&&Math.abs(r.forecast.score-c.score)<=10);
 if(prior.length){
  const confirmed=prior.filter(r=>r.result==='Confirmed').length;
  learn+=detail('similar','Similar inspections · '+prior.length,'<p>'+confirmed+' confirmed, '+(prior.length-confirmed)+' clear. '+(prior.length>=5?'Smoothed confirmation rate '+num(100*(confirmed+1)/(prior.length+2))+'%. ':'')+'Same component and alert level, within 10 health points. Local feedback only.</p>');
 }
 let banner=m.raw?.regional_context?.find(r=>r.component===k);
 if(banner&&role.value==='developer')learn+=detail('peer','Similar site history','<p>'+esc(banner.message)+'</p>');
 let dev=role.value==='developer'?detail('json','Forecast data','<pre>'+esc(JSON.stringify(m.raw||m,null,2))+'</pre>'):'';
 let ackButton=c.status==='normal'?'':'<button id="ack">'+(!ack[keyFor(i,m,k)]?'Acknowledge '+names[j]+' alert':'Restore '+names[j]+' alert')+'</button>';
 const trend=chart(rows).replace('Health trend',names[j]+' health');
 return header+outlook+tabs+links+(role.value==='owner'?learn+detail('trend',names[j]+' readings & trend',info+trend):info+trend+learn+list)+notes+dev+ackButton;
}
const pages={fleet:'Fleet',sites:'Sites',alerts:'Alert Manager',predictions:'Predictions',history:'History',intelligence:'Intelligence',sensors:'Sensors'};
let view=Object.hasOwn(pages,route[0])?route[0]:route[2]==='context'?'intelligence':route[2]==='sensors'?'sensors':'fleet';
let severity='all', acknowledged=false, sound,notify=false,priorAlerts, archive=[],eventsLog=[],signal=0;
try{const d=JSON.parse(localStorage.getItem('hicore-history')||'{}');archive=d.archive||[];eventsLog=d.eventsLog||[]}catch{}
function persist(){try{localStorage.setItem('hicore-history',JSON.stringify({archive,eventsLog}))}catch{}}
const valid=m=>m&&m.status!=='offline';
const keyFor=(i,m,k)=>[demo?'demo':'cloud',i,m.raw?.run_id||'',k,m[k].status].join('-');
const flagged=m=>valid(m)?keys.filter(k=>m[k].status!=='normal').sort((a,b)=>urgency(m[a])-urgency(m[b])):[];
function queue(){
 return Array.from({length:demo?6:4},(_,i)=>i).flatMap(i=>{
  const m=current(i);return flagged(m).map(k=>({i,m,k,c:m[k],key:keyFor(i,m,k)}))
 }).sort((a,b)=>urgency(a.c)-urgency(b.c)||a.c.score-b.c.score);
}
function recordEvent(x,action){
 eventsLog.unshift({demo,i:x.i,k:x.k,h:x.m.h,action,time:new Date().toISOString()});eventsLog.length=Math.min(500,eventsLog.length)
}
function track(q){
 if(!demo)cloud.forEach((m,i)=>{
  if(!valid(m)||!m.raw?.generated_at||archive.some(r=>r.i===i&&r.date===m.raw.generated_at))return;
  archive.unshift({i,date:m.raw.generated_at,run:m.raw.run_id,h:m.h,score:m.score,...Object.fromEntries(keys.map(k=>[k,{score:m[k].score,status:m[k].status,hours:m[k].hours}]))});archive.length=Math.min(480,archive.length);persist()
 });
 const now=new Set(q.map(x=>x.key));
 if(priorAlerts){
  for(const x of priorAlerts.values())if(valid(current(x.i))&&!now.has(x.key)){delete ack[x.key];save()}
  for(const x of q)if(!priorAlerts.has(x.key)&&!ack[x.key]){
   recordEvent(x,state[x.c.status][0]);persist();
   if(x.c.status==='uncertain')continue;
   try{
    if(sound?.state==='running'){const o=sound.createOscillator(),g=sound.createGain();g.gain.value=.05;o.connect(g);g.connect(sound.destination);o.start();o.stop(sound.currentTime+.18)}
    if(notify&&Notification.permission==='granted')new Notification(title(x.i)+' · '+state[x.c.status][0],{body:nextFault(x.k,x.c)})
   }catch{}
  }
 }
 priorAlerts=new Map(q.map(x=>[x.key,x]));
}
const openButton=(i,k='',page='fleet',label='Open machine')=>'<button data-open="'+i+'" data-part="'+k+'" data-page="'+page+'">'+label+' →</button>';
const timing=c=>c.status==='inspection'?'Inspect now':c.status==='warning'&&c.hours>0?'Check in ≈ '+num(c.hours)+' h':c.status==='normal'?'Routine checks':'Timing uncertain';
const sub=(label,body)=>'<section class="block"><h3>'+label+'</h3>'+body+'</section>';
function alertPage(q){
 const rows=q.filter(x=>!!ack[x.key]===acknowledged&&(severity==='all'||severity===x.c.status));
 return '<div class="controls"><select id="severity" aria-label="Alert priority">'+['all','inspection','warning','uncertain'].map(s=>'<option value="'+s+'" '+(s===severity?'selected':'')+'>'+(s==='all'?'All priorities':state[s][0])+'</option>').join('')+'</select><button id="toggleAck">'+(acknowledged?'View active':'View acknowledged')+'</button><button id="bulk" '+(!rows.length?'disabled':'')+'>'+(acknowledged?'Restore':'Acknowledge')+' shown ('+rows.length+')</button></div>'+
 '<div class="controls"><button id="sound">Sound · '+(sound?.state==='running'?'On':'Off')+'</button><button id="notify">Browser alerts · '+(notify?'On':'Off')+'</button><small id="notice" role="status"></small></div>'+
 (rows.map(x=>'<section class="block row"><div>'+tag(x.c.status)+'<h3>'+title(x.i)+' · '+names[keys.indexOf(x.k)]+'</h3><p>'+nextFault(x.k,x.c)+'</p><small>'+area(x.i)+' · '+timing(x.c)+'</small></div><div class="controls">'+openButton(x.i,x.k,'intelligence','Evidence')+'<button data-handle="'+q.indexOf(x)+'">'+(acknowledged?'Restore':'Acknowledge')+'</button></div></section>').join('')||'<p class="empty">No matching alerts.</p>');
}
function sitesPage(all){
 return '<div class="regions">'+['Palakkad','Kochi'].map(place=>{
  const members=all.map((m,i)=>i).filter(i=>area(i)===place), online=members.filter(i=>valid(all[i]));
  const shared=keys.map(k=>[k,online.filter(i=>flagged(all[i]).includes(k))]).filter(([,v])=>v.length>1);
  return '<div><h2>'+place+'</h2><small>'+online.length+' of '+members.length+' reporting</small>'+sub('Shared patterns',shared.map(([k,v])=>'<p>'+faults[k]+' risk · '+v.map(title).join(', ')+'</p>').join('')||'<p>No shared alerts detected.</p>')+members.map(i=>'<div class="block row">'+openButton(i,'','intelligence',title(i)) +tag(all[i].status)+'</div>').join('')+'</div>'
 }).join('')+'</div><small>Shared alerts alone cannot establish a site cause.</small>'
}
function timeline(i,m){
 if(demo)return replay[i].slice(0,step+1);
 const rows=archive.filter(r=>r.i===i&&(!valid(m)||r.run===m.raw.run_id)).reverse();
 for(const r of m.raw?.forecast_history||[])if(!rows.some(x=>x.h===r.operating_hours))rows.push({h:r.operating_hours,score:r.health_index,...Object.fromEntries(keys.map(k=>[k,{score:r[k+'_health']}]))});
 return rows.sort((a,b)=>a.h-b.h)
}
const localDate=t=>esc(new Date(t).toLocaleString());
function historyPage(i,m,k){
 const rows=timeline(i,m), inspections=reviews.filter(r=>r.machine===i&&r.demo===demo).reverse(), log=eventsLog.filter(r=>r.i===i&&r.demo===demo);
 const table=items=>'<div class="scroll"><table><thead><tr><th>Meter</th><th>Pump</th><th>Filter</th><th>Oil</th><th>Forecast</th></tr></thead><tbody>'+items.map(r=>'<tr><td>'+num(r.h,2)+' h'+(r.date?'<small>'+localDate(r.date)+'</small>':'')+'</td>'+keys.map(x=>'<td>'+num(r[x].score,1)+'</td>').join('')+'<td>'+keys.filter(x=>r[x].status&&r[x].status!=='normal').map(x=>names[keys.indexOf(x)]+' · '+timing(r[x])).join('<br>')+(keys.every(x=>r[x].status==='normal')?'Normal':!r.pump.status?'—':'')+'</td></tr>').join('')+'</tbody></table></div>';
 const old=demo||!valid(m)?[]:archive.filter(r=>r.i===i&&r.run!==m.raw.run_id);
 return (rows.length?chart(rows.map(r=>({h:r.h,score:r[k].score}))).replace('Health trend',names[keys.indexOf(k)]+' health')+sub('Past forecasts · '+rows.length,table(rows.slice().reverse())):'<p>No recorded forecasts yet.</p>')+
 (old.length?detail('old','Earlier runs · '+old.length,table(old)):'')+
 sub('Inspection history · '+inspections.length,inspections.map(r=>'<p>'+esc(r.component)+' · '+esc(r.result)+' · '+num(r.meter,1)+' h<small>'+localDate(r.time)+'</small></p>').join('')||'<p>No inspections recorded here.</p>')+
 sub('Alert activity',log.map(r=>'<p>'+esc(r.k)+' · '+esc(r.action)+' · '+num(r.h,1)+' h<small>'+localDate(r.time)+'</small></p>').join('')||'<p>No changes recorded here.</p>')+'<button id="export">Export inspections</button>';
}
function intelligence(i,m,k,all){
 const j=keys.indexOf(k),c=m[k],rows=timeline(i,m),start=rows[0],diff=c.score-start?.[k].score;
 const matches=(m.peers||m.raw?.regional_context||[]).filter(r=>r.component===k);
 const peers=all.map((a,n)=>n).filter(n=>n!==i&&area(n)===area(i)&&flagged(all[n]).includes(k));
 const records=reviews.filter(r=>r.demo===demo&&r.component===k&&r.forecast?.status===c.status&&Math.abs(r.forecast.score-c.score)<=10);
 const signalNow=readings(m.sensor)[3*j],before=demo?replay[i][Math.max(0,step-4)].sensor:m.raw?.history?.at(-21);
 const past=before&&readings(before)[3*j];
 const delta=rows.length>1&&Number.isFinite(diff)?'My '+k+' health '+(diff<0?'fell by ':diff>0?'rose by ':'held steady at ')+num(diff===0?c.score:Math.abs(diff),1)+' points over '+num(m.h-start.h,1)+' operating hours.':'I’m collecting a baseline for my '+k+'.';
 const impact=c.status==='normal'?'No elevated '+k+' service risk detected within 100 h.':effects[k];
 return '<div class="outlook"><small>'+title(i)+' · Condition update</small><h3>'+delta+'</h3><p class="effect">'+impact+'</p><div class="action">'+timing(c)+' · '+(c.status==='normal'?'Continue routine checks.':['Compare case drain at similar loads.','Verify the restriction indicator.','Check cooling and sample the oil.'][j])+'</div></div>'+
 sub('What changed','<p>'+signalNow[0]+' · '+(past&&before!==m.sensor?num(past[1],2)+' → ':'')+num(signalNow[1],2)+' '+signalNow[2]+'</p><small>'+['Compare case drain against pressure and oil temperature.','Compare pressure drop at similar flow and temperature.','Check particles alongside temperature and oil level.'][j]+'</small>'+(c.status!=='normal'&&c.drivers?.length?'<p>Risk factors · '+c.drivers.map(esc).join(' · ')+'</p>':''))+
 sub(area(i)+' · Regional context', (peers.length?'<p>'+peers.map(title).join(', ')+' also '+(peers.length===1?'has':'have')+' a '+k+' alert.</p>':'<p>No other reporting machine here has a '+k+' alert.</p>')+(matches.length?'<p>Similar historical '+k+' pattern at this site · '+esc(matches[0].peer_machine.startsWith('historical-')?'archived case':ids.includes(matches[0].peer_machine)?title(ids.indexOf(matches[0].peer_machine)):'another machine')+'</p>':'<small>No matching site history for this condition.</small>')+'<small>Site comparisons do not change the service estimate.</small>')+
 sub('What inspections taught us',records.length?'<p>'+records.filter(r=>r.result==='Confirmed').length+' of '+records.length+' similar inspections confirmed a fault.</p><small>Same alert level and component, within 10 health points.</small>':'<p>No similar inspection results recorded here.</p>')+
 '<div class="controls">'+openButton(i,k,'sensors','Readings')+openButton(i,k,'history','History')+openButton(i,k,'fleet','Inspect')+'</div>';
}
function sensorPage(i,m){
 const data=demo?replay[i].slice(0,step+1).map(x=>({h:x.h,s:x.sensor})):(m.raw.history||[m.sensor]).map(s=>({h:s.operating_hours,s}));
 const values=readings(m.sensor),points=data.map(x=>readings(x.s)[signal][1]).filter(Number.isFinite),lo=Math.min(...points),hi=Math.max(...points);
 return sub(values[signal][0]+' · '+values[signal][2],points.length<2?'Waiting for more readings.':'<svg viewBox="0 0 500 108" role="img" aria-label="Sensor trend"><polyline stroke="#008374" stroke-width="3" fill="none" points="'+points.map((v,n)=>[5+n*490/(points.length-1),96-(v-lo)*84/(hi-lo||1)].join(',')).join(' ')+'"/></svg><small>'+num(data[0].h,2)+'–'+num(data.at(-1).h,2)+' h · Min '+num(lo,2)+' · Max '+num(hi,2)+'</small>')+values.map(([n,v,u],idx)=>'<button class="row sensor '+(idx===signal?'active':'')+'" data-signal="'+idx+'">'+n+'<b>'+num(v,2)+' '+u+'</b></button>').join('')
}
function workspace(all,q){
 const i=selected,m=all[i],k=pick||(valid(m)?priority(m):'pump');
 if(view==='alerts')return alertPage(q);
 if(view==='sites')return sitesPage(all);
 const header='<div class="row"><h2>'+title(i)+'</h2>'+tag(m.status)+'</div><small>'+area(i)+(valid(m)?' · '+num(m.h,1)+' h':'')+'</small>';
 const tabs='<div class="controls">'+keys.map((x,n)=>'<button data-pick="'+x+'" class="'+(x===k?'active':'')+'">'+names[n]+'</button>').join('')+'</div>';
 if(view==='history')return header+tabs+historyPage(i,m,k);
 if(!valid(m))return panel(i,m);
 if(view==='sensors')return header+sensorPage(i,m);
 if(view==='intelligence')return header+tabs+intelligence(i,m,k,all);
 return header+keys.slice().sort((a,b)=>urgency(m[a])-urgency(m[b])).map(x=>{
  const c=m[x];
  return sub(names[keys.indexOf(x)]+' · '+timing(c),tag(c.status)+'<p>'+nextFault(x,c)+'</p>'+(c.status==='warning'&&c.hours&&c.range?'<small>Estimated check window · '+Math.floor(c.range[0])+'–'+Math.ceil(c.range[1])+' operating hours</small>':'')+(c.limit?'<small>Service threshold already reached</small>':'<small>Service risk by operating hour</small><div class="row">'+[10,25,50,100].map(h=>'<span>'+h+' h <b>'+num(100*c.risk?.[h])+'%</b></span>').join('')+'</div>')+openButton(i,x,'intelligence','Why'))
 }).join('')
}
function navigate(page){
 view=page;alerts=false;group='all';site.value='All sites';expanded.clear();
 if(typeof window!=='undefined')window.scrollTo(0,0);
 if(typeof history!=='undefined')try{history.pushState(null,'','#'+page)}catch{}
}
if(typeof window!=='undefined')window.addEventListener('hashchange',()=>{const p=location.hash.slice(1);view=Object.hasOwn(pages,p)?p:'fleet';clear();render()});

function render(){
 let list=Array.from({length:demo?count:4},(_,i)=>i), all=list.map(current);
 const q=queue();track(q);
 $('nav').innerHTML=Object.entries(pages).map(([v,label])=>'<button data-nav="'+v+'" '+(view===v?'aria-current="page"':'')+'>'+label+(v==='alerts'?' <b>'+q.filter(x=>!ack[x.key]).length+'</b>':'')+'</button>').join('');
 $('side').hidden=['sites','alerts'].includes(view);
 $('layout').className=$('side').hidden?'wide':'layout';
 $('metrics').hidden=view!=='fleet';
 source.value=demo?'demo':'cloud';
 $('heading').textContent=view!=='fleet'?pages[view]:{owner:'Fleet overview',mechanic:'Maintenance',driver:'My machine',developer:'Diagnostics'}[role.value];
 $('pause').textContent=demo?(paused?(step===32?'Replay':'Play'):'Pause'):'Refresh';
 const scoped=list.filter(i=>site.value==='All sites'||site.value===area(i));
 const groups=[['all','Machines','offline'],['inspection','Inspect','inspection'],['plan','Plan / watch','warning'],['normal','Normal','normal']];
 $('metrics').innerHTML=role.value==='driver'?'':groups.map(([g,label,tone])=>'<button data-group="'+g+'" aria-pressed="'+(group===g&&!alerts)+'" class="metric" '+style(tone)+'><b>'+scoped.filter(i=>inGroup(all[i],g)).length+'</b>'+label+'</button>').join('');
 $('alerts').className=alerts?'active':'';
 $('alerts').textContent=alerts?'Show all':'Unseen · '+scoped.filter(i=>pending(i,all[i])).length;
 const visible=scoped.filter(i=>inGroup(all[i],group)&&(!alerts||pending(i,all[i]))).sort((a,b)=>urgency(all[a])-urgency(all[b])||a-b);
 if(visible.length&&(!visible.includes(selected)||autoSelect)){selected=visible[0];pick='';expanded.clear();if(all[selected].status!=='offline')autoSelect=false}
 $('choose').innerHTML=visible.map(i=>'<option value="'+i+'">'+title(i)+' · '+state[all[i].status][0]+' · '+num(all[i].score)+'/100</option>').join('');
 $('choose').value=String(selected);
 $('choose').hidden=!visible.length;
 const holder=$('machines'),sx=holder.scrollLeft,sy=holder.scrollTop;
 holder.innerHTML=visible.map(i=>{
  const m=all[i];
  const issue=m.status==='offline'||m.status==='normal'?'':(priority(m)==='oil'?'Oil condition':faults[priority(m)])+' risk';
  return '<button data-id="'+i+'" class="machine '+(i===selected?'selected':'')+'" '+style(m.status)+'><span class="ring" style="--v:'+num(m.score||0)+'%"><b>'+num(m.score)+'</b></span><span>'+title(i)+'<small>'+area(i)+' · '+(issue||num(m.h,1)+' h')+'</small></span><span class="dot">'+state[m.status][0]+'</span></button>';
 }).join('')||'<p class="empty">No machines match.</p>';
 holder.scrollLeft=sx;holder.scrollTop=sy;
 $('foot').innerHTML=demo?'<span>Health / 100</span>'+(step===32?'':'<button id="restart">Restart</button>'):'<span>Health / 100 · '+(last?'Checked '+last:'Connecting')+'</span>';
 const active=document.activeElement;
 const scroller=$('card').querySelector?.('.scroll'), position=scroller&&[scroller.scrollTop,scroller.scrollLeft];
 $('card').innerHTML=$('side').hidden||visible.length?(view==='fleet'?panel(selected,all[selected]):workspace(all,q)):'<p class="empty">No matching machines.</p><button id="clear">Show all machines</button><p></p>';
 if(position&&$('card').querySelector('.scroll')){
  const box=$('card').querySelector('.scroll');box.scrollTop=position[0];box.scrollLeft=position[1];
 }
 if($('severity'))$('severity').onchange=()=>{severity=$('severity').value;render()};
 if(active?.isConnected===false){
  const key=['id','group','pick','verdict','nav','signal'].find(k=>active.dataset[k]!==undefined);
  (active.id?$(active.id):key?document.querySelector('[data-'+key+'="'+active.dataset[key]+'"]'):null)?.focus({preventScroll:true});
 }
}
function clear(){group='all';alerts=false;site.value='All sites';pick='';expanded.clear()}
function select(i){autoSelect=false;selected=i;pick='';expanded.clear()}
$('choose').onchange=()=>{select(Number($('choose').value));render()};
$('pause').onclick=()=>{if(!demo)return refresh();if(step===32)step=0;paused=!paused;render()};
source.onchange=()=>{priorAlerts=null;demo=source.value==='demo';clear();autoSelect=true;cloud=[];last="";render();if(!demo)refresh()};
role.onchange=()=>{clear();navigate('fleet');render()};
site.onchange=()=>{group='all';alerts=false;autoSelect=true;pick='';render()};
$('alerts').onclick=()=>{group='all';alerts=!alerts;autoSelect=true;render()};
document.addEventListener('toggle',e=>{
 if(e.target.tagName==='DETAILS'&&e.target.isConnected){
  if(e.target.open)expanded.add(e.target.id);else expanded.delete(e.target.id)
 }
},true);
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.nav){navigate(b.dataset.nav)}
 else if(b.dataset.open!==undefined){navigate(b.dataset.page);select(Number(b.dataset.open));pick=b.dataset.part||''}
 else if(b.dataset.signal!==undefined)signal=Number(b.dataset.signal)
 else if(b.id==='toggleAck')acknowledged=!acknowledged;
 else if(b.id==='bulk'||b.dataset.handle!==undefined){
  const q=queue();
  for(const x of b.id==='bulk'?q.filter(x=>!!ack[x.key]===acknowledged&&(severity==='all'||severity===x.c.status)):[q[Number(b.dataset.handle)]]){
   ack[x.key]=!acknowledged;recordEvent(x,acknowledged?'Restored':'Acknowledged')
  }
  persist();save()
 }
 else if(b.id==='sound'||b.id==='notify'){
  try{
   if(b.id==='sound'){sound??=new AudioContext();if(sound.state==='running'&&b.textContent.includes('On'))await sound.suspend();else await sound.resume()}
   else {notify=!notify&&await Notification.requestPermission()==='granted';if(!notify&&Notification.permission!=='granted')throw Error()}
  }catch{$('notice').textContent='Unavailable in this browser.';return}
 }
 else if(b.dataset.id!==undefined)select(Number(b.dataset.id));
 else if(b.dataset.pick)pick=b.dataset.pick;
 else if(b.id==='restart'){step=0;paused=false;pick=''}
 else if(b.id==='clear'){clear();autoSelect=true}
 else if(b.dataset.group){group=b.dataset.group;alerts=false;autoSelect=true}
 else if(b.id==='ack'){const m=current(selected),k=pick||priority(m),key=keyFor(selected,m,k);ack[key]=!ack[key];recordEvent({i:selected,m,k},ack[key]?'Acknowledged':'Restored');persist();save()}
 else if(b.dataset.verdict){
  let m=current(selected),component=pick||priority(m);
  const duplicate=reviews.findIndex(r=>r.demo===demo&&r.machine===selected&&r.component===component&&r.meter===m.h&&r.run===(m.raw?.run_id||''));
  if(duplicate>=0)reviews.splice(duplicate,1);
  reviews.push({run:m.raw?.run_id||'',machine:selected,machine_name:title(selected),demo,component,meter:m.h,result:b.dataset.verdict,forecast:m[component],sensor:m.sensor,time:new Date().toISOString()});
  save();expanded.add('notes')
 }else if(b.id==='export'){
  const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([JSON.stringify(reviews,null,2)],{type:'application/json'}));link.download='HICORE_inspections.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);return
 }else return;
 render();
});
function tick(){if(demo&&!paused&&!document.hidden){step=Math.min(32,step+1);if(step===32)paused=true;render()}}
render();if(!demo)refresh();
setInterval(tick,5000);
setInterval(()=>{if(!demo&&!document.hidden)refresh()},15000);
document.addEventListener('visibilitychange',()=>{if(!demo&&!document.hidden)refresh()});

