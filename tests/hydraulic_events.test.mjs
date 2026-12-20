import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import model from '../frontend/api/_hydraulic_model.js';
import {features, rigOutlook} from '../frontend/api/_hydraulic.js';
import {excavators} from '../frontend/api/_excavators.js';
import {GET} from '../frontend/api/data.js';

const now=Date.parse('2026-12-20T10:30:00Z');
const fleet=excavators(new URLSearchParams('kind=fleet'),data=>data,now);
const spec=JSON.parse(readFileSync('frontend/spec.json','utf8'));
function bundle(machine, end=now) {
  const {trace,traceFields}=machine.activity;
  const history=trace.slice(-19).map(([ts,...values])=>{
    const d=Object.fromEntries(traceFields.map((k,i)=>[k,values[i]]));
    return {asset_id:'hicore-node-4',ts_epoch_ms:ts-now+end,source:'sim',sensor_ok:127,pump_on:true,
      fw_version:'fixture',profile_hash:spec.profile_hash,thresholds_hash:spec.thresholds_hash,
      flow_lpm:d.oil_flow_lpm,oil_temp_c:d.oil_temperature_c,filter_dp_bar:d.filter_delta_p_bar,
      pump_dp_bar:d.pump_pressure_rise_bar,vibration_rms_mms:d.pump_vibration_rms_mm_s,
      oil_level_pct:d.oil_level_pct,oil_cleanliness_iso4um:d.oil_cleanliness_iso4um};
  });
  return {asset_id:history[0].asset_id,live:history.at(-1),history};
}

test('exactly seven model inputs, profile parity and independent forecast targets',()=>{
  assert.deepEqual(spec.spec.fields,model.fields);
  assert.equal(model.profile,spec.profile_hash);
  assert.equal(model.thresholds,spec.thresholds_hash);
  const expected=['pump_failure','pump_wear','filter_clogging',null,'filter_failure',null,'oil_degradation'];
  for (const [i,m] of fleet.entries()) {
    const b=bundle(m);
    const f=rigOutlook(b,now);
    assert.deepEqual(f,m.hydraulic_outlook);
    assert.equal(Object.keys(f.events).length,5);
    if(expected[i]) assert.equal(f.events[expected[i]].state,'elevated');
    if(expected[i]===null) assert.ok(Object.values(f.events).every(e=>e.state==='low'));
    // No score or scenario leakage through extra fields.
    const altered=b.history.map(r=>({...r,engine_speed_rpm:9999,fuel_lph:900,status:'critical',
      pump_vol_eff_index:0,filter_dp_norm:100,scenario:'normal',h_pump:0,health:0}));
    assert.deepEqual(features(altered),features(b.history));
  }
  assert.equal(fleet[0].hydraulic_outlook.events.pump_wear.state,'indicated');
  assert.equal(fleet[4].hydraulic_outlook.events.filter_clogging.state,'indicated');
  assert.equal(fleet[7].hydraulic_outlook.events.oil_degradation.state,'indicated');
});

test('stale, faulty, wrong-profile, idle and discontinuous windows suppress forecasts',()=>{
  const b=bundle(fleet[0]);
  assert.equal(rigOutlook(b,now+120001),null);
  for (const patch of [{sensor_ok:126},{can_fault:true},{issues:['spike:flow_lpm']},
      {pump_on:false},{asset_id:'hicore-node-5'},{source:'real'},{fw_version:'other'},
      {profile_hash:'unknown'},{thresholds_hash:'unknown'},...model.fields.map(k=>({[k]:null}))]) {
    const row=bundle(fleet[0]);
    Object.assign(row.history[7],patch);
    assert.equal(rigOutlook(row,now),null);
  }
  const sparse=bundle(fleet[0]);
  sparse.history.splice(4,3);
  assert.deepEqual(rigOutlook(sparse,now),rigOutlook(b,now));
  sparse.history.splice(4,2);
  assert.equal(rigOutlook(sparse,now),null);
  for (const patch of [{pump_dp_bar:10},{oil_temp_c:30},{oil_cleanliness_iso4um:360}])
    assert.equal(features(b.history.map(r=>({...r,...patch}))),null);
});

test('dashboard gateway adds the preview only to a compatible rig status',async t=>{
  const source=bundle(fleet[2],Date.now());
  source.prediction={trained:false,model_version:'persistence'};
  const env={HICORE_CLOUD_TOKEN:'fixture',HICORE_WS_URL:'wss://example.invalid',
    HICORE_CLOUD_URL:'https://fixture.execute-api.ap-southeast-2.amazonaws.com/prod',
    HICORE_REGION:'ap-southeast-2',HICORE_MACHINE_IDS:source.asset_id};
  const original=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));
  Object.assign(process.env,env);
  t.after(()=>{for(const [k,v] of Object.entries(original)) if(v===undefined)delete process.env[k];else process.env[k]=v;});
  t.mock.method(globalThis,'fetch',async()=>Response.json(source));
  const res=await GET(new Request('https://example.invalid/api/data?kind=status&machine='+source.asset_id));
  assert.equal(res.status,200);
  const body=await res.json();
  assert.deepEqual(body.prediction,source.prediction);
  assert.equal(body.hydraulic_outlook.events.filter_clogging.state,'elevated');
});
