export default async function(req,res){
 res.setHeader("Cache-Control","private, no-store");
 const {HICORE_URL:url,HICORE_KEY:key}=process.env;
 const {op,src="cloud",machine="sim-01",cursor=""}=req.query;
 if(!url||!key)return res.status(503).json({error:"Archive not connected"});
 if(!/^https:\/\/[a-z0-9]+\.execute-api\.ap-southeast-2\.amazonaws\.com\/fleet$/.test(url))return res.status(503).json({error:"Check HICORE_URL"});
 const writing=req.method==="POST";
 if(!(writing?["settings","job"]:["settings","live","forecast","history","jobs"]).includes(op)||!["GET","POST"].includes(req.method))return res.status(405).end();
 if(!['cloud','demo','esp'].includes(src))return res.status(400).end();
 if(process.env.HICORE_DEMO_OPEN==='false'&&(src==='esp'||writing||op==='jobs'))return res.status(403).end();
 // Public demo. Reject cross-site form writes and malformed configuration.
 if(writing){
  if(req.headers['x-hicore-demo']!=='1'||!req.headers['content-type']?.startsWith('application/json')||
     (req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin'))return res.status(403).end();
  if(op==='settings'){
   const bounds={batch:[20,50],interval:[1,30],refresh:[2,60],daily:[1,24],stale:[5,120],risk:[30,80],drift:[5,100]};
   const d=req.body;
   if(!d||Object.keys(d).length!==7||Object.entries(bounds).some(([k,[min,max]])=>!Number.isInteger(d[k])||d[k]<min||d[k]>max))return res.status(400).end();
  }
 }
 if(writing&&JSON.stringify(req.body||{}).length>24000)return res.status(413).end();
 try{
  // The existing AWS job store only accepts four fleet IDs. Demo records
  // have their own key prefix, never a production batch or training reference.
  const sim=src==="demo";
  const jobs=op==="job"||op==="jobs";
  if(sim&&!jobs)return res.status(400).end();
  let payload=req.body, unit=machine;
  if(op==="job"){
   if(!payload||payload.source!==src||typeof payload.id!=="string"||/^demo-/.test(payload.id))return res.status(400).end();
   if(!/^[A-Za-z0-9-]{1,64}$/.test(payload.id)||!Number.isInteger(payload.machine)||payload.machine<0||payload.machine>(sim?5:3))return res.status(400).end();
   if(!payload.id.startsWith('review-')&&(!payload.task||typeof payload.task!=='string'||typeof payload.component!=='string'))return res.status(400).end();
   if(payload.photos?.length)return res.status(400).end();
   if(sim){
    const i=payload.machine;
    if(!Number.isInteger(i)||i<0||i>5||!/^[a-zA-Z0-9-]{1,55}$/.test(payload.id))return res.status(400).end();
    payload={...payload,id:'demo-'+i+'-'+payload.id,source:'cloud',machine:0,batchRef:''};
    unit="sim-01";
   }
  }
  const r=await fetch(url+"?"+new URLSearchParams({op,src:sim?"cloud":src,machine:unit,cursor}),{method:req.method,headers:{"Content-Type":"application/json",Authorization:key},body:writing?JSON.stringify(payload):undefined,redirect:"error",signal:AbortSignal.timeout(10500)});
  const data=await r.json();
  if(op==="jobs"&&r.ok){
   data.items=data.items.flatMap(j=>{
    const m=/^demo-([0-5])-(.+)$/.exec(j.id);
    if(!sim)return m?[]:[j];
    return m?[{...j,source:"demo",machine:Number(m[1]),id:m[2]}]:[];
   });
  }
  return res.status(r.status).json(data);
 }catch{return res.status(502).json({error:"Fleet service unavailable"})}
}
