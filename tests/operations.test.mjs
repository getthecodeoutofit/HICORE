import test from 'node:test'
import assert from 'node:assert/strict'
import {decode} from '../frontend/api/_operations.js'
const now=1798005600000, checked={N:String(now)}
const ids=['IngestErrors','AggregateErrors','PredictErrors','ReadErrors','SocketErrors','PushErrors','Rejected']
const entries={L:ids.map(id=>({M:{id:{S:id},state:{S:id==='Rejected'?'ALARM':'OK'},changed:checked}}))}
const alarms={sk:{S:'alarms'},checked,entries}
const queue={sk:{S:'queue'},checked,open:{N:'93'},quarantined:{N:'0'},recovered:{N:'0'}}
test('UI exposes status only and fails visibly on stale or partial checks',()=>{
  const d=decode([alarms,queue,{sk:{S:'internal'},body:'hidden'}],now)
  assert.equal(d.checks.length,7)
  assert.equal(d.checks.at(-1).state,'ALARM')
  assert.equal(d.counts.open,93)
  assert.ok(!JSON.stringify(d).includes('hidden'))
  assert.throws(()=>decode([alarms],now))
  assert.throws(()=>decode([alarms,queue],now+360001))
  assert.throws(()=>decode([{...alarms,entries:{L:entries.L.slice(1)}},queue],now))
})

import vm from 'node:vm'
import {readFileSync} from 'node:fs'
test('dashboard banner activates, clears and reports an unavailable check', async()=>{
  const src=readFileSync(new URL('../frontend/js/operations.js', import.meta.url),'utf8')
  const span={}, banner={querySelector:()=>span}
  let tick,available=true
  const snapshot=decode([alarms,queue],now)
  vm.runInNewContext(src,{
    document:{hidden:false,getElementById:id=>id==='ops-banner'?banner:null, addEventListener(){}},
    fetch:async()=>({ok:available,json:async()=>snapshot}), addEventListener(){}, setInterval:fn=>{tick=fn},
    AbortSignal,location:{hash:''}
  })
  await new Promise(resolve=>setImmediate(resolve))
  assert.match(span.textContent,/Failed messages/)
  assert.equal(banner.hidden,false)
  snapshot.checks.at(-1).state='OK'
  snapshot.counts.open=0
  await tick()
  assert.equal(banner.hidden,true)
  available=false
  await tick()
  assert.equal(banner.hidden,false)
  assert.match(span.textContent,/unavailable/)
})
