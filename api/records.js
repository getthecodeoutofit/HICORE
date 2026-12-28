// Supplement maintenance with daily site records. The server derives the tenant and site from the signed pass.
import {HC, SITE_OF, owner} from './_fleet.js';
import {body, json, who} from './_session.js';
import {storage} from './_site-store.js';

const DAY=86400000;
const validDay=day=> {
  if (typeof day!=='string' || !/^\d{4}-\d\d-\d\d$/.test(day)) return false;
  const n=Date.parse(day+'T00:00:00Z');
  const delta=Math.floor((Date.now()+19800000)/DAY)-n/DAY;
  return delta>=-1 && delta<=7 && new Date(n).toISOString().startsWith(day);
};
const known=m=>typeof m==='string' && Object.hasOwn(SITE_OF,m);
const tenants=['SEM','SMN','SIP'];
export async function GET(request) {
  try {
    const user=await who(request);
    if (!user || user==='off') return json({error:'Sign in again.'},401);
    const db=await storage(request);
    const groups=user.customer?[user.customer]:tenants;
    const rows=await Promise.all(groups.map(async c=>{
      const records=await db.list('site#'+c);
      if(user.role==='site') return records.filter(r=>r.site===user.site && !['cost','mark'].includes(r.k));
      if(user.role!=='mechanic') return records;
      const jobs=await db.list('demo#'+c);
      const assigned=new Set(jobs.filter(j=>j?.mech===user.mechanic && j.s!=='cx').map(j=>j.m));
      return records.filter(r=>assigned.has(r.m));
    }));
    return json({items:rows.flat()});
  } catch { return json({error:'Site records unavailable.'},503); }
}

export async function POST(request) {
  const [b,error]=await body(request);
  if (error) return error;
  try {
    const u=await who(request);
    if (!u || u==='off') return json({error:'Sign in again.'},401);
    const db=await storage(request), t=Date.now(), by=u.name;
    const denied=()=>json({error:'This action is unavailable for this account or machine.'},403);
    const m=b.m;
    const site=u.role==='site' && known(m) && SITE_OF[m]===u.site && owner(m)===u.customer;
    let entry;
    if (b.op==='day' && u.role==='site' && validDay(b.day)) {
      entry={k:'day',id:u.site+'#'+b.day,d:{...HC.LOG.cleanDay(b.log||{}),by,t}};
    } else if (b.op==='log' && site && validDay(b.day)) {
      entry={k:'log',m,id:m+'#'+b.day,d:{...HC.LOG.cleanLog(b.log||{}),by,t}};
    } else if (b.op==='report' && site && HC.LOG.isFeel(b.f) && typeof b.id==='string' && /^RP-[a-z0-9]{8,16}$/.test(b.id)) {
      entry={k:'report',m,id:b.id,d:{m,k:b.f,note:String(b.note||'').trim().slice(0,200),by,
        t:Number.isFinite(b.t) && t-b.t<7*DAY && b.t<=t+60000 ? b.t : t}};
    } else if (b.op==='free' && site && typeof b.v==='boolean') {
      const jobs=await db.list('demo#'+u.customer);
      if (!jobs.some(j=>j?.id===b.id && j.m===m && j.s==='sched')) return json({error:'Booking changed.'},409);
      entry={k:'free',m,id:b.id,d:{v:b.v,by,t}};
    } else if (known(m) && ['customer','admin','mechanic'].includes(u.role) && (!u.customer || owner(m)===u.customer)) {
      const tenant=owner(m);
      const jobs=(u.role==='mechanic' || b.op==='cost') ? await db.list('demo#'+tenant) : [];
      const allowed=j=>j?.m===m && (u.role!=='mechanic' || j.mech===u.mechanic);
      if (u.role==='mechanic' && !jobs.some(allowed)) return denied();
      if (b.op==='cost' && Number.isInteger(b.v) && b.v>0 && b.v<=5000000) {
        const job=jobs.find(j=>allowed(j) && j.id===b.id);
        if (!job || job.s!=='done') return json({error:'Waiting for maintenance sync.'},425);
        entry={k:'cost',id:job.id,m,d:{v:b.v,by,t}};
      } else if (b.op==='mark' && typeof b.id==='string' && b.id.length<=240 &&
          ['seen','job','closed'].includes(b.s) &&
          (b.job==null || typeof b.job==='string' && /^JB-[A-Z0-9-]{1,48}$/.test(b.job))) {
        const sample=HC.A0.some(a=>a.m===m && a.id===b.id);
        const live=['PROFILE','OFF','SC','LV','DEMO'].some(p=>b.id.startsWith(p+'-'+m+'-'));
        const report=b.id.startsWith('RP-') && (await db.list('site#'+tenant)).some(r=>r.k==='report' && r.id===b.id && r.m===m);
        if (!sample && !live && !report) return denied();
        entry={k:'mark',m,id:b.id,d:{s:b.s,job:b.job||null}};
      } else return denied();
    } else return denied();
    Object.assign(entry,{site:u.site||SITE_OF[m],u:t});
    await db.save(u.customer||owner(m),entry);
    return json({items:[entry]});
  } catch { return json({error:'Site records unavailable.'},503); }
}
