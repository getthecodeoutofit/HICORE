import {GET} from '../frontend/api/data.js'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
const secret=randomBytes(32).toString('hex')
Object.assign(process.env,{HICORE_WS_SIGNING:secret,HICORE_WS_URL:'wss://example.invalid/prod',HICORE_CLOUD_TOKEN:secret,HICORE_CLOUD_URL:'https://example.execute-api.ap-southeast-2.amazonaws.com/prod',HICORE_REGION:'ap-southeast-2',HICORE_MACHINE_IDS:'hicore-node-2'})
let hits=0
global.fetch=async(url,opt)=>{
  assert.equal(opt.headers['x-api-key'],secret)
  assert.equal(url,process.env.HICORE_CLOUD_URL+'/status?asset=hicore-node-2')
  hits++
  return Response.json({asset_id:'hicore-node-2'})
}
const req=q=>GET(new Request('https://example.invalid/api/data?kind='+q))
assert.equal((await req('status&machine=hicore-node-4')).status,404)
assert.equal((await (await req('status&machine=hicore-node-2')).json()).asset_id,'hicore-node-2')
const ws=await (await req('socket')).json()
assert.ok(ws.url.startsWith('wss:')&&!ws.url.includes(secret))
assert.equal(hits,1)
global.fetch=async url=>{
  assert.equal(url,process.env.HICORE_CLOUD_URL+'/history?asset=hicore-node-2&before=1797669289355')
  return Response.json([])
}
assert.equal((await req('history&machine=hicore-node-2&before=1797669289355')).status,200)
assert.equal((await req('history&machine=hicore-node-2&before=not-a-number')).status,400)
global.fetch=async url=>{
  assert.equal(url,process.env.HICORE_CLOUD_URL+'/assets')
  return Response.json(['hicore-node-2'])
}
assert.deepEqual(await (await req('machines')).json(),[{machine_id:'hicore-node-2'}])
assert.equal((await req('forecast&machine=hicore-node-9')).status,404)
assert.equal((await req('status')).status,400)
global.fetch=async url=>{
  assert.equal(url,process.env.HICORE_CLOUD_URL+'/status?asset=hicore-node-2')
  return Response.json({asset_id:'hicore-node-2',prediction:{trained:false}})
}
assert.deepEqual(await (await req('forecast&machine=hicore-node-2')).json(),{trained:false})
