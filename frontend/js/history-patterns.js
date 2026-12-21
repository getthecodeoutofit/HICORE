// Rebuild observed limit crossings for records saved before evidence was stored.
// Separate machines, sources, load states, invalid intervals and gaps.
window.HistoryPatterns = (()=>{
  const channels={
    vibration_rms_mms:['Pump vibration','mm/s','Pump'],
    pump_vol_eff_index:['Flow vs expected','×','Pump'],
    filter_dp_bar:['Filter pressure drop','bar','Filter'],
    oil_temp_c:['Oil temperature','°C','Oil'],
    oil_level_pct:['Oil level','%','Oil'],
    oil_cleanliness_iso4um:['Oil contamination','ISO est.','Oil']
  }
  const valid=(r,config)=>r?.profile_hash===config.profile_hash&&r.thresholds_hash===config.thresholds_hash&&
    r.sensor_ok===127&&!r.issues?.length&&!r.can_fault
  const loaded=Assessment.loaded
  function hit(r,k,config){
    const rule=config.thresholds?.[k]
    if(!rule||!Number.isFinite(r[k]))return 0
    if(k==='filter_dp_bar'&&(!r.pump_on||r.oil_temp_c<40&&r[k]<config.profile.bypass))return 0
    if(k==='pump_vol_eff_index'&&(!r.pump_on||r.pump_dp_bar<80))return 0
    const [warn,crit,sign]=rule
    return (r[k]-crit)*sign>=0?2:(r[k]-warn)*sign>=0?1:0
  }
  function group(rows,config){
    const series=[...rows].sort((a,b)=>a.ts_epoch_ms-b.ts_epoch_ms),results=[]
    for(const [k,[label,unit,part]] of Object.entries(channels)){
      const [limit,,direction]=config.thresholds[k]
      let record,prior,active=false,first
      for(const r of series){
        const t=r.ts_epoch_ms
        if(!valid(r,config)||!Number.isFinite(r[k])){record=prior=null;active=false;continue}
        if(!prior||prior.asset_id!==r.asset_id||prior.fw_version!==r.fw_version||prior.source!==r.source||
            t-prior.ts_epoch_ms>7500||t<=prior.ts_epoch_ms||loaded(prior)!==loaded(r)){
          active=false
          record=null
        }
        prior=r
        const rank=hit(r,k,config)
        if(!rank){active=false;continue}
        if(!record||(!active&&t-record.start>90000)){
          record={label,unit,part,key:k,limit,direction,start:t,end:t,count:0,runs:0,extreme:r[k],total:0,longest:0,rank:0,loaded:loaded(r)}
          results.push(record)
        }
        if(!active){first=t;record.runs++}
        else record.total+=t-record.end
        active=true
        record.longest=Math.max(record.longest,t-first)
        record.end=t
        record.count++
        record.rank=Math.max(rank,record.rank)
        if((r[k]-record.extreme)*direction>0)record.extreme=r[k]
        record.kind=t-first>=14000?'Sustained':record.runs>=2?'Recurring':record.count===1?'Single reading':'Short run'
      }
    }
    return results.sort((a,b)=>b.end-a.end||b.rank-a.rank)
  }
  return {group,hit,valid,loaded}
})()
