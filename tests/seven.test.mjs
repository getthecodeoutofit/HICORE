import assert from 'node:assert/strict'
import test from 'node:test'
import {GET} from '../frontend/api/data.js'
import {randomBytes} from 'node:crypto'

test('only aligned healthy streams can supply a hybrid forecast',async t=>{
  const asset_id='hicore-node-2', now=Date.now(), common={asset_id,profile_hash:'profile',thresholds_hash:'rules'}
  Object.assign(process.env,{HICORE_WS_URL:'wss://example.invalid/prod',HICORE_CLOUD_TOKEN:randomBytes(32).toString('hex'),HICORE_CLOUD_URL:'https://example.execute-api.ap-southeast-2.amazonaws.com/prod',HICORE_REGION:'ap-southeast-2',HICORE_MACHINE_IDS:asset_id})
  const prediction={...common,observed_ms:now,stream:'sim/compact-7-v1',model_version:'hicore-7-xgb-lstm-test',trained:true,events:{pump_wear:{hours:250}}}
  const live={...common,ts_epoch_ms:now,source:'sim',fw_version:'compact-7-v1',pump_on:true,sensor_ok:127,issues:[]}
  const bundle={asset_id,live,prediction}
  t.mock.method(global,'fetch',async()=>Response.json(bundle))
  const get=async k=>(await GET(new Request('https://example.invalid/api/data?kind='+k+'&machine='+asset_id))).json()
  assert.deepEqual(await get('forecast'),prediction)
  assert.deepEqual((await get('status')).hydraulic_outlook.events,prediction.events)
  for(const change of [{ts_epoch_ms:now-121000},{pump_on:false},{source:'real'},{sensor_ok:123},{issues:['flat:flow_lpm']},{profile_hash:'other'},{thresholds_hash:'other'},{asset_id:'hicore-node-3'}]){
    bundle.live={...live,...change}
    assert.equal(await get('forecast'),null)
    assert.equal((await get('status')).hydraulic_outlook,null)
  }
  bundle.live=live
  bundle.prediction={...prediction,observed_ms:now-16000}
  assert.equal(await get('forecast'),null)
})
