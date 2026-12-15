const el=id=>document.getElementById(id);
if(new URLSearchParams(location.search).get('from')==='mechanic')el('back').href='mechanic.html';
const fmt=v=>Number.isFinite(v)?v.toFixed(1)+'%':'Pending';
const clean=v=>v?String(v).replaceAll('_',' ').replace(/^./,c=>c.toUpperCase()):'Pending';
const utc=t=>new Date(t).toISOString().slice(0,19).replace('T',' ');
let records=[],timer,version=0;
function add(parent,tag,text){
 const node=document.createElement(tag);
 node.textContent=text;parent.appendChild(node);return node;
}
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
 el('rows').replaceChildren();
 for(const r of records.slice(Math.max(0,i-19),i+1).reverse()){
  const tr=add(el('rows'),'tr','');
  for(const v of [utc(r.timestamp),fmt(r.pump.health),fmt(r.filter.health),clean(r.maintenance_state)])add(tr,'td',v);
 }
}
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
 version++;clearTimeout(timer);records=[];el('report').hidden=true;el('notice').textContent='';
}
function switchSource(){
 reset();el('access').value='';
 el('connect').hidden=el('mode').value==='demo';
 if(el('connect').hidden)load(recorded);
}
el('range').oninput=show;
el('mode').onchange=switchSource;
el('machine').oninput=el('access').oninput=reset;
el('stop').onclick=()=>{reset();el('access').value=''};
el('connect').onsubmit=async e=>{
 e.preventDefault();reset();
 const id=version,mid=el('machine').value;
 el('notice').textContent='Checking AWS…';
 async function poll(){
  if(id!==version)return;
  try{
   const res=await fetch('/api/review?machine='+encodeURIComponent(mid),{cache:'no-store',headers:{'x-fleet-access':el('access').value},signal:AbortSignal.timeout(15000)});
   if(id!==version)return;
   if(!res.ok){el('report').hidden=true;el('notice').textContent=res.status===403?'Check your team or developer key.':res.status===503?'The AWS model service is not connected.':'Unable to read predictions. Try again.';return}
   const data=await res.json();
   if(id!==version)return;
   el('notice').textContent='';load(data.history.reverse());
   timer=setTimeout(poll,10000);
  }catch{if(id===version)el('notice').textContent='Connection interrupted. Reload to check for new readings.'}
 }
 await poll();
};
switchSource();
