const el=id=>document.getElementById(id);
const query=new URLSearchParams(location.search);
const originProfile=Directory.byId(query.get('demo'));
if(originProfile)el('back').href='fleet.html?demo='+originProfile.id;
else if(query.has('from'))el('back').href=(query.get('from')==='mechanic'?'mechanic':'developer')+'.html'+
  (query.get('preview')==='1'?'?preview=1':query.get('source')==='esp'?'?source=esp':'');
else el('back').textContent='Demo accounts';
if(location.protocol==='file:')el('mode').querySelector('[value=aws]').disabled=true;
const fmt=v=>Number.isFinite(v)?v.toFixed(1)+'%':'Pending';
const clean=v=>v?String(v).replaceAll('_',' ').replace(/^./,c=>c.toUpperCase()):'Pending';
const utc=t=>new Date(t).toISOString().slice(0,19).replace('T',' ');
let records=[],timer,version=0;
function add(parent,tag,text){
 const node=document.createElement(tag);
 node.textContent=text;parent.appendChild(node);return node;
}
let skip=0;
function show(){
 const i=Number(el('range').value),p=records[i];
 if(!p)return;
 el('unit').textContent=p.excavator_id+' · '+(p.excavator_id.startsWith('DEV-')?'Device':'Simulation');
 el('date').textContent=utc(p.timestamp)+' UTC · Reading '+(i+1)+' of '+records.length;
 el('origin').textContent=p.received?'Last received '+utc(p.received)+' UTC':'Recorded run · Move the slider to explore';
 el('decision').textContent=clean(p.maintenance_state);
 el('signal').textContent=p.anomaly_flag===true?'Unusual pattern':p.anomaly_flag===false?'No anomaly flagged':'Insufficient data';
 el('oil').textContent=clean(p.oil);
 const advice=p.maintenance_state==='Insufficient data'?'Gather more readings before relying on this estimate.':
 p.critical_review_required?'Request a technician review now.':
 p.fault_class==='pump_fault'?'Suspected pump issue. Review flow and vibration with a technician.':
 p.fault_class==='filter_fault'?'Suspected filter restriction. Review the inlet and outlet pressure trend.':
 p.anomaly_flag?'Compare this pattern with earlier readings under similar loads.':'';
 el('advice').textContent=advice;
 el('cards').replaceChildren();
 for(const k of ['pump','filter']){
  const c=p[k],card=add(el('cards'),'article','');
  add(card,'small',(k==='pump'?'Hydraulic pump':'Oil filter')+' · '+clean(c.status));
  add(card,'strong',Number.isFinite(c.health)?fmt(c.health):'Insufficient data');
  if(Number.isFinite(c.health)){const bar=add(card,'progress','');bar.max=100;bar.value=c.health;bar.setAttribute('aria-label',k+' health')}
  add(card,'p',Number.isFinite(c.hours)?'Estimated remaining life · '+c.hours.toFixed(1)+' model hours':'Remaining life unavailable');
 }
 historyRows();
}
function historyRows(){
 const kind=el('kind').value;
 const items=records.map((r,n)=>({r,n})).reverse().filter(({r})=>kind==='all'||(kind==='pattern'?r.anomaly_flag===true:r.maintenance_state===(kind==='urgent'?'Urgent maintenance':'Insufficient data')));
 if(skip>=items.length)skip=0;
 el('rows').replaceChildren();
 el('count').textContent=items.length?(skip+1)+'–'+Math.min(items.length,skip+20)+' of '+items.length+' · Select a time to review':'No matching predictions';
 el('older').disabled=skip+20>=items.length;
 el('latest').textContent=skip?'Newer':'Latest';
 let day='';
 for(const {r,n} of items.slice(skip,skip+20)){
  const t=utc(r.timestamp),date=t.slice(0,10);
  if(day!==date){
   day=date;const group=add(el('rows'),'tr','');group.className='group';
   add(group,'td',new Date(r.timestamp).toLocaleDateString('en-GB',{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'})+' · UTC').colSpan=4;
  }
  const tr=add(el('rows'),'tr','');
  tr.setAttribute('aria-current',String(n===Number(el('range').value)));
  const btn=add(add(tr,'td',''),'button',t.slice(11));
  btn.onclick=()=>{el('range').value=n;show();el('report').scrollIntoView({block:'start'})};
  for(const v of [fmt(r.pump.health),fmt(r.filter.health),clean(r.maintenance_state)])add(tr,'td',v);
 }
}
el('kind').onchange=()=>{skip=0;historyRows()};
el('older').onclick=()=>{skip+=20;historyRows()};
el('latest').onclick=()=>{if(skip){skip-=20;historyRows()}else{el('range').value=records.length-1;el('kind').value='all';show()}};
function load(rows){
 const selected=records[Number(el('range').value)]?.timestamp;
 const follow=Number(el('range').value)===records.length-1;
 records=rows;el('report').hidden=!rows.length;
 if(!rows.length){el('notice').textContent='No saved predictions for this machine.';return}
 const last=rows.length-1,index=rows.findIndex(x=>x.timestamp===selected);
 el('range').max=last;el('range').value=follow||index<0?last:index;
 show();
}
function reset(){
 skip=0;el("kind").value="all";version++;clearTimeout(timer);records=[];el('report').hidden=true;el('notice').textContent='';
}
function switchSource(){
 reset();
 el('connect').hidden=el('mode').value==='demo';
 if(el('connect').hidden)load(recorded);else el('connect').requestSubmit();
}
el('range').oninput=()=>{el('kind').value='all';skip=20*Math.floor((records.length-1-Number(el('range').value))/20);show()};
el('mode').onchange=switchSource;
el('machine').oninput=reset;
el('stop').onclick=()=>{
 if(el('stop').textContent==='Resume'){el('connect').requestSubmit();return}
 version++;clearTimeout(timer);el('stop').textContent='Resume';el('notice').textContent='Updates paused';
};
el('connect').onsubmit=async e=>{
 e.preventDefault();reset();
 el('stop').textContent='Pause';
 const id=version,mid=el('machine').value;
 el('notice').textContent='Checking AWS…';
 async function poll(){
  if(id!==version)return;
  if(document.hidden){timer=setTimeout(poll,10000);return}
  try{
   const res=await fetch('/api/review?machine='+encodeURIComponent(mid),{cache:'no-store',signal:AbortSignal.timeout(15000)});
   if(id!==version)return;
   if(!res.ok){
    el('report').hidden=true;
    el('notice').textContent=res.status===403?'This machine is private.':res.status===503?'AWS is not configured. Choose Recorded simulation to view the sample.':'Unable to load predictions. Retrying…';
    if(res.status>=500)timer=setTimeout(poll,15000);
    return;
   }
   const data=await res.json();
   if(id!==version)return;
   el('notice').textContent='';load(data.history.reverse());
   if(!data.history.length)el('notice').textContent='Waiting for '+mid+' readings · Checking every 10 seconds';
  }catch{if(id===version)el('notice').textContent='Connection interrupted. Retrying…'}
  if(id===version)timer=setTimeout(poll,10000);
 }
 await poll();
};
if(location.protocol==='file:'||new URLSearchParams(location.search).get('preview')==='1')el('mode').value='demo';
switchSource();
