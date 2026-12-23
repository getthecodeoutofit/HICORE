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
  const element=()=>({
    children:[],dataset:{},style:{setProperty(){}},contains:()=>false,querySelector:()=>null,
    append(child){this.children.push(child)},replaceChildren(fragment){this.children=fragment.children}
  })
  const panel={...element(),closest:s=>s==='.view.on' && onAlerts ? {} : null}
  const status=element(), ring=element(), body=element(), details=element()
  const byId={'ops-banner':banner,'ops-panel':panel,'ops-status':status,'ops-ring':ring,'ops-body':body,'ops-details':details}
  const document={
    hidden:false, addEventListener(){},
    getElementById:id=>byId[id],
    querySelector:s=>s==='#nav a[href="#alerts"][hidden]' && restricted ? {} : null,
    createDocumentFragment:element, createElement:element
  }
  const snapshot=decode([alarms,queue],now)
  vm.runInNewContext(src,{
    document, location:{hash:'#alerts'}, AbortSignal, matchMedia:()=>({matches:false}),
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
  assert.equal(details.open,false)
  assert.match(status.textContent,/93 pending/)
  assert.equal(ring.textContent,'6/7')
  assert.equal(panel.dataset.tone,'danger')
  assert.equal(body.children[1].children.length,7)
  snapshot.checks.at(-1).state='OK'
  snapshot.counts.open=0
  await poll()
  assert.equal(status.textContent,'All delivery checks passed')
  assert.equal(ring.textContent,'7/7')
  assert.equal(panel.dataset.tone,'pass')
  snapshot.checks[0].state='INSUFFICIENT_DATA'
  await poll()
  assert.match(status.textContent,/1 unavailable/)
  assert.equal(panel.dataset.tone,'warn')
  snapshot.checks[0].state='OK'
  await poll()
  onAlerts=false
  navigate()
  assert.equal(banner.hidden,true)
})

test('alert search respects the selected filter, priority and machine actions',()=>{
  const src=readFileSync(new URL('../frontend/js/app.js',import.meta.url),'utf8')
  const input={value:'',addEventListener(type,fn){this[type]=fn}}
  const tabs={contains:()=>false}, result={}
  const items=[
    {id:'a',s:'new',st:'nd',m:'EX-1',msg:'No readings',live:true},
    {id:'b',s:'seen',st:'act',m:'EX-2',msg:'Pump wear',live:true,f:'pump'},
    {id:'c',s:'closed',st:'plan',m:'EX-3',msg:'Filter'}
  ]
  const frame={
    document:{}, $:id=>id==='af'?tabs:input, alerts:()=>items.slice(), machineName:id=>id,
    byId:key=>({key}), site:m=>({short:m.key==='EX-1'?'Pune':'Chennai'}),
    jobOf:()=>false, U:()=>({role:'customer'}), S:{jobs:[]}, siteF:'',
    esc:v=>v||'', SN:{nd:'No data',act:'Act now',plan:'Plan service'}, IC:{},
    updateList:(id,markup)=>{result[id]=markup}
  }
  const section=src.slice(src.indexOf("  let af = 'open'"),src.indexOf('  /* ================= SERVICE:'))
  vm.runInNewContext(section,frame)
  input.input()
  assert.ok(result.al.indexOf('EX-2')<result.al.indexOf('EX-1'))
  assert.match(result.al,/data-ack="a"/)
  assert.match(result.al,/Check the unit/)
  assert.match(result.al,/data-bk="EX-2"/)
  assert.doesNotMatch(result.al,/EX-3/)
  input.value='pUnE'
  input.input()
  assert.match(tabs.innerHTML,/Open <span>1/)
  assert.doesNotMatch(result.al,/EX-2/)
  vm.runInNewContext("af='high';alertsView()",frame)
  assert.match(result.al,/Clear search/)
  input.value='pump'
  input.input()
  assert.match(result.al,/Pump wear/)
  input.value='EX-3'
  vm.runInNewContext("af='closed';alertsView()",frame)
  assert.match(result.al,/Filter/)
  assert.doesNotMatch(result.al,/data-ack|data-bk/)
})
