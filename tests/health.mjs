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
