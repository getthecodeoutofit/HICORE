// Synthetic event forecasts are a read-only dashboard preview. They do not feed
// back into the machine controller, the cloud alarms or the service model.
import model from './_hydraulic_model.js';

export function expectedFlow(p) {
  const curve = model.flow;
  for (let i=1; i<curve.length; i++) {
    const [a,x]=curve[i-1], [b,y]=curve[i];
    if (p<=b) return x+(p-a)*(y-x)/(b-a);
  }
  return curve.at(-1)[1];
}
export function viscosity(t) {
  const [a,b,c] = model.viscosity;
  return t<=60 ? a*(b/a)**((t-40)/20) : b*(c/b)**((t-60)/40);
}
function median(values) {
  values.sort((a,b)=>a-b);
  const i=values.length>>1;
  return (values[i]+values[(values.length-1)>>1])/2;
}

// Input rows run from oldest to newest in 5 s steps, including both endpoints.
export function features(rows) {
  if (rows.length<13 || rows.length>19) return null;
  const loaded=[];
  for (const row of rows) {
    const values=model.fields.map(field=>row[field]);
    if (!values.every(Number.isFinite)) return null;
    const [t,q,code,level,vib,dp,p]=values;
    if (t<25 || t>110 || q<0 || q>450 || code<14 || code>24 || level<0 || level>100 ||
        vib<0 || vib>15 || dp<0 || dp>6 || p<0 || p>400) return null;
    if (t>=40 && q>=60 && p>=80) loaded.push([q/expectedFlow(p),t,
      dp*model.viscosity[0]*model.flowRef/(viscosity(t)*q),p,level,vib-.5*p/350,code]);
  }
  if (loaded.length<6) return null;
  return model.features.map((_,i)=>Math.fround(median(loaded.map(row=>row[i]))));
}

function predict(tree,x) {
  while (tree.length===4) tree=tree[x[tree[0]]<=tree[1]?2:3];
  return tree;
}
export function outlook(rows,observed_ms) {
  const x=features(rows);
  if (!x) return null;
  const events={};
  for (const [part,tree] of Object.entries(model.trees)) {
    const probs=predict(tree,x), hours=model.horizon[part];
    // Class frequencies describe the synthetic training population. Show
    // qualitative bands, not calibrated field failure probabilities.
    function event(name,start) {
      const active=probs.slice(start+1).reduce((sum,p)=>sum+p,0);
      const byHorizon=active+probs[start];
      const state=active>=.5?'indicated':byHorizon>=.5?'elevated':byHorizon>=.2?'watch':'low';
      events[name]={state,hours};
    }
    event({pump:'pump_wear',filter:'filter_clogging',oil:'oil_degradation'}[part],1);
    if (part!=='oil') event(part+'_failure',3);
  }
  return {version:model.version,synthetic_training:true,observed_ms,events};
}

// Downsample the one-second stream or accept five-second rig frames. Never
// interpolate a gap, span a firmware/session change or score a bad sensor.
export function rigOutlook(bundle,now) {
  const latest=bundle.live;
  if (!latest || latest.asset_id!==bundle.asset_id || !Array.isArray(bundle.history) ||
      !Number.isSafeInteger(latest.ts_epoch_ms) || latest.ts_epoch_ms>now+5000 ||
      now-latest.ts_epoch_ms>120000) return null;
  const end=latest.ts_epoch_ms;
  const rows=[...bundle.history,latest].filter(r=>r && r.ts_epoch_ms>=end-92000 && r.ts_epoch_ms<=end);
  const slots=new Array(19).fill(null);
  for (const r of rows) {
    if (r.asset_id!==latest.asset_id || r.profile_hash!==model.profile ||
        r.thresholds_hash!==model.thresholds || r.source!==latest.source || r.fw_version!==latest.fw_version ||
        r.sensor_ok!==127 || !r.pump_on || r.can_fault || r.issues?.length ||
        !model.fields.every(k=>Number.isFinite(r[k]))) return null;
    const pos=18-(end-r.ts_epoch_ms)/5000, i=Math.round(pos);
    if (i<0) continue;
    if (!slots[i] || Math.abs(r.ts_epoch_ms-end+(18-i)*5000)<Math.abs(slots[i].ts_epoch_ms-end+(18-i)*5000)) slots[i]=r;
  }
  const present=slots.filter(Boolean);
  if (end-present[0]?.ts_epoch_ms<70000) return null;
  if (present.length<13 || present.some((row,i)=>i && row.ts_epoch_ms-present[i-1].ts_epoch_ms>22000)) return null;
  return outlook(present,end);
}
