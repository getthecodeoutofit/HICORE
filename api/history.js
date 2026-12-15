import { redis, archiveKey, configured } from "../store.js";
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") return res.status(405).end();
  if (!configured) return res.status(503).end();
  try {
    const rows = await redis([["ZREVRANGE", archiveKey, 0, 499]]);
    res.status(200).json(rows.map((s) => JSON.parse(s)));
  } catch {
    res.status(502).end();
  }
}
