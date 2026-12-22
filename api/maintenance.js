import { GET, POST } from '../frontend/api/maintenance.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control','no-store');
  if (!['GET','POST'].includes(req.method)) return res.status(405).end();
  const init = {method:req.method, headers:req.headers};
  if (req.method === 'POST') init.body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
  const request = new Request('https://' + req.headers.host + '/api/maintenance', init);
  const response = await (req.method === 'POST' ? POST : GET)(request);
  return res.status(response.status).json(await response.json());
}
