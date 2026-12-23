import {operations} from '../frontend/api/_operations.js'
import {GET as dashboard} from '../frontend/api/data.js'
import { redis, archiveKey, configured } from "../store.js";
const IDS = ["sim-01", "sim-02", "sim-03", "mvp-01"];
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method !== "GET") return res.status(405).json({ error: "Read only" });
  const { kind, machine } = req.query;
  if (kind === 'operations') return operations(req,res);
  if (req.query.source === 'demo' || (kind === 'machines' && req.query.legacy !== '1') || ['fleet','status','socket','thresholds','assets','history','predictions'].includes(kind) || String(machine || '').startsWith('hicore-node-')) {
    if (req.query.source !== 'demo' && !process.env.HICORE_WS_URL && !process.env.HICORE_CLOUD_URL) {
      const nodes = Array.from({length:5},(_,i)=>({asset_id:'hicore-node-'+(i+1),live:null,history:[],prediction:null}))
      if(kind==='fleet')return res.status(200).json(nodes)
      if(kind==='status' && nodes.some(n=>n.asset_id===machine))return res.status(200).json(nodes.find(n=>n.asset_id===machine))
      return res.status(503).json({error:'Rig cloud not configured'})
    }
    try {
      const response=await dashboard(new Request('https://localhost/api/data?'+new URLSearchParams(req.query),{headers:req.headers}))
      response.headers.forEach((value,key)=>res.setHeader(key,value))
      return res.status(response.status).send(await response.text())
    } catch {
      return res.status(502).json({error:'Rig service unavailable'})
    }
  }
  if (kind === "machines")
    return res.status(200).json(IDS.map((machine_id) => ({ machine_id })));
  if (!["forecast","live"].includes(kind) || !IDS.includes(machine))
    return res.status(404).json({ error: "Unknown route" });
  const url = process.env.HICORE_V9_API_URL,
    token = process.env.HICORE_V9_TOKEN;
  if (!url || !token)
    return res.status(503).json({ error: "Machine connection not configured" });
  try {
    const u = new URL(url);
    if (
      u.protocol !== "https:" ||
      !["ap-southeast-2", "ap-south-1"].some((region) =>
        u.hostname.endsWith(".execute-api." + region + ".amazonaws.com"),
      ) ||
      u.username ||
      u.password
    )
      return res.status(503).json({ error: "Invalid API configuration" });
    const r = await fetch(
      url.replace(/\/$/, "") +
        "/machines/" +
        encodeURIComponent(machine) +
        "/forecast" + (kind === "live" ? "?view=live" : ""),
      {
        headers: { Authorization: "Bearer " + token },
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!r.ok)
      return res.status(502).json({ error: "Machine service unavailable" });
    const data = await r.json();
    if (data.machine_id !== machine || data.simulation_only !== true)
      return res.status(502).json({ error: "Unexpected response" });
    if (kind === "live") {
      if (data.kind !== "live") return res.status(409).json({error:"Live worker required"});
      return res.status(200).json(data);
    }
    if (
      configured &&
      data.status === "SUCCESS" &&
      Number.isFinite(Date.parse(data.generated_at))
    ) {
      try {
        await redis([
          [
            "ZADD",
            archiveKey,
            Date.parse(data.generated_at),
            JSON.stringify(data),
          ],
          ["ZREMRANGEBYRANK", archiveKey, 0, -501],
        ]);
        res.setHeader("X-History", "saved");
      } catch {
        res.setHeader("X-History", "failed");
      }
    }
    return res.status(200).json(data);
  } catch {
    return res.status(502).json({ error: "Machine service unavailable" });
  }
}
