import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import proxy from '../api/fleet.js';

const read=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');
const fakeBrowser=()=>({
  URLSearchParams,location:{search:''},document:{documentElement:{dataset:{}},addEventListener(){}},
  matchMedia:()=>({matches:false}),console
});
const library=vm.runInNewContext(read('directory.js')+read('packets.js')+';({Directory,Packets})',fakeBrowser());
const {Directory,Packets}=library;
test('all sample accounts and locations have the expected coverage',()=>{
  const people=Directory.all;
  assert.equal(people.length,12);
  assert.equal(new Set(people.map(m=>m.id)).size,12);
  for(const i of Directory.admin.sites){
    assert.equal(Directory.customers.filter(p=>p.sites.includes(i)).length,1);
    assert.ok(Directory.covers(i).length>0);
  }
  assert.equal(Directory.covers(6)[0].id,'ravi');
  assert.equal(Directory.byId('aravind').sites.join(','),'3');
  assert.equal(Directory.byId('jason').sites.join(','),'0,1,2');
});
test('IST time slots, machine and technician conflicts',()=>{
  const {atSlot,istTime,istDate,overlapping}=vm.runInNewContext(read('directory.js')+read('portal.js')+
    `;const source='demo',jobs=[{machine:2,source,tech:'Arun Murugan',dueAt:'2026-12-01T05:00:00Z',id:'visit'}];
    ({atSlot,istTime,istDate,overlapping})`,fakeBrowser());
  const slot=atSlot('2026-12-01','10:30');
  assert.equal(slot,'2026-12-01T05:00:00.000Z');
  assert.equal(istTime(slot),'2026-12-01T10:30');
  assert.equal(istDate('2026-11-30T19:00:00Z'),'2026-12-01');
  assert.ok(overlapping(3,'Arun Murugan',slot));
  assert.ok(overlapping(2,'Ghanshyam',slot));
  assert.ok(!overlapping(2,'Arun Murugan',slot,'visit'));
  assert.ok(!overlapping(3,'Arun Murugan',atSlot('2026-12-01','11:30')));
});
test('packet checker separates each input schema',()=>{
  const {v2Sample,simulatedRows}=vm.runInNewContext(read('data.js').split('const byId=')[0]+';({v2Sample,simulatedRows})');
  const p={machine_id:'sim-02',source:'simulated',seq:1,run_id:'test',telemetry_schema:'hicore-v9-sim',timestamp:new Date().toISOString(),expires_at:Date.now()/1000+600,...simulatedRows['sim-02']};
  assert.equal(Packets.check('fleet','sim-02',p).length,0);
  assert.ok(Packets.check('fleet','sim-01',p).length);
  assert.ok(Packets.check('esp','sim-02',p).length);
  assert.ok(Packets.check('fleet','sim-02',{...p,expires_at:0}).length);
  assert.equal(Packets.check('esp','mvp-01',{machine_id:'mvp-01',source:'esp32',seq:1,run_id:'rig',ldr_raw:0}).length,0);
  assert.equal(Packets.check('v2','EX-037',v2Sample).length,0);
  assert.ok(Packets.check('v2','EX-037',{...v2Sample,route:'EX-037'}).length);
  assert.ok(Packets.check('v2','EX-037',{...v2Sample,sensors:{}}).length);
});
test('only authorized staff may access shared jobs and only an admin may change settings',async t=>{
  const team='unit-test-team-access', admin='unit-test-administrator';
  process.env.HICORE_URL='https://example.execute-api.ap-southeast-2.amazonaws.com/fleet';
  process.env.HICORE_KEY='test';
  delete process.env.HICORE_ADMIN;
  delete process.env.HICORE_TEAM;
  process.env.HICORE_DEMO_OPEN='true';
  const stored=[{id:'regular',source:'cloud',machine:0},{id:'demo-1-replay',source:'cloud',machine:0}];
  const upstream=t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(options.headers.Authorization,'test');
    assert.equal(options.headers['x-hicore-access'],undefined);
    if(options.method==='POST'&&new URL(url).searchParams.get('op')==='job')stored.push(JSON.parse(options.body));
    return {ok:true,status:200,json:async()=>({items:stored.slice(),cursor:'next'})};
  });
  async function request(src,op,body,credential,host='same-origin'){
    const req={query:{src,op,machine:'sim-01'},method:body?'POST':'GET',body,
      headers:{'x-hicore-access':credential,'content-type':'application/json','sec-fetch-site':host,'x-hicore-demo':'1'}};
    const res={setHeader(){},status(n){this.code=n;return this},json(d){this.data=d},end(){}};
    await proxy(req,res);
    return res;
  }
  const settings={batch:30,interval:1,refresh:5,daily:8,stale:10,risk:50,drift:20};
  const job={id:'test-visit',source:'cloud',machine:0,component:'Oil filter',task:'Check',photos:[]};
  for(const credential of [undefined,'',team,admin]){
    assert.equal((await request('cloud','job',job,credential)).code,401);
    assert.equal((await request('cloud','settings',settings,credential)).code,401);
    assert.equal((await request('cloud','jobs',undefined,credential)).code,401);
  }
  process.env.HICORE_TEAM=team;
  process.env.HICORE_ADMIN=admin;
  assert.equal((await request('cloud','access',{},team)).data.level,'team');
  assert.equal((await request('cloud','access',{},admin)).data.level,'admin');
  assert.equal((await request('cloud','settings',settings,team)).code,403);
  assert.equal((await request('cloud','settings',settings)).code,401);
  assert.equal((await request('cloud','job',job)).code,401);
  assert.equal((await request('cloud','job',job,team,'cross-site')).code,403);
  assert.equal((await request('demo','job',job,admin)).code,400);
  assert.equal((await request('tour','job',job,admin)).code,400);
  assert.equal((await request('cloud','job',{...job,id:'sample-j'},admin)).code,400);
  assert.equal((await request('cloud','settings',{...settings,batch:2},admin)).code,400);
  assert.equal(upstream.mock.callCount(),0);
  assert.equal((await request('cloud','job',job,team)).code,200);
  assert.equal((await request('cloud','settings',settings,admin)).code,200);
  assert.equal((await request('cloud','forecast')).code,200);
  assert.equal((await request('cloud','history')).code,200);
  const result=await request('cloud','jobs',undefined,team);
  assert.equal(result.data.cursor,'next');
  assert.deepEqual(result.data.items.map(x=>x.id),['regular','test-visit']);
  process.env.HICORE_DEMO_OPEN='false';
  assert.equal((await request('cloud','job',job,team)).code,403);
  assert.equal((await request('cloud','jobs',undefined,team)).code,403);
  assert.equal((await request('cloud','settings',settings,admin)).code,403);
  assert.equal((await request('esp','live')).code,403);
});
