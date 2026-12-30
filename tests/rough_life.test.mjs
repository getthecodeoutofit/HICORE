import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
import vm from 'node:vm'
test('a developing fault shows rough hours with a likely range',async()=>{
  const env={window:{},document:{},performance,URLSearchParams,AbortSignal}
  vm.runInNewContext(await readFile(new URL('../frontend/js/service-forecast.js',import.meta.url),'utf8')+
    '\n;if(!window.Hydraulics&&typeof Hydraulics!=="undefined")window.Hydraulics=Hydraulics',env)
  const h=env.window.Hydraulics
  const part=(timing,q50,status='warning',extra={})=>({status,rul_h:q50,rul:{q10:q50/9,q50,q90:q50*9},
    evidence:{timing,service:{basis:'inspection',hours:7.9,target_h:1000},...extra}})
  const look=(key,c)=>h.serviceTime({trained:true,components:{[key]:c}},c)
  const pump=look('pump',part('withheld',410))
  assert.equal(pump.lifeText,'About 410 h')
  assert.equal(pump.rough,'210–820 h')
  assert.equal(pump.life,null)
  assert.match(h.render(pump,part('withheld',410),1,false,'pump'),/About 410 h.*Likely 210–820 h/)
  assert.equal(look('oil',part('withheld',100)).rough,'70–350 h')
  assert.deepEqual([...look('pump',part('estimate',200)).bounds],[100,400])
  assert.equal(look('pump',part('inspect',3,'critical')).lifeText,'Inspect now')
  assert.equal(look('pump',part('withheld',410,'warning',{conflict:true})),null)
  // A range the model already keeps narrow stays as it is.
  const calm={status:'healthy',rul_h:500,rul:{q10:400,q50:500,q90:600},evidence:{timing:'estimate'}}
  assert.deepEqual([...look('filter',calm).bounds],[400,600])
})
