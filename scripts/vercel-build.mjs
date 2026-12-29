import {cpSync, mkdirSync, readdirSync} from 'node:fs'
mkdirSync('dist',{recursive:true})
for(const file of readdirSync('.')){
  if(file!=='driver.html'&&(/\.(html|css|svg|png|ico|webmanifest)$/.test(file)||/^(app|data|directory|history|packets|portal|replay|review|staff)\.js$/.test(file)))cpSync(file,'dist/'+file)
}
cpSync('index.html','dist/legacy.html')
cpSync('pitch','dist/pitch',{recursive:true})   // investor presentation, at /pitch/
for(const file of ['index.html','hydraulics.html','styles.css','js','brand','fonts','config.js','spec.json','01_healthy.csv'])cpSync('frontend/'+file,'dist/'+file,{recursive:true})

// Add the Node 1 bridge link to the published Settings page.
import {readFileSync, writeFileSync} from 'node:fs'
const dashboard = readFileSync('dist/index.html', 'utf8')
const signOut = '<button class="btn" id="so2"'
const bridge = '<a class="btn" href="/bridge.html" target="_blank" rel="noopener">USB sensor bridge ↗</a>'
if (!dashboard.includes('href="/bridge.html"') && dashboard.includes(signOut)) {
  writeFileSync('dist/index.html', dashboard.replace(signOut, bridge + signOut))
}
