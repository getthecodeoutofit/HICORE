import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {USERS, HC, SITE_OF} from '../api/_fleet.js';
import * as sessions from '../api/session.js';
import * as records from '../api/records.js';
import * as maintenance from '../frontend/api/maintenance.js';
import data from '../api/data.js';

const origin='https://dashboard.example';
function request(route, payload, token) {
  const init={headers:{origin,'content-type':'application/json'}};
  if(token) init.headers.authorization='Bearer '+token;
  if(payload) Object.assign(init,{method:'POST',body:JSON.stringify(payload)});
  return new Request(origin+'/api/'+route,init);
}

test('The dashboard loads all local scripts and exposes four roles',()=>{
  const root=new URL('../frontend/',import.meta.url);
  const html=readFileSync(new URL('index.html',root),'utf8');
  for(const [,path] of html.matchAll(/<script[^>]* src="([^"]+)"/g))
    assert.ok(existsSync(new URL(path,root)),path);
  assert.deepEqual([...new Set(USERS.map(u=>u.role))].sort(),['admin','customer','mechanic','site']);
  const manager=USERS.find(u=>u.site==='lab');
  const visible=Object.entries(SITE_OF).filter(([id,s])=>HC.auth.sees(manager,{id,s}));
  assert.deepEqual(visible.map(([id])=>id),[1,2,3,4,5].map(i=>'hicore-node-'+i));
});

test('Offline fleet and status preserve each of the five asset IDs',async()=>{
  delete process.env.HICORE_CLOUD_URL;
  delete process.env.HICORE_WS_URL;
  async function read(query){
    let result;
    const res={setHeader(){},status(n){assert.equal(n,200);return this},
      json(value){result=value},send(value){result=JSON.parse(value)}};
    await data({method:'GET',query,headers:{}},res);
    return result;
  }
  const fleet=await read({kind:'fleet'});
  assert.equal(fleet.length,5);
  for(const [i,row] of fleet.entries()){
    assert.equal(row.asset_id,'hicore-node-'+(i+1));
    assert.deepEqual(await read({kind:'status',machine:row.asset_id}),row);
    assert.equal(row.live,null);
  }
  const demo=await read({kind:'fleet',source:'demo'});
  assert.ok(demo.length && demo.every(r=>r.simulation_only && r.source==='demo'));
});

test('Signed manager logs reach their owner and assigned mechanic, isolated from other sites and customers', async t=>{
  Object.assign(process.env,{AWS_ROLE_ARN:'arn:aws:iam::000000000000:role/test',
    VERCEL_OIDC_TOKEN:'fixture',HICORE_CLOUD_TOKEN:'fixture',HICORE_SIGNIN_PASSWORD:'test-only'});
  const rows=new Map();
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    if(String(url).startsWith('https://sts.'))return Response.json({AssumeRoleWithWebIdentityResponse:{
      AssumeRoleWithWebIdentityResult:{Credentials:{AccessKeyId:'test',SecretAccessKey:'test',SessionToken:'test'}}}});
    const input=JSON.parse(options.body);
    const key=item=>item.tenant.S+'/'+item.record.S;
    if(input.Item){rows.set(key(input.Item),input.Item);return Response.json({});}
    if(input.Key)return Response.json({Item:rows.get(key(input.Key))});
    const tenant=input.ExpressionAttributeValues[':t'].S;
    return Response.json({Items:[...rows.values()].filter(row=>row.tenant.S===tenant)});
  });
  async function login(email){
    const res=await sessions.POST(request('session',{email,password:'test-only'}));
    assert.equal(res.status,200);
    return (await res.json()).pass;
  }
  const manager=await login('lab@sem.example'), owner=await login('jason@sem.example');
  const other=await login('aravind@smn.example'), chennai=await login('murugan@sem.example');
  const mech=await login('shyam@mech.hicore.example');
  const read=async pass=>(await (await records.GET(request('records',null,pass))).json()).items;
  const post=async (pass,body,status=200)=>{
    const res=await records.POST(request('records',body,pass));
    assert.equal(res.status,status,JSON.stringify(body));
    return (await res.json()).items;
  };
  const m='hicore-node-2',day=new Date(Date.now()+19800000).toISOString().slice(0,10);
  const entry={op:'log',m,day,log:{work:'dig',load:'normal',checks:['oil','invalid'],oil:2,down:50}};
  await post(null,entry,401);
  await post(owner,entry,403);
  await post(chennai,entry,403);
  await post(manager,{...entry,m:'SEM-0001'},403);
  await post(manager,{op:'day',day,log:{ground:'wet',dust:'high'}});
  const [log]=await post(manager,entry);
  assert.equal(log.d.by,'Deepak');
  assert.deepEqual(log.d.checks,['oil']);
  assert.equal(log.d.down,undefined);
  const report='RP-123456789abc';
  await post(manager,{op:'report',m,id:report,f:'noise',note:'Unusual noise'});
  assert.deepEqual((await read(owner)).map(r=>r.k),['day','log','report']);
  for (const pass of [other,chennai,mech]) assert.deepEqual(await read(pass),[]);
  const id='JB-TEST';
  const book={id,m,task:'Inspect',s:'sched',due:day,mech:'M-01',who:'Shyam'};
  const writeJob=async(value,rev=null)=>{
    const r=await maintenance.POST(request('maintenance',[{customer:'SEM',key:'job#'+id,value,rev}]));
    assert.equal(r.status,200);
    return (await r.json())[0].rev;
  };
  const rev=await writeJob(book);
  await post(manager,{op:'free',m,id,v:false});
  assert.equal((await read(mech)).find(r=>r.k==='free').d.v,false);
  await post(other,{op:'mark',m,id:report,s:'seen'},403);
  await post(owner,{op:'mark',m,id:report,s:'seen'});
  const done={...book,s:'done',done:day};
  await writeJob(done,rev);
  await post(manager,{op:'free',m,id,v:true},409);
  await post(mech,{op:'cost',m,id,v:5200});
  assert.equal((await read(owner)).find(r=>r.k==='cost').d.v,5200);
  assert.equal((await read(manager)).some(r=>r.k==='cost'),false);
  const result=await (await maintenance.GET(request('maintenance'))).json();
  assert.equal(result.length,1);
  assert.deepEqual(result[0].value,done);
});

test('All machines use the supplied dashboard and one six-tab detail view',()=>{
  const html=readFileSync(new URL('../frontend/index.html',import.meta.url),'utf8');
  const machine=html.split('data-v="machine"')[1].split('data-v="jobs"')[0];
  const tabs=[...machine.matchAll(/<section data-t="([^"]+)" role="tabpanel"/g)].map(m=>m[1]);
  assert.deepEqual(tabs,['signs','parts','wait','svc','read','info']);
  for (const view of ['login','home','customers','rig','today','sites','machine','jobs','cal','mechs','alerts','service','costs','history','units','data','site']) {
    assert.ok(html.includes('data-v="'+view+'"'),view);
  }
  assert.doesNotMatch(html,/archive\.js|pipeline\.css|id="rig-controls"|id="nodes"|data-v="shift"/);
  assert.ok(html.includes('id="history-type"'));
});
