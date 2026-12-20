import test from 'node:test';
import assert from 'node:assert/strict';
import {excavators} from '../frontend/api/_excavators.js';
import {GET} from '../frontend/api/data.js';
import api from '../api/data.js';

const now = Date.parse('2026-12-20T10:30:03Z');
const read = (query, time=now) => excavators(new URLSearchParams('source=demo&kind='+query),
  (data,status=200)=>({status,data}),time);
const fleet = read('fleet').data;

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
    assert.equal(a.trace.at(-1)[1],r.pump_pressure_rise_bar);
    assert.ok(Math.abs(r.filter_inlet_pressure_bar_g-r.filter_outlet_pressure_bar_g-r.filter_delta_p_bar)<1e-7);
    assert.ok(Math.abs(r.pump_outlet_pressure_bar_g-r.pump_inlet_pressure_bar_g-r.pump_pressure_rise_bar)<1e-7);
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
    assert.ok(d.load_pct>=0 && d.load_pct<=100 && d.fuel_lph>=0);
    assert.ok(d.engine_speed_rpm>=780 && d.engine_speed_rpm<2100);
  }
  const previous=read(q+'&before='+(rows.at(-1).ts_epoch_ms-1)).data;
  assert.equal(previous[0].ts_epoch_ms,rows.at(-1).ts_epoch_ms-5000);
  assert.deepEqual(read(q+'&before='+stamp,now+30000).data,rows);
  assert.deepEqual(read(q+'&before='+(now-30*86400000)).data,[]);
  const parked=read('status&machine=SEM-0012',Date.parse('2026-12-20T16:00:00Z')).data;
  assert.equal(parked.activity.phase,'Parked');
  assert.equal(parked.readings.engine_speed_rpm,0);
  assert.equal(parked.activity.fuel,0);
  const estimates=read('predictions&machine=SEM-0012').data;
  assert.ok(estimates[0].service_max_h>estimates[0].service_min_h);
  assert.equal(estimates[0].ts_epoch_ms-estimates[1].ts_epoch_ms,900000);
});
test('service affects this demo scenario from completion forward without mutating the common fleet',()=>{
  const q='&machine=SEM-0010&service=SEM-0010.'+(now-60000);
  assert.equal(read('status'+q).data.condition,'ok');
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
