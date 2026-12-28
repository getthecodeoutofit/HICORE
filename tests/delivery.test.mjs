import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'
import {webcrypto} from 'node:crypto'
import gateway from '../api/data.js'

const source=file=>readFileSync(new URL('../frontend/'+file,import.meta.url),'utf8')
const config=JSON.parse(source('spec.json'))
const run=(context,file)=>vm.runInNewContext(source('js/'+file+'.js'),context)

test('gateway to dashboard isolates nodes, CAN faults, offline packets and invalid forecasts',async t=>{
  const ids=[1,2,3,4,5].map(i=>'hicore-node-'+i)
  const now=Date.now()-1000
  const rows=ids.map((asset_id,i)=>{
    const common={asset_id,profile_hash:config.profile_hash,thresholds_hash:config.thresholds_hash}
    const values=Object.fromEntries(config.spec.fields.map((k,n)=>[k,[65,120+i,17,82,2,.8,180][n]]))
    const live={...common,...values,ts_epoch_ms:now,status:'healthy',source:i?'sim':'real',fw_version:'test',pump_on:true,sensor_ok:127}
    const prediction={...common,observed_ms:now,stream:live.source+'/test',trained:true,events:{},
      model_version:'hicore-7-xgb-lstm-test',components:{}}
    return {asset_id,live,prediction,history:[]}
  })
  Object.assign(process.env,{HICORE_CLOUD_TOKEN:'fixture',HICORE_WS_URL:'wss://example.invalid',
    HICORE_MACHINE_IDS:ids.join(','),HICORE_REGION:'ap-southeast-2',
    HICORE_CLOUD_URL:'https://example.execute-api.ap-southeast-2.amazonaws.com/prod'})
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    assert.equal(opts.headers['x-api-key'],'fixture')
    assert.equal(new URL(url).pathname,'/prod/fleet')
    return Response.json(rows)
  })
  const ctx={URLSearchParams,HC:{},fetch:async url=>{
    if(url==='spec.json')return Response.json(config)
    let status,body
    const headers=new Headers()
    await gateway({method:'GET',headers:{},query:Object.fromEntries(new URL(url,'https://example.invalid').searchParams)},
      {setHeader:(k,v)=>headers.set(k,v),status(n){status=n;return this},send(x){body=x},json(x){body=JSON.stringify(x)}})
    return new Response(body,{status,headers})
  }}
  ctx.window=ctx
  for(const name of ['sample-data','service-forecast','rig','api'])run(ctx,name)
  const get=async()=>(await ctx.HC.api.get('fleet')).data
  const first=await get()
  assert.deepEqual(Array.from(first,x=>x.machine_id),ids)
  assert.ok(first.every(x=>x.bundle.online && x.bundle.currentForecast))
  const bad={...rows[0].live,can_fault:true,sensor_ok:0}
  rows[0].live=null
  rows[0].history=[bad]
  rows[1].prediction.observed_ms+=600000
  rows[2].live.flow_lpm=null
  rows[3].prediction.asset_id=ids[4]
  const last=rows[4]
  rows[4]=null
  const next=await get()
  assert.equal(next[0].bundle.online,false)
  assert.match(ctx.Rig.lastFault(next[0].bundle),/CAN communication fault/)
  for(const x of next.slice(0,4))assert.equal(x.bundle.currentForecast,null)
  rows[1].prediction.observed_ms=now
  rows[4]=last
  rows.unshift(null)
  const recovered=await get()
  assert.equal(recovered[2].bundle.currentForecast.asset_id,ids[1])
  assert.equal(recovered[5].bundle.live.flow_lpm,124)
})

test('site outbox survives two tabs, maintenance delay, invalid replies and edits in flight',async()=>{
  const storage=()=>Object.create({getItem(k){return this[k]??null},setItem(k,v){this[k]=v},removeItem(k){delete this[k]}})
  const dev=storage()
  function tab(email) {
    const ctx={crypto:webcrypto,localStorage:dev,sessionStorage:storage(),addEventListener(){},
      HC:{auth:{user:()=>({email})}},setTimeout(){},clearTimeout(){}}
    ctx.sessionStorage.setItem('hicore-pass',email)
    ctx.window=ctx
    run(ctx,'records')
    return ctx.HC.records
  }
  const site=tab('site'),tech=tab('tech')
  site.later('log',{v:1},'log|1')
  tech.later('cost',{v:5000},'cost|2')
  assert.equal(tab('site').waiting(),1)
  assert.equal(tab('tech').waiting(),1)
  tech.send=async()=>({status:425,ok:false})
  await tech.flush()
  assert.equal(tech.waiting(),1)
  site.send=async()=>{
    tab('site').later('log',{v:2},'log|1')
    return {ok:true,items:[]}
  }
  await site.flush()
  assert.equal(site.unsent()[0].x.v,2)
  site.send=async()=>({ok:false,status:502})
  await site.flush()
  assert.equal(site.waiting(),1)
  site.send=tech.send=async()=>({ok:true,items:[]})
  await site.flush()
  assert.equal(site.waiting(),0)
  assert.equal(tech.waiting(),1)
  await tech.flush()
  assert.equal(tech.waiting(),0)
})
