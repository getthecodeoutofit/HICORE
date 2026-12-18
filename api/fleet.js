import { createHash, timingSafeEqual } from 'node:crypto';

const units = ['sim-01','sim-02','sim-03','mvp-01'];
const limits = {batch:[20,50],interval:[1,30],refresh:[2,60],daily:[1,24],stale:[5,120],risk:[30,80],drift:[5,100]};
const hash = value => createHash('sha256').update(value).digest();
function matches(input, secret) {
  return typeof input==='string' && input.length>0 && input.length<=512 &&
    typeof secret==='string' && secret.trim().length>=16 && timingSafeEqual(hash(input),hash(secret));
}
function accessLevel(req) {
  const value=req.headers['x-hicore-access'];
  if(matches(value,process.env.HICORE_ADMIN))return 'admin';
  if(matches(value,process.env.HICORE_TEAM))return 'team';
  return '';
}
export default async function fleet(req,res) {
  res.setHeader('Cache-Control','private, no-store');
  const {op,src='cloud',machine='sim-01',cursor=''}=req.query;
  const writing=req.method==='POST';
  const operations=writing?['access','settings','job']:['settings','live','forecast','history','jobs'];
  if(!['GET','POST'].includes(req.method)||!operations.includes(op))return res.status(405).end();
  // Neither the sample portal nor the six-machine replay has an AWS write path.
  if(!['esp','cloud'].includes(src)||!units.includes(machine)||typeof cursor!=='string')return res.status(400).end();
  const staffOnly=writing||op==='jobs';
  if(process.env.HICORE_DEMO_OPEN==='false'&&(src==='esp'||staffOnly))return res.status(403).end();
  if(staffOnly){
    const level=accessLevel(req);
    if(!level)return res.status(401).json({error:'Staff access required'});
    if(writing){
      if(!req.headers['content-type']?.startsWith('application/json')||
        (req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin'))return res.status(403).end();
      if(op==='access')return res.status(200).json({level});
      if(op==='settings'&&level!=='admin')return res.status(403).end();
      const d=req.body;
      if(!d||typeof d!=='object'||Array.isArray(d))return res.status(400).end();
      if(JSON.stringify(d).length>24000)return res.status(413).end();
      if(op==='settings'){
        if(src!=='cloud'||Object.keys(d).length!==Object.keys(limits).length||
          Object.entries(limits).some(([k,[min,max]])=>!Number.isInteger(d[k])||d[k]<min||d[k]>max))return res.status(400).end();
      }else{
        if(d.source!==src||d.machine!==units.indexOf(machine)||typeof d.id!=='string'||
          !/^[A-Za-z0-9-]{1,64}$/.test(d.id)||/^(demo|tour|sample)-/.test(d.id))return res.status(400).end();
        if(!d.id.startsWith('review-')&&(!d.task||typeof d.task!=='string'||typeof d.component!=='string'))return res.status(400).end();
        if(d.photos?.length)return res.status(400).end();
      }
    }
  }
  const {HICORE_URL:url,HICORE_KEY:key}=process.env;
  if(!key||!/^https:\/\/[a-z0-9]+\.execute-api\.ap-southeast-2\.amazonaws\.com\/fleet$/.test(url||'')){
    return res.status(503).json({error:'Archive not connected'});
  }
  try{
    const r=await fetch(url+'?'+new URLSearchParams({op,src,machine,cursor}),{
      method:req.method,headers:{'Content-Type':'application/json',Authorization:key},
      body:writing?JSON.stringify(req.body):undefined,redirect:'error',signal:AbortSignal.timeout(10500)
    });
    const data=await r.json();
    if(op==='jobs'&&r.ok)data.items=data.items.filter(j=>!/^(demo|tour)-/.test(j.id));
    return res.status(r.status).json(data);
  }catch{return res.status(502).json({error:'Fleet service unavailable'})}
}
