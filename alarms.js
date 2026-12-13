/* HICORE audible advisory alarms. No dependencies or cloud writes. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const labels = {1:'Inspection advised',2:'Failure warning',3:'Urgent inspection'};
  const severity = {DEGRADATION_DETECTED:1,PREDICTION_UNCERTAIN:1,UNKNOWN_ANOMALY:1,WARNING_UNDER_CONFIRMATION:2,URGENT_MAINTENANCE_REVIEW:3};
  const entries = new Map();
  let ctx=null, enabled=false, playing=[], volume=.35, lastPlayed=0, testing=false;
  const now=()=>Date.now();
  function fresh(h) {
    const t=Date.parse(h?.timestamp), sensor=Date.parse(h?.last_cloud_timestamp || h?.timestamp);
    const maxAge=Math.max(60,3*(Number(h?.batch_interval_sec)||20))*1000;
    return h?.status==='SUCCESS' && h.predictions && h.components?.pump && h.components?.filter && Number.isFinite(t) && Number.isFinite(sensor) && t<=now()+5000 && sensor<=now()+5000 && now()-t<=maxAge && now()-sensor<=maxAge;
  }
  function stop() { for(const o of playing) {try{o.stop()}catch{}} playing=[];testing=false; }
  function paint() {
    const active=[...entries.values()];const pending=active.filter(v=>!v.ack);
    $('alarmEnable').textContent=enabled?'Disable sound':'Enable alarm sound';
    $('alarmEnable').setAttribute('aria-pressed',String(enabled));
    $('alarmTest').disabled=!enabled;
    $('alarmAck').disabled=!pending.length;
    $('alarmSoundStatus').textContent=enabled?(ctx?.state==='running'?'Sound enabled':'Sound interrupted — enable again'):'Sound off';
    const panel=$('alarmBanner');panel.hidden=!active.length;
    const highest=Math.max(0,...active.map(v=>v.rank));panel.className='panel sound-banner '+(highest===3?'urgent':'review');
    $('alarmSummary').textContent=active.map(v=>`${v.machine.toUpperCase()} · ${v.component==='machine'?'General':v.component==='pump'?'Pump':'Filter'} · ${labels[v.rank]}${v.ack?' (acknowledged)':''}`).join(' | ');
    $('alarmHint').textContent=pending.length?`${pending.length} unacknowledged ${pending.length===1?'advisory':'advisories'}`:'Acknowledged locally — maintenance status unchanged.';
    $('alarmAck').textContent='Acknowledge'+(pending.length>1?' all':'');
  }
  function sequence(rank, test=false) {
    if(!enabled || ctx?.state!=='running')return false;
    stop(); testing=test;
    const start=ctx.currentTime+.025, pattern=rank===3?[[950,.19],[1250,.19],[950,.19]]:rank===2?[[880,.18],[880,.18]]:[[660,.22]];
    let t=start;
    for(const [hz,duration] of pattern){
      const o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.value=hz;
      g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.17*volume,t+.02);g.gain.setValueAtTime(.17*volume,t+duration-.035);g.gain.linearRampToValueAtTime(0,t+duration);
      o.connect(g);g.connect(ctx.destination);playing.push(o);o.onended=()=>{playing=playing.filter(x=>x!==o);try{o.disconnect();g.disconnect()}catch{}if(!playing.length)testing=false};o.start(t);o.stop(t+duration+.01);t+=duration+.12;
    }
    return true;
  }
  function tick(){
    let removed=false;for(const [key,v] of entries)if(now()>v.expires){entries.delete(key);removed=true;}
    if(removed&&!entries.size&&!testing)stop();
    if(enabled&&!document.hidden&&ctx?.state==='running'&&!playing.length){
      const due=[...entries.values()].filter(v=>!v.ack&&(!v.sounded||(v.rank===3&&now()-v.last>=15000)));
      if(due.length&&now()-lastPlayed>=1000){const rank=Math.max(...due.map(v=>v.rank));if(sequence(rank)){lastPlayed=now();for(const v of due.filter(v=>v.rank===rank)){v.sounded=true;v.last=lastPlayed}}}
    }
    paint();
  }
  function update(items){
    const keep=new Set();
    for(const h of items){if(!fresh(h)||!h.machine_id)continue;const maxAge=Math.max(60,3*(Number(h.batch_interval_sec)||20))*1000, expires=Math.min(Date.parse(h.timestamp),Date.parse(h.last_cloud_timestamp||h.timestamp))+maxAge;
      const states=Object.entries(h.components).filter(([c])=>['pump','filter'].includes(c)).map(([c,v])=>[c,severity[v?.status]||0]);
      const max=Math.max(0,...states.map(v=>v[1]));const overall=severity[h.maintenance_status]||0;if(overall>max)states.push(['machine',overall]);
      for(const [component,rank] of states){if(!rank)continue;const key=`${h.machine_id}|${component}`,run=h.run_id||'',old=entries.get(key);keep.add(key);
        if(old&&old.run===run&&rank<=old.rank){old.rank=rank;old.expires=expires;}else entries.set(key,{machine:h.machine_id,component,rank,run,expires,ack:false,sounded:false,last:0});
      }
    }
    let removed=false;for(const key of entries.keys())if(!keep.has(key)){entries.delete(key);removed=true;}if(removed&&!entries.size&&!testing)stop();tick();
  }
  function clear(){entries.clear();stop();paint()}
  $('alarmEnable').onclick=async()=>{
    if(enabled&&ctx?.state==='running'){enabled=false;stop();paint();return;}
    try{const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)throw Error('Audio unavailable');ctx=ctx||new Audio();await ctx.resume();if(ctx.state!=='running')throw Error('Audio blocked');enabled=true;for(const v of entries.values())if(!v.ack)v.sounded=false;tick();}catch{enabled=false;paint();$('alarmSoundStatus').textContent='Browser blocked sound. Try again.';}
  };
  $('alarmTest').onclick=()=>{if(sequence(2,true))$('alarmSoundStatus').textContent='Playing test beeps';};
  $('alarmAck').onclick=()=>{for(const v of entries.values())v.ack=true;stop();paint();};
  $('alarmVolume').oninput=e=>{volume=Number(e.target.value)/100;};
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();else tick();});
  window.addEventListener('pagehide',()=>{clear();enabled=false;if(ctx)ctx.close().catch(()=>{});});
  setInterval(()=>{if(!document.hidden)tick();},1000);
  window.HicoreAlarms={update,clear,fresh};paint();
})();
