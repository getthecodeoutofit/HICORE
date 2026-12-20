/* Shared, read-only presentation of the AWS and offline seven-channel response. */
window.Hydraulics = (() => {
  const keys=['pump','filter','oil']
  const names={pump:'Pump',filter:'Filter',oil:'Hydraulic oil'}
  const short={pump:'Wear & failure',filter:'Restriction & failure',oil:'Quality decline'}
  const signs={pump:'Compare flow, pressure rise and vibration at similar loads.',filter:'Check filter differential pressure with warm oil at comparable flow.',oil:'Verify the level, temperature and contamination trend. Confirm changes with an oil sample.'}
  const label={healthy:'Normal',warning:'Plan inspection',critical:'Inspect now'}
  const colours={healthy:'ok',warning:'plan',critical:'act'}
  const hours=[8,50,250,1000]
  const valid=n=>Number.isFinite(n)&&n>=0
  const fmt=n=>n===0?'Due now':n<.5?'<1 h':Math.round(n).toLocaleString('en-IN')+' h'
  function scores(c){
    const values=hours.map(h=>c?.probabilities?.[h])
    if(!values.every(x=>valid(x)&&x<=1))return ''
    const pc=v=>v===0?'0%':v===1?'100%':v<.01?'&lt;1%':v>.99?'&gt;99%':Math.round(v*100)+'%'
    const points=values.map((v,i)=>[26+79*i,71-45*v])
    const path=points.map(p=>p.join(',')).join(' ')
    const desc=values.map((v,i)=>pc(v)+' by '+hours[i]+' h').join(', ')
    return '<div class="pf-label">Service risk by operating hour</div>'+
      '<svg class="pf-risk" role="img" aria-label="'+desc+'" viewBox="0 0 290 101">'+
      '<path d="M26 26H263M26 48.5H263M26 71H263" stroke="var(--line)" stroke-dasharray="2 3"/>'+
      '<polygon fill="currentColor" opacity=".09" points="26,71 '+path+' 263,71"/>'+
      '<polyline fill="none" stroke="currentColor" stroke-width="2.3" stroke-linejoin="round" points="'+path+'"/>'+
      points.map(([x,y],i)=>'<circle cx="'+x+'" cy="'+y+'" r="3.2" fill="currentColor"/>'+
        '<text x="'+x+'" y="'+(y-10)+'" text-anchor="middle" font-weight="650">'+pc(values[i])+'</text>'+
        '<text x="'+x+'" y="94" text-anchor="middle" class="pf-tick">+'+hours[i]+' h</text>').join('')+'</svg>'
  }
  function render(key,c,rank,time){
    const status=['healthy','warning','critical'][rank]
    const risk=scores(c)
    const range=time.range?'Estimated range '+time.range[0].toLocaleString('en-IN')+'–'+time.range[1].toLocaleString('en-IN')+' h':'Estimated operating hours'
    return '<div class="pf-card" style="--signal:var(--'+colours[status]+')"><div class="pf-label">'+short[key]+'</div>'+
      '<strong class="pf-hours">'+fmt(time.mid)+'</strong>'+(time.mid>0?'<span class="pf-label"> estimated remaining</span>':'')+
      '<div class="pf-label">'+range+'</div>'+risk+
      '<div class="pf-step"><b>'+ (rank===2?'Inspection takes priority over the estimate. ':rank===1?'Plan an inspection. ':'Routine check. ')+'</b>'+signs[key]+'</div></div>'
  }
  return {keys,names,label,render,valid,signs}
})()
