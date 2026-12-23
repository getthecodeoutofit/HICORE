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

test('fleet banner follows the displayed view and role when #alerts is redirected', async()=>{
  const src=readFileSync(new URL('../frontend/js/operations.js', import.meta.url),'utf8')
  const link={}, span={}, banner={querySelector:s=>s==='a'?link:span}
  let restricted=true, onAlerts=false, navigate, poll
  const panel={
    closest:s=>s==='.view.on' && onAlerts ? {} : null,
    querySelector:()=>null,
    replaceChildren:box=>{panel.rows=box.rows}
  }
  const document={
    hidden:false, addEventListener(){},
    getElementById:id=>id==='ops-banner'?banner:panel,
    querySelector:s=>s==='#nav a[href="#alerts"][hidden]' && restricted ? {} : null,
    createDocumentFragment:()=>({rows:[],append(node){this.rows.push(node.textContent)}}),
    createElement:()=>({append(){}})
  }
  const snapshot=decode([alarms,queue],now)
  vm.runInNewContext(src,{
    document, location:{hash:'#alerts'}, AbortSignal,
    fetch:async()=>({ok:true,json:async()=>snapshot}),
    addEventListener:(name,fn)=>{if(name==='hashchange')navigate=fn},
    setInterval:fn=>{poll=fn}
  })
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(banner.hidden,false)
  assert.equal(link.hidden,true)
  assert.match(span.textContent,/Failed messages/)
  restricted=false
  navigate()
  assert.equal(link.hidden,false)
  onAlerts=true
  navigate()
  assert.equal(banner.hidden,true)
  assert.ok(panel.rows.some(row=>row?.includes('93 pending')))
  snapshot.checks.at(-1).state='OK'
  snapshot.counts.open=0
  await poll()
  assert.ok(panel.rows.includes('All seven delivery checks passed'))
  onAlerts=false
  navigate()
  assert.equal(banner.hidden,true)
})
