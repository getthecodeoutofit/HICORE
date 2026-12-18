// Profile filtering is for the public demonstration. AWS workspaces keep their four IDs.
const member=Directory.byId(new URLSearchParams(location.search).get('demo'));
const adminView=member?.type==='Admin';
const techView=member?.type==='Mechanic';
const canSchedule=()=>adminView||role==='mechanic';
const visibleJob=j=>!techView||!j.tech||j.tech===member.name;
const siteOptions=()=>Object.fromEntries(['All sites',...new Set(all().map(area))].map(s=>[s,s]));
const dayMs=86400000;
const istDate=(date=Date.now())=>new Date(+new Date(date)+19800000).toISOString().slice(0,10);
const istTime=date=>new Date(+new Date(date)+19800000).toISOString().slice(0,16);
const addDay=(day,n)=>new Date(Date.parse(day+'T00:00:00Z')+n*dayMs).toISOString().slice(0,10);
const inIndia=(date,options)=>new Date(date).toLocaleString('en-IN',{...options,timeZone:'Asia/Kolkata'});
const atSlot=(day,hm)=>new Date(day+'T'+hm+':00+05:30').toISOString();
const money=value=>Number(value).toLocaleString('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2});
const total=(list,k)=>list.reduce((s,j)=>s+(Number.isFinite(+j[k])?+j[k]:0),0);
const initial=(name)=>name.split(' ').map(s=>s[0]).join('').slice(0,2);
let rangeDays=30,selectedDay='',monthShown=istDate().slice(0,7);

// A seventh site reuses the healthy control trace at a different simulated meter age.
// This data stays in the sample UI. It is never forwarded to a telemetry endpoint.
if(member){
  replay.push(replay[3].map(r=>({...r,h:r.h+120})));
  document.getElementById('role').hidden=true;
  document.getElementById('sourcePicker').hidden=true;
  document.getElementById('identity').hidden=false;
  document.getElementById('userName').hidden=false;
  document.getElementById('userName').textContent=member.name;
  document.getElementById('identity').innerHTML='<b>'+member.type+'</b><small>'+member.detail+'</small>';
  document.getElementById('switchCloud').hidden=location.protocol==='file:';
  document.getElementById('exitProfile').hidden=false;
  document.getElementById('switchProfile').textContent='Switch profile';
}

function setupHeader(){
  if(member)$('#avatar').textContent=initial(member.name);
  const label=member?member.company||(adminView?'All customers':'HICORE-certified mechanic'):
    source==='demo'?'Fleet simulation':source==='esp'?'ESP32 · Device readings':'AWS fleet · Sydney';
  $('#context').textContent=label;
  document.title=$('h1').textContent+' · HICORE';
  $('#replayTools').hidden=source!=='demo';
  $('#menu').setAttribute('aria-expanded',String(document.body.classList.contains('open')));
  if(member)$('#connection').textContent='Local demo · '+$('#connection').textContent;
  $('#staffButton').hidden=source==='demo'||role==='driver';
  $('#staffButton').textContent=staff.level?'Disconnect '+staff.level:'Staff access';
  $('#staffButton').dataset.staff=staff.level?'clear':'connect';
  if(member&&page==='home'&&role==='owner'&&!adminView){
    $('#tools').insertAdjacentHTML('beforeend','<button class="primaryWork" data-op="book">Book a mechanic</button>');
  }
  if(page==='directory')$('#tools').innerHTML='';
}
function serviceButton(){
  if(canSchedule())return '<button class="primaryWork" data-work="new">New job</button>';
  return member?'<button class="primaryWork" data-op="book">Book a mechanic</button>':jump('predictions','Request inspection');
}
function listDirectory(){
  const card=p=>{
    const assigned=scopedJobs().filter(j=>p.sites.includes(j.machine)&&(p.type!=='Mechanic'||p.name===j.tech)&&!j.completed).length;
    return '<article><span class="profileIcon">'+initial(p.name)+'</span><div><b>'+p.name+'</b><small>'+p.detail+'</small><small>'+assigned+' open '+(assigned===1?'job':'jobs')+'</small></div><a href="fleet.html?demo='+p.id+'">Open profile</a></article>';
  };
  return [['Customers',Directory.customers],['Certified mechanics',Directory.mechanics]].map(([label,rows])=>
    '<section>'+head(label,'<small>'+rows.length+' profiles</small>')+'<div class="contacts">'+rows.map(card).join('')+'</div></section>').join('');
}

function agenda(){
  const list=scopedJobs().filter(j=>!j.completed&&j.dueAt).sort((a,b)=>Date.parse(a.dueAt)-Date.parse(b.dueAt));
  return '<section>'+head('Upcoming visits',jump('calendar','Calendar'))+
    (list.length?list.slice(0,3).map(jobLine).join(''):empty('No visits scheduled.'))+'</section>';
}
function calendarPage(){
  if(needsStaff())return staffPanel();
  const visits=scopedJobs().filter(j=>j.dueAt&&Number.isFinite(Date.parse(j.dueAt)))
    .sort((a,b)=>Date.parse(a.dueAt)-Date.parse(b.dueAt));
  const byDay=new Map();
  for(const job of visits){
    const key=istDate(job.dueAt);
    if(!byDay.has(key))byDay.set(key,[]);
    byDay.get(key).push(job);
  }
  const first=monthShown+'-01',firstWeekday=(new Date(first+'T00:00:00Z').getUTCDay()+6)%7;
  const [yr,mth]=monthShown.split('-').map(Number);
  const length=new Date(Date.UTC(yr,mth,0)).getUTCDate(),today=istDate();
  const days=Array.from({length},(_,n)=>{
    const day=addDay(first,n),list=byDay.get(day)||[];
    const overdueCount=list.filter(overdue).length;
    const label=inIndia(day,{day:'numeric',month:'long'})+' · '+list.length+' appointments';
    return '<button data-day="'+day+'" aria-label="'+label+'" aria-pressed="'+(selectedDay===day)+'" class="'+(today===day?'today ':'')+
      (overdueCount?'late':'')+'" '+(!n?'style="grid-column:'+(firstWeekday+1)+'"':'')+'><span>'+(n+1)+'</span>'+(list.length?'<b>'+list.length+'</b>':'')+'</button>';
  });
  const monthLabel=inIndia(first,{month:'long',year:'numeric'});
  const chosenVisits=visits.filter(j=>selectedDay?istDate(j.dueAt)===selectedDay:istDate(j.dueAt).startsWith(monthShown));
  return '<section>'+head('Service calendar',serviceButton())+
    '<div class="calBar"><strong>'+monthLabel+'</strong><button aria-label="Previous month" data-month="-1">‹</button><button data-month="0">Today</button><button aria-label="Next month" data-month="1">›</button></div>'+
    '<div class="days">'+['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=>'<small>'+d+'</small>').join('')+days.join('')+'</div>'+
    '<div class="workbar"><small>India time (IST) · Select a date to see its visits.</small><button data-op="month">Full month</button></div></section>'+
    '<section>'+head(selectedDay?inIndia(selectedDay,{weekday:'long',day:'numeric',month:'short'}):'Visits this month','<small>'+chosenVisits.length+' visits</small>')+
    (chosenVisits.length?chosenVisits.map(jobLine).join(''):empty('No bookings for this period.'))+
    (workIssue?'<div class="workbar">'+esc(workIssue)+'</div>':'')+'</section>'+inbox();
}
function completedInRange(){
  const end=addDay(istDate(),1);
  let start=addDay(end,-rangeDays);
  if(rangeDays===180){
    const d=new Date(end+'T00:00:00Z'),day=d.getUTCDate();
    d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()-6);
    d.setUTCDate(Math.min(day,new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate()));
    start=d.toISOString().slice(0,10);
  }
  return scopedJobs().filter(j=>j.completed&&Number.isFinite(Date.parse(j.completed))&&istDate(j.completed)>=start&&istDate(j.completed)<end);
}
function reportsPage(){
  if(needsStaff())return staffPanel();
  const done=completedInRange(),hours=total(done,'down'),spent=total(done,'cost');
  const ranges=[[30,'30 days'],[90,'90 days'],[180,'6 months']].map(([n,label])=>'<button data-days="'+n+'" aria-pressed="'+(n===rangeDays)+'">'+label+'</button>').join('');
  const totals=[['Completed visits',done.length],['Service cost',money(spent)],['Downtime',num(hours,1)+' h'],['Visits with replacements',done.filter(j=>j.replaced&&j.replaced!=='None').length]];
  const rows=scope().map(i=>{
    const jobs=done.filter(j=>j.machine===i);
    return '<article><div><b>'+title(i)+'</b><small>'+area(i)+'</small></div><span>'+jobs.length+' visits</span><span>'+num(total(jobs,'down'))+' h</span><b>'+money(total(jobs,'cost'))+'</b></article>';
  });
  return '<section>'+head('Maintenance costs','<div class="tabs21 period">'+ranges+'</div>')+
    '<div class="figures">'+totals.map(([k,v])=>'<div><small>'+k+'</small><strong>'+v+'</strong></div>').join('')+'</div>'+
    '<div class="workbar"><small>Completed jobs · Last '+(rangeDays===180?'6 months':rangeDays+' days')+' including today (IST)</small><button data-op="print" '+(!done.length?'disabled':'')+'>Export PDF</button></div></section>'+
    '<section>'+head('By machine')+'<div class="byMachine">'+rows.join('')+'</div></section>'+
    '<section>'+head('Completed visits')+(done.length?done.map(jobLine).join(''):empty('No completed visits in this period.'))+(workIssue?'<p class="pad">'+esc(workIssue)+'</p>':'')+'</section>';
}

// Example appointments are calculated for this demonstration and never written on load.
// A saved edit supersedes its example in every profile.
function withExamples(saved){
  if(!member)return saved;
  const samples=Directory.mechanics.map((p,n)=>({
    id:'sample-slot-'+p.id,source:'demo',machine:p.sites[0],component:'General',task:'Sample · Routine inspection',
    prediction:'Scheduled preventive service',tech:p.name,dueAt:atSlot(addDay(istDate(),1+n%3),String(9+n).padStart(2,'0')+':00'),
    photos:[],batchRef:'',completed:null
  }));
  Directory.locations.forEach((city,i)=>{
    const date=atSlot(addDay(istDate(),-(3+6*i)),'09:00');
    samples.push({id:'sample-past-'+i,source:'demo',machine:i,component:'Oil filter',task:'Sample · Return filter check',
      tech:Directory.covers(i)[0].name,completed:date,dueAt:date,prediction:'Preventive service',replaced:i%2?'None':'Oil filter',
      parts:i%2?'None':'Filter element',cost:String(1200+250*i),down:String(1+i/4),correct:'No prediction',
      actual:'No fault',action:'Routine service',photos:[],batchRef:''});
  });
  const existing=new Set(saved.map(j=>j.id));
  return saved.concat(samples.filter(j=>!existing.has(j.id)));
}

function overlapping(machine,name,at,id){
  return jobs.some(j=>j.source===source&&!j.completed&&j.dueAt&&j.id!==id&&
    (j.machine===machine||j.tech===name)&&Math.abs(Date.parse(j.dueAt)-Date.parse(at))<3600000);
}
async function reloadSampleJobs(){
  if(!member||!workDB)return;
  const rows=await new Promise((resolve,reject)=>{
    const read=workDB.transaction('jobs').objectStore('jobs').getAll();
    read.onsuccess=()=>resolve(read.result);
    read.onerror=()=>reject(Error('Could not check the latest bookings.'));
  });
  localJobs=rows;jobs=withExamples(rows);
}
function bookVisit(component){
  const options=scope().map(i=>'<option value="'+i+'" '+(i===chosen?'selected':'')+'>'+title(i)+' · '+area(i)+'</option>').join('');
  workDialog.innerHTML='<form id="appointment"><div class="row"><h2>Book a mechanic</h2><button type="button" data-close>Close</button></div>'+
    '<div class="workform"><label>Machine<select name="unit">'+options+'</select></label>'+
    '<label>Component<select name="part">'+['General',...Object.values(part)].map(label=>'<option '+(part[component]===label?'selected':'')+'>'+label+'</option>').join('')+'</select></label>'+
    '<label>Certified mechanic<select name="tech" required></select></label>'+
    '<label>Visit date (IST)<input name="date" type="date" min="'+istDate()+'" value="'+(selectedDay>=istDate()?selectedDay:addDay(istDate(),1))+'" required></label>'+
    '<label>Start time (IST)<input name="slot" type="time" value="10:00" required></label>'+
    '<label>Reason for visit<input name="task" maxlength="120" required value="Hydraulic inspection"></label></div>'+
    '<p id="coverage"></p><small>One-hour appointment in the sample fleet. Use sample details only. No external message will be sent.</small>'+
    '<p role="alert"></p><button class="primaryWork" type="submit">Confirm booking</button></form>';
  const form=$('#appointment'),fields=form.elements;
  function setCoverage(){
    fields.tech.replaceChildren(...Directory.covers(+fields.unit.value).map(p=>new Option(p.name,p.name)));
    $('#coverage').textContent='Service area · '+area(+fields.unit.value);
  }
  fields.unit.onchange=setCoverage;setCoverage();
  form.querySelector('[data-close]').onclick=()=>workDialog.close();
  form.onsubmit=async ev=>{
    ev.preventDefault();
    const send=form.querySelector('[type=submit]');
    if(send.disabled)return;
    send.disabled=true;
    try{
      const i=+fields.unit.value,tech=fields.tech.value,dueAt=atSlot(fields.date.value,fields.slot.value);
      if(Date.parse(dueAt)<=Date.now())throw Error('Choose a future time in India.');
      if(!scope().includes(i)||!Directory.covers(i).some(p=>p.name===tech))throw Error('Choose a mechanic covering this site.');
      if(!fields.task.value.trim())throw Error('Enter a reason for the visit.');
      await reloadSampleJobs();
      if(overlapping(i,tech,dueAt))throw Error('The mechanic or machine is already booked at that time. Choose a different hour.');
      const m=current(i),k=keys.find(k=>part[k]===fields.part.value);
      await saveWork({id:crypto.randomUUID(),machine:i,source,task:fields.task.value.trim(),component:fields.part.value,tech,dueAt,completed:null,
        photos:[],batchRef:'',prediction:(k?fault[k]+' · '+states[m[k].status]+' · '+due(m[k]):states[m.status])+' · '+timestamp(m.date)});
      workDialog.close();selectedDay=istDate(dueAt);monthShown=selectedDay.slice(0,7);
      jobMessage='Booked with '+tech+' for '+workDate(dueAt)+'.';
      changePage('maintenance');render();
    }catch(error){form.querySelector('[role=alert]').textContent=error.message}
    finally{send.disabled=false}
  };
  workDialog.showModal();
}
function portalAction(b){
  const d=b.dataset;
  if(d.month!==undefined){
    const n=Number(d.month);
    selectedDay=n?'':istDate();
    const date=new Date(monthShown+'-01T00:00:00Z');
    date.setUTCMonth(date.getUTCMonth()+n);
    monthShown=(n?date.toISOString():istDate()).slice(0,7);
  }else if(d.day)selectedDay=d.day===selectedDay?'':d.day;
  else if(d.days)rangeDays=+d.days;
  else if(d.op==='month')selectedDay='';
  else if(d.op==='print')return showReport(completedInRange());
  else if(d.op==='book')return bookVisit(d.component);
  else if(d.op==='restart'){
    step=0;run=crypto.randomUUID();paused=false;nextReplay=performance.now()+cfg.refresh*1000;
    document.body.classList.remove('open');return simulate();
  }
  render();
}
