// The dashboard is the only UI entry point. Build from the same files used by local preview.
import {cpSync, mkdirSync, readdirSync, rmSync, writeFileSync} from 'node:fs'

rmSync('dist', {recursive:true, force:true})
mkdirSync('dist/js',{recursive:true})
for(const file of ['index.html','styles.css','brand','fonts','config.js','spec.json','01_healthy.csv']) {
  cpSync('frontend/'+file,'dist/'+file,{recursive:true})
}
for(const name of [
  'api','app','auth','bench-model','episodes','excavators','flow','globe','globe-data',
  'loop','maintenance','market','monitor','readings','records','rig','rig-insights',
  'rig-model','rig-scene','rig-trained','sample-data','service-forecast','site-log','test-rig'
]) cpSync('frontend/js/'+name+'.js','dist/js/'+name+'.js')
for(const file of ['three','test-rig.css']) cpSync('frontend/js/'+file,'dist/js/'+file,{recursive:true})

// Bookmarks into former pages always enter the new role-aware dashboard.
const aliases = new Set(['legacy.html','hydraulics.html',...readdirSync('.').filter(f=>f.endsWith('.html')&&f!=='index.html')])
for (const file of aliases) {
  writeFileSync('dist/'+file, `<!doctype html><html lang="en"><meta charset="utf-8"><title>HICORE</title>
<script>
const params=new URLSearchParams(location.search)
const id=params.get('asset')||params.get('machine')
const machine=/^(?:hicore-node-[1-5]|[A-Za-z]{3}-[0-9]{4})$/.test(id||'')
location.replace('./'+location.search+(machine?'#m-'+id.toLowerCase():location.hash))
</script><a href="./">Open HICORE</a></html>`)
}
