import { USERS } from './_fleet.js';
import { address, body, issue, json, ownPassword, passwordOk } from './_session.js';
import { storage } from './_site-store.js';

const failures = new Map();
export async function GET(request) {
  try {
    const db = await storage(request);
    await db.list('site#SEM',1);
    return json({shared:!!(await issue(request, USERS[0])), own:ownPassword()});
  } catch { return json({shared:false, own:ownPassword()}); }
}
export async function POST(request) {
  const [input,error] = await body(request,600);
  if (error) return error;
  const ip=address(request), now=Date.now();
  const recent=(failures.get(ip)||[]).filter(t=>now-t<900000);
  if (recent.length>=6) return json({error:'Try again in 15 minutes.'},429);
  const user=USERS.find(u=>u.email===String(input.email||'').trim().toLowerCase());
  if (!user || typeof input.password!=='string' || !passwordOk(input.password)) {
    if (failures.size>5000) failures.clear();
    failures.set(ip,[...recent,now]);
    return json({error:'Check your email and password.'},401);
  }
  try {
    const db=await storage(request);
    await db.list('site#SEM',1);
    const pass=await issue(request,user);
    if (pass) return json({email:user.email,pass});
  } catch { /* Demo mode works offline. */ }
  return json({error:'Shared records unavailable.',own:ownPassword()},503);
}
