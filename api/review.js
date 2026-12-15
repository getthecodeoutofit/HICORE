import {createHash,timingSafeEqual} from 'node:crypto';
const digest=s=>createHash('sha256').update(s).digest();
export default async function(req,res){
 res.setHeader('Cache-Control','private, no-store');
 if(req.method!=='GET')return res.status(405).end();
 const {machine}=req.query;
 if(typeof machine!=='string'||!/^(EX|DEV)-\d{3}$/.test(machine))return res.status(400).end();
 const {HICORE_V2_URL:url,HICORE_V2_KEY:key,HICORE_TEAM:team,HICORE_ADMIN:admin}=process.env;
 if(!key||!/^https:\/\/[a-z0-9]+\.execute-api\.ap-southeast-2\.amazonaws\.com\/review$/.test(url||''))return res.status(503).end();
 const access=req.headers['x-fleet-access'];
 if(typeof access!=='string'||![team,admin].some(v=>v&&timingSafeEqual(digest(v),digest(access))))return res.status(403).end();
 try{
  const r=await fetch(url+'?machine='+machine,{headers:{Authorization:key},redirect:'error',signal:AbortSignal.timeout(12500)});
  if(!r.ok)throw Error();
  const x=await r.json();
  if(x.machine!==machine||!Array.isArray(x.history)||x.history.some(p=>p.excavator_id!==machine))throw Error();
  return res.status(200).json(x);
 }catch{return res.status(502).end()}
}
