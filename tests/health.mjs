import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

const spec=JSON.parse(fs.readFileSync('frontend/spec.json','utf8'))
let now=1000000
const env={window:{},HC:{api:{now:()=>now}},fetch:async()=>({json:async()=>spec})}
env.window.HC=env.HC
vm.runInNewContext(fs.readFileSync('frontend/js/sample-data.js','utf8'),env)
vm.runInNewContext(fs.readFileSync('frontend/js/service-forecast.js','utf8'),env)
vm.runInNewContext(fs.readFileSync('frontend/js/rig.js','utf8'),env)
const rig=env.window.Rig
await rig.ready
function input(status,p8,p50,p250){
  const asset_id='hicore-node-4',profile_hash=spec.profile_hash
  const pump={status,probabilities:{8:p8,50:p50,250:p250}}
  return {asset_id,live:{asset_id,ts_epoch_ms:now,status:'healthy',source:'sim',profile_hash,
          thresholds_hash:spec.thresholds_hash,sensor_ok:127},prediction:{profile_hash,asset_id,
          trained:true,observed_ms:now,status,components:{pump}}}
}
for(const [status,p8,p50,p250,expected] of [
  ['healthy',0,.04,.1,100],['healthy',0,.12,.75,75],
  ['warning',.001,.86,.99,50],['warning',0,.01,.03,50],
  ['warning',.62,.92,.99,25],['critical',0,0,0,0]
]){
  const sample=input(status,p8,p50,p250)
  for(let i=0;i<20;i++)assert.equal(rig.map(sample).health,expected)
  assert.equal(rig.map(sample).part_scores.pump,p8)
  now+=5000
}
const sample=input('healthy',0,.01,.1)
sample.live.status='critical'
assert.equal(rig.map(sample).health,0)
sample.live.issues=['flat:flow_lpm']
assert.equal(rig.map(sample).health,null)
now+=120001
assert.equal(rig.map(sample).health,undefined)
assert.equal(rig.map(sample).condition,'nodata')

const h=env.window.Hydraulics
const trained={trained:true}
const lives=[
  ['pump',6032.14,7491.39,9063.61,'7,491 h'],
  ['filter',323.60,545.02,828.16,'545 h'],
  ['oil',1200.89,1650.86,2097.7,'1,651 h']
]
const parts=lives.map(([key,q10,q50,q90,short])=>{
  const time=h.serviceTime(trained,{rul:{q10,q50,q90}})
  assert.equal(time.short,short)
  assert.equal(time.range[1],q90)
  return {key,rank:0,time}
})
const summary=h.hydraulicOverview({parts,stopped:true,archived:true})
assert.equal((summary.match(/class="life-point"/g)||[]).length,3)
assert.equal((summary.match(/class="life-interval"/g)||[]).length,3)
assert.match(summary,/9,100 h/)
assert.doesNotMatch(summary,/Out of range|NaN|Infinity/)
assert.equal(h.serviceTime({trained:false},{rul_h:7491}),null)
assert.equal(h.serviceTime(trained,{rul_h:null}),null)
assert.equal(h.serviceTime(trained,{rul_h:0}).mid,0)
assert.match(h.phase({model_version:'seven-warmup',reason:'Learning normal operation (3/8)'}),/3 of 8/)
assert.equal(h.phase({trained:true,model_version:'hicore-7-xgb-lstm-30s-f339c03fdfe5-cal2'}),'Calibrated')
const filter={probabilities:{8:0,50:0,250:.006,1000:.99912},rul_h:545.02}
assert.equal(h.healthBand(0,{filter}),95)
assert.equal(h.healthBand(2,{filter}),0)
const earlier={...trained,asset_id:'hicore-node-2',stream:'sim/compact-7-v1',
  profile_hash:spec.profile_hash,thresholds_hash:spec.thresholds_hash,
  model_version:'hicore-7-xgb-lstm-30s-f339c03fdfe5-cal2',observed_ms:1797993571555,components:{filter}}
assert.equal(h.lifeHistory(earlier).length,1)
assert.equal(h.lifeHistory(earlier).length,1)
assert.equal(h.lifeHistory({...earlier,observed_ms:earlier.observed_ms+5000,asset_id:'hicore-node-3'}).length,1)
assert.equal(h.lifeHistory({...earlier,observed_ms:earlier.observed_ms+5000,stream:'different'}).length,1)
assert.equal(h.lifeHistory({...earlier,observed_ms:earlier.observed_ms+5000,model_version:'different'}).length,1)

const pump={health_score:53,status:'warning',rul_h:2716,evidence:{timing:'withheld'}}
const flagged={trained:true,components:{pump},events:{pump_wear:{state:'low',hours:250,by_horizon_score:.13002},pump_failure:{state:'low',hours:250,by_horizon_score:.00057}}}
assert.equal(h.healthBand(1,{pump},flagged),53)
assert.equal(h.healthBand(1,{pump,filter:{health_score:17}},flagged),17)
const time=h.serviceTime(flagged,pump)
assert.equal(time.mid,2716)
assert.equal(time.noDeadline,true)
assert.equal(h.eventView(flagged,'pump_wear').advisory,true)
assert.equal(h.eventView(flagged,'pump_wear').when,'250 h risk score 13/100')
assert.equal(h.eventView(flagged,'pump_failure').when,'250 h risk score 0.057/100')
assert.match(h.render(time,pump,1,false,'pump'),/2,716 h.*Plan a pump inspection/)
assert.doesNotMatch(h.render(time,pump,1,false,'pump'),/Low risk|routine checks/)
const urgent=h.serviceTime(trained,{status:'critical',rul_h:678.34})
assert.equal(urgent.noDeadline,true)
assert.match(h.render(urgent,{status:'critical',inspect_now:true},2,false,'pump'),/678 h.*0 h to inspection/)
assert.equal(h.readingIssue({pump_dp_bar:400,flow_lpm:323.7},spec).includes('profile'),true)
assert.equal(h.readingIssue({pump_dp_bar:0,flow_lpm:300},spec).includes('zero'),true)

const record={asset_id:'hicore-node-2'}
const wearReport={trained:true,components:{pump:{status:'warning'}},events:{pump_wear:{state:'indicated'}},
  patterns:{pump:[
    {field:'vibration_rms_mms',active:true,persistent:true,current:4.552,extreme:4.69,limit:4.5,hits:9,episodes:3,longest_s:30.1,total_s:30.1,window_s:90.3},
    {field:'pump_vol_eff_index',active:false,current:0.908,extreme:0.866,limit:0.9,hits:13,episodes:1,longest_s:60.2,total_s:60.2,window_s:90.3}
  ]}}
const [owner,mechanic]=h.guidance(wearReport,record,'pump',true).split('<details')
assert.match(owner,/Signs of pump wear/)
assert.match(owner,/High 3 times in 90 seconds, including the last reading/)
assert.match(owner,/Low for 1 minute, then back in range/)
assert.match(owner,/Book a pump inspection/)
assert.doesNotMatch(owner,/mm\/s|×|now/)
assert.match(mechanic,/sensor mount.*4\.69 mm\/s.*0\.87 ×/)
const urgentReport={...wearReport,components:{pump:{status:'critical'}}}
assert.match(h.guidance(urgentReport,record,'pump'),/Inspect the pump now/)
assert.doesNotMatch(h.guidance({...wearReport,events:{}},record,'pump'),/Signs of pump wear|slow lifting/)
assert.equal(h.guidance({components:{pump:{status:'healthy'}}},record,'pump'),'')
