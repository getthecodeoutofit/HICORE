import test from 'node:test';
import assert from 'node:assert/strict';
import {excavators} from '../frontend/api/_excavators.js';
import {GET} from '../frontend/api/data.js';
import api from '../api/data.js';

const now = Date.parse('2026-12-20T10:30:03Z');
const read = (query, time=now) => excavators(new URLSearchParams('source=demo&kind='+query),
  (data,status=200)=>({status,data}),time);
const fleet = read('fleet').data;
const signals = ['oil_flow_lpm','oil_temperature_c','filter_delta_p_bar','pump_pressure_rise_bar',
  'oil_level_pct','pump_vibration_rms_mm_s','oil_cleanliness_iso4um'];

test('unique demo assets, named worksites and matching fleet/detail samples',()=>{
  assert.equal(fleet.length,8);
  for (const key of ['name','serial','unit','id']) assert.equal(new Set(fleet.map(r=>r.machine[key])).size,8);
  assert.equal(new Set(fleet.map(r=>r.machine.site.id)).size,6);
  assert.deepEqual(new Set(fleet.map(r=>r.condition)),new Set(['ok','plan','act']));
  for (const row of fleet) {
    const {machine_id:id,machine:m,activity:a,readings:r}=row;
    assert.deepEqual(row,read('status&machine='+id).data);
    assert.equal(m.id,id);
    assert.ok(row.simulation_only && row.source==='demo');
    assert.ok(m.site.lat>8 && m.site.lat<36 && m.site.lon>68 && m.site.lon<98);
    assert.ok(m.site.address && m.site.mechanic && m.zone && m.task);
    assert.equal(row.health_daily.length,30);
    assert.equal(row.health_daily.at(-1),row.health);
    assert.equal(Math.round(100*(1-Math.max(...Object.values(row.part_scores)))),row.health);
    assert.equal(a.trace.length,37);
    assert.equal(a.trace.at(-1)[0]-a.trace[0][0],180000);
    assert.deepEqual(Object.keys(r),signals);
    assert.deepEqual(Object.keys(row.normal),signals);
    assert.deepEqual(a.traceFields,signals);
    assert.deepEqual(a.trace.at(-1).slice(1),signals.map(k=>r[k]));
    assert.deepEqual(Object.keys(a),['phase','traceFields','trace']);
    assert.ok(a.trace.every((x,i)=>x.every(Number.isFinite) && (!i||x[0]-a.trace[i-1][0]===5000)));
  }
});
test('archive reproduces the current sample, operational phases, shifts and exclusive older pages',()=>{
  const id='SEM-0010', q='history&machine='+id;
  const rows=read(q).data;
  assert.equal(rows.length,120);
  const stamp=rows[0].ts_epoch_ms;
  assert.equal(stamp,Date.parse(fleet[0].assessed_at));
  for (const [k,v] of Object.entries(fleet[0].readings)) assert.equal(rows[0][k],v);
  assert.equal(new Set(rows.map(x=>x.phase)).size,6);
  for (const d of rows) {
    assert.deepEqual(Object.keys(d),['asset_id','ts_epoch_ms','source','simulation_only','status','health','phase',...signals]);
    assert.ok(d.pump_pressure_rise_bar>0 && d.pump_pressure_rise_bar<=400);
    assert.ok(d.filter_delta_p_bar>=0 && d.filter_delta_p_bar<=6);
  }
  const previous=read(q+'&before='+(rows.at(-1).ts_epoch_ms-1)).data;
  assert.equal(previous[0].ts_epoch_ms,rows.at(-1).ts_epoch_ms-5000);
  assert.deepEqual(read(q+'&before='+stamp,now+30000).data,rows);
  assert.deepEqual(read(q+'&before='+(now-30*86400000)).data,[]);
  const parked=read('status&machine=SEM-0012',Date.parse('2026-12-20T16:00:00Z')).data;
  assert.equal(parked.activity.phase,'Parked');
  assert.equal(parked.readings.oil_flow_lpm,0);
  assert.equal(parked.readings.filter_delta_p_bar,0);
  assert.equal(parked.readings.pump_pressure_rise_bar,0);
  assert.equal(parked.hydraulic_outlook,null);
  const estimates=read('predictions&machine=SEM-0012').data;
  assert.deepEqual(estimates[0].hydraulic_outlook.events,fleet[2].hydraulic_outlook.events);
  assert.ok(estimates[0].service_max_h>estimates[0].service_min_h);
  assert.equal(estimates[0].ts_epoch_ms-estimates[1].ts_epoch_ms,900000);
});
test('service affects this demo scenario from completion forward without mutating the common fleet',()=>{
  const q='&machine=SEM-0010&service=SEM-0010.'+(now-60000);
  assert.equal(read('status'+q).data.condition,'ok');
  assert.equal(read('status'+q).data.hydraulic_outlook,null);
  const repaired=read('status'+q,now+60000).data;
  assert.ok(Object.values(repaired.hydraulic_outlook.events).every(e=>e.state==='low'));
  const history=read('history'+q).data;
  assert.equal(history[0].status,'ok');
  assert.equal(history[14].status,'act');
  assert.equal(read('status&machine=SEM-0010').data.condition,'act');
});
test('both gateways serve demo requests locally, validate cursors and reject writes',async t=>{
  t.mock.method(globalThis,'fetch',()=>assert.fail('Demo called an upstream service'));
  const get=q=>GET(new Request('https://test.invalid/api/data?source=demo&kind='+q));
  assert.equal((await get('status&machine=hicore-node-1')).status,404);
  assert.equal((await get('history&machine=SEM-0010&before=invalid')).status,400);
  assert.equal((await get('fleet&service=unknown')).status,400);
  assert.equal((await get('fleet&kind=history')).status,400);
  assert.equal((await get('socket')).status,404);
  const res={headers:{},setHeader(k,v){this.headers[k.toLowerCase()]=v},status(n){this.code=n;return this},
    send(v){this.data=JSON.parse(v)},json(v){this.data=v}};
  const req={method:'GET',query:{kind:'fleet',source:'demo'},headers:{}};
  await api(req,res);
  assert.equal(res.code,200);
  assert.equal(res.data.length,8);
  assert.equal(res.headers['cache-control'],'no-store');
  assert.ok(Number(res.headers['x-hicore-server-time'])>0);
  await api({...req,method:'POST'},res);
  assert.equal(res.code,405);
});
