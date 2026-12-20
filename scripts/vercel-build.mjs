import {cpSync, mkdirSync, readdirSync} from 'node:fs'
mkdirSync('dist',{recursive:true})
for(const file of readdirSync('.')){
  if(/\.(html|css|svg|png|ico|webmanifest)$/.test(file)||/^(app|data|directory|history|packets|portal|replay|review|staff)\.js$/.test(file))cpSync(file,'dist/'+file)
}
cpSync('index.html','dist/legacy.html')
for(const file of ['index.html','hydraulics.html','styles.css','js','brand','fonts','config.js','spec.json','01_healthy.csv'])cpSync('frontend/'+file,'dist/'+file,{recursive:true})
