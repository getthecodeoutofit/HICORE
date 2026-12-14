const IDS=['sim-01','sim-02','sim-03','mvp-01'];
export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
  if(req.method!=='GET')return res.status(405).json({error:'Read only'});
  const {kind,machine}=req.query;
  if(kind==='machines')return res.status(200).json(IDS.map(machine_id=>({machine_id})));
  if(kind!=='forecast'||!IDS.includes(machine))return res.status(404).json({error:'Unknown route'});
  const url=process.env.HICORE_V9_API_URL,token=process.env.HICORE_V9_TOKEN;
  if(!url||!token)return res.status(503).json({error:'Machine connection not configured'});
  try{const u=new URL(url);if(u.protocol!=='https:'||!u.hostname.endsWith('.execute-api.ap-southeast-2.amazonaws.com')||u.username||u.password)return res.status(503).json({error:'Invalid API configuration'});
    const r=await fetch(url.replace(/\/$/,'')+'/machines/'+encodeURIComponent(machine)+'/forecast',{headers:{Authorization:'Bearer '+token},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
    if(!r.ok)return res.status(502).json({error:'Machine service unavailable'});const data=await r.json();if(data.machine_id!==machine||data.simulation_only!==true)return res.status(502).json({error:'Unexpected response'});return res.status(200).json(data);
  }catch{return res.status(502).json({error:'Machine service unavailable'})}
}
