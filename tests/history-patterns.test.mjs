import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const config=JSON.parse(readFileSync(new URL('../frontend/spec.json',import.meta.url)))
const ctx={}
ctx.window=ctx
for(const file of ['assessment','history-patterns']){
  runInNewContext(readFileSync(new URL('../frontend/js/'+file+'.js',import.meta.url),'utf8'),ctx)
}
const {Assessment,HistoryPatterns}=ctx
const id='hicore-node-1'
const row=(v,i)=>({asset_id:id,source:'real',fw_version:'wroom-v6-pp',pump_on:true,
  ts_epoch_ms:1797847855000+i*5000,profile_hash:config.profile_hash,thresholds_hash:config.thresholds_hash,
  sensor_ok:127,flow_lpm:250,oil_temp_c:60,filter_dp_bar:0.4,pump_dp_bar:210,
  oil_level_pct:80,oil_cleanliness_iso4um:15,vibration_rms_mms:v})
const find=rows=>HistoryPatterns.group(rows,config).filter(e=>e.key==='vibration_rms_mms')

test('history measures durations across observed hits and distinguishes recurring spikes from a sustained run',()=>{
  const sequence=[5,1,6,6,1,7,1].map(row)
  const [e]=find(sequence.reverse())
  assert.equal(e.runs,3)
  assert.equal(e.kind,'Recurring')
  assert.equal(e.extreme,7)
  assert.equal(e.longest,5000)
  assert.equal(e.total,5000)
  const [s]=find([5,1,6,6,6,6].map(row))
  assert.equal(s.kind,'Sustained')
  assert.equal(s.longest,15000)
  assert.equal(find([row(8,0)])[0].total,0)
  assert.equal(find([row(1,0)]).length,0)
})

test('history splits missing, out-of-load, invalid, changed-source and cross-machine samples',()=>{
  const a=row(5,0),b=row(5,1)
  for(const delta of [{source:'sim'},{fw_version:'other'},{asset_id:'hicore-node-2'},
    {pump_on:false},{flow_lpm:0},{oil_temp_c:39},{pump_dp_bar:79},{ts_epoch_ms:a.ts_epoch_ms+7501}]){
    assert.equal(find([a,{...b,...delta}]).length,2)
  }
  for(const delta of [{sensor_ok:123},{can_fault:true},{issues:['bad']},{profile_hash:'other'},{thresholds_hash:'other'}]){
    assert.equal(find([{...a,...delta}]).length,0)
  }
  const v=HistoryPatterns.group([row(1,0),row(1,1)].map((r,i)=>({...r,oil_level_pct:i?23:32})),config)
  assert.equal(v[0].extreme,23)
  assert.equal(v[0].rank,2)
})

test('saved assessments require the right input, time, stream, model and calibration',()=>{
  const r=row(2,0)
  const p={asset_id:id,trained:true,stream:'real/wroom-v6-pp',profile_hash:r.profile_hash,thresholds_hash:r.thresholds_hash,
    model_version:'hicore-7-xgb-lstm-30s-check',observed_ms:r.ts_epoch_ms,events:{},curve:[{hours:8,flow_lpm:[220,230,240]}]}
  assert.equal(Assessment.matches(p,r,id),true)
  for(const delta of [{asset_id:'hicore-node-4'},{ts_epoch_ms:r.ts_epoch_ms-1},{fw_version:'other'},
    {profile_hash:'wrong'},{thresholds_hash:'old'},{flow_lpm:0},{oil_temp_c:32},{can_fault:true},{sensor_ok:0}]){
    assert.equal(Assessment.matches(p,{...r,...delta},id),false)
  }
  assert.equal(Assessment.matches({...p,trained:false},r,id),false)
  assert.equal(Assessment.matches({...p,model_version:'persistence'},r,id),false)
  assert.equal(Assessment.matches({...p,curve:[]},r,id),false)
  assert.equal(Assessment.values(p,'flow_lpm')[0].v[1],230)
  assert.equal(Assessment.values(p,'oil_level_pct').length,0)
  assert.equal(Assessment.reason(null,{...r,flow_lpm:0}),'Waiting for flow')
  assert.match(Assessment.model(p),/30 s/)
  assert.match(Assessment.model({...p,model_version:'hicore-7-xgb-lstm-b88cd780f5da'}),/90 s/)
})
