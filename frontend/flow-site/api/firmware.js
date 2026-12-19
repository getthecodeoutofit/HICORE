// The rig's Arduino sketches for the lab PC (a Vercel Function, served at /api/firmware), behind the operator
// password because the project's code is private. The lab PC can open this site but not GitHub.
//
//   POST {password}  -> {sketches: {folder: {file: text}}, readme}
//
// The files are firmware/ in the repository, copied into _firmware.js by firmware/sync_common.sh.
import { json, operatorBody } from './_auth.js';
import { SKETCHES, README } from './_firmware.js';

export async function POST(request) {
  const [, refuse] = await operatorBody(request, 2000);
  if (refuse) return refuse;
  return json({ sketches: SKETCHES, readme: README });
}
export async function GET() { return json({ sketches: Object.fromEntries(Object.entries(SKETCHES).map(([k, v]) => [k, Object.keys(v)])) }); }
const notAllowed = () => json({ error: 'Not allowed' }, 405);
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
