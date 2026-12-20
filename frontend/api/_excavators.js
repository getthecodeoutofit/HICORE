import {expectedFlow, viscosity, outlook} from './_hydraulic.js';

// A clock-driven demo fleet, isolated from the AWS asset register and model inputs.
// All reads of a given five-second interval reconstruct the same sample, including archive pages.
const STEP = 5000, DAY = 86400000, IST = 19800000, EPOCH = Date.UTC(2026, 11, 20) - IST;
const round = (x, digits = 0) => +x.toFixed(digits);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const mod = (x, period) => ((x % period) + period) % period;
const tick = t => Math.floor(t / STEP) * STEP;

function site(id, short, project, address, region, lat, lon, alt, temp, env, lead, mechanic, start, hpd) {
  return { id, short, name: project + ', ' + short, address: address + ', India', region, lat, lon, alt,
    amb: temp + ' °C · simulated', temp, env, lead: { name: lead }, mechanic, start, hpd, sig: '4G', n: {}, demo: true };
}
// Illustrative work zones near the named cities. No actual plant, people or GPS tracks.
const pune = site('pnq','Pune','Chakan logistics park','Chakan, Khed, Pune district, Maharashtra','West',
  18.7496,73.8394,610,30,'Warehouse foundations and truck loading','Isha Kale','M-02',6,20);
const hyd = site('hyd','Hyderabad','Shamshabad freight link','Shamshabad, Ranga Reddy district, Telangana','South',
  17.2543,78.3615,574,32,'Utility trenching in compact soil','Nikhil Rao','M-01',7,11);
const uda = site('udr','Udaipur','Debari stone quarry','Debari, Udaipur district, Rajasthan','West',
  24.5925,73.8074,585,34,'Hard rock and abrasive dust','Tara Shah','M-06',5,22);
const ran = site('rnc','Ranchi','Ormanjhi crusher yard','Ormanjhi, Ranchi district, Jharkhand','East',
  23.4796,85.4794,615,28,'Overburden removal and haulage','Kunal Roy','M-05',3,20);
const blr = site('blr','Bengaluru','Devanahalli rail corridor','Devanahalli, Bengaluru Rural district, Karnataka','South',
  13.2454,77.7151,905,27,'Rail embankment and drainage','Meera Das','M-01',7,12);
const lko = site('lko','Lucknow','Bijnor canal works','Bijnor Road, Lucknow district, Uttar Pradesh','North',
  26.7408,80.9183,123,26,'Canal desilting and bank grading','Asha Singh','M-07',6,14);

function excavator(id, name, tonnes, capacity, baseHours, location, zone, task, seed, fault, severity) {
  return { id, name, model: 'HX ' + tonnes * 10 + ' LC', type: tonnes + ' t crawler excavator', tonnes, capacity,
    unit: 'HCU-2612-0' + (300 + seed), serial: 'DEMO-HX' + tonnes + '-' + (8100 + seed),
    site: location, zone, task, baseHours, seed, fault, severity };
}
const fleet = [
  excavator('SEM-0010','Sahyadri',21,1.05,6842,pune,'Block A · pit 03','Foundation excavation',1,'pump',0.985),
  excavator('SEM-0011','Pavana',14,0.65,2386,pune,'Block B · ramp 02','Loading tippers',2,'pump',0.68),
  excavator('SEM-0012','Deccan',22,1.1,4537,hyd,'Chainage 4.6 km','Trenching',3,'filter',0.66),
  excavator('SEM-0013','Musi',20,0.95,3298,hyd,'Chainage 5.2 km','Storm drain excavation',4,null,0.12),
  excavator('SMN-0006','Aravalli',38,2.2,9035,uda,'North bench · level 3','Rock loading',5,'filter',0.96),
  excavator('SMN-0007','Subarnarekha',45,2.6,5730,ran,'West cut · ramp 07','Stripping overburden',6,null,0.1),
  excavator('SIP-0009','Kaveri',25,1.3,3951,blr,'Pier group 14','Embankment excavation',7,'oil',0.63),
  excavator('SIP-0010','Gomti',18,0.8,1850,lko,'East bank · reach 02','Canal desilting',8,'oil',0.82)
];

function duty(m, time) {
  const { start, hpd } = m.site;
  const day = (time - EPOCH - start * 3600000) / DAY;
  const shift = mod(day, 1) * 24;
  return { running: shift < hpd, shift, hours: m.baseHours + Math.floor(day) * hpd + Math.min(shift, hpd) };
}

// Compare each signal with the same load and phase on a healthy machine.
function sample(m, time, serviced) {
  const { running, shift, hours } = duty(m, time);
  const age = hours - m.baseHours;
  const reset = serviced && time >= serviced;
  const fault = reset ? null : m.fault;
  const life = {pump:8000,filter:650,oil:1800}[fault];
  const stress = fault ? clamp(m.severity + age / life, 0.03, 1.02) : 0.03;
  const pump = fault==='pump'?stress:.03, filter=fault==='filter'?stress:.03, oil=fault==='oil'?stress:.03;
  const seconds = time / 1000 + m.seed * 127;
  const wave = Math.sin(seconds / 7) * 0.6 + Math.sin(seconds / 17) * 0.4;
  const cycle = mod(seconds, 36 + m.seed * 2) / (36 + m.seed * 2);
  const [phase, demand] = !running ? ['Parked',0] : mod(seconds, 241) < 20 ? ['Idle',0.055] :
    cycle < 0.34 ? ['Dig',0.93] : cycle < 0.53 ? ['Lift',0.78] : cycle < 0.7 ? ['Swing',0.53] :
    cycle < 0.82 ? ['Dump',0.31] : ['Return',0.42];
  const load = running ? clamp(demand * (1 + wave * 0.09), 0, 1) : 0;
  // Same excavator-equivalent profile and warning/failure labels as simulator.physics.
  const warm = running ? 1 - Math.exp(-shift * 5.7) : Math.exp(-(shift - m.site.hpd) * 1.8);
  const rise = running ? 16 + 305 * load : 0;
  function channels(p, f, o) {
    const t = m.site.temp + warm * (57 + m.tonnes / 9 + 10*rise/350 - .68*m.site.temp + 11*p + wave);
    const flow = expectedFlow(rise)*(1-(.055+.22*p)*rise/350+.004*wave);
    const clog = (1+10*f*f)*(1+.16*o);
    const drop = .78*clog*viscosity(t)/46*(1+.06*o)*flow/300;
    const pin = running ? -round(.04+load*.15,2) : 0, pout = round(pin+rise,2);
    const fout = running ? round(.44+.58*load,2) : 0, fin = round(fout+Math.min(drop,3.5+.4*f),2);
    return {
      oil_flow_lpm: round(flow,1),
      oil_temperature_c: round(t,1),
      filter_delta_p_bar: round(fin-fout,2),
      pump_pressure_rise_bar: round(pout-pin,2),
      oil_level_pct: round(79-3*load-5*o,1),
      pump_vibration_rms_mm_s: running ? round(1.45+.5*rise/350+5.5*p*p+.05*wave,2) : 0,
      oil_cleanliness_iso4um: round(15.54+6.2*o+(drop>=3.5?1.6:0)+.04*wave,2)
    };
  }
  const r = channels(pump,filter,oil), n = channels(.03,.03,.03);
  // Current demo service policy is separate from the learned future event bands.
  const scores = {pump:.03,filter:.03,oil:.03,heat:.03,cav:.03};
  if (fault) scores[fault] = round(clamp(stress-.30,0,1),2);
  const worst = Math.max(...Object.values(scores)), health = round(100*(1-worst));
  const condition = health < 40 ? 'act' : health < 70 ? 'plan' : 'ok';
  // Schedule the first inspection near warning onset, then a review before end of life.
  const remaining = fault ? Math.max(0,round(((stress < .7 ? .7 : .91)-stress)*life)) : 0;
  return { time, phase, r, n, health, condition, scores, problem: condition === 'ok' ? null : fault,
    window: condition === 'plan' ? [Math.max(1, round(remaining * 0.8)), Math.max(2, round(remaining * 1.2))] : null };
}

// Inference receives only the seven observed channels, never the scenario,
// health, severity, duty, age, site or remaining life labels.
function forecastAt(m, time, serviced) {
  if (serviced && time>=serviced && time-serviced<90000) return null;
  const window=[];
  for(let t=time-90000;t<=time;t+=STEP) {
    const {phase,r}=sample(m,t,serviced);
    if (phase==='Parked') return null;
    window.push({flow_lpm:r.oil_flow_lpm,oil_temp_c:r.oil_temperature_c,
      filter_dp_bar:r.filter_delta_p_bar,pump_dp_bar:r.pump_pressure_rise_bar,
      oil_level_pct:r.oil_level_pct,vibration_rms_mms:r.pump_vibration_rms_mm_s,
      oil_cleanliness_iso4um:r.oil_cleanliness_iso4um});
  }
  return outlook(window,time);
}

function status(m, time, serviced) {
  const x = sample(m, time, serviced), stamp = new Date(time).toISOString();
  const { baseHours, seed, fault, severity, ...machine } = m;
  const trend = Array.from({length:30}, (_,i) => sample(m, time - (29-i)*DAY, serviced).health);
  const traceFields = Object.keys(x.r);
  const trace = Array.from({length:37}, (_,i) => {
    const a = sample(m, time - (36-i)*STEP, serviced);
    return [a.time,...traceFields.map(field=>a.r[field])];
  });
  return { machine_id:m.id, source:'demo', simulation_only:true, machine, assessed_at:stamp, last_reading_at:stamp,
    hydraulic_outlook:forecastAt(m,time,serviced),
    health:x.health, health_daily:trend, condition:x.condition, part_scores:x.scores, problem:x.problem,
    inspect_now:x.condition==='act', service_hours:x.window, readings:x.r, normal:x.n,
    signal:m.site.sig, queued_readings:0, activity:{phase:x.phase,traceFields,trace} };
}

function records(m, now, before, serviced, forecast) {
  const rows=[], step=forecast ? 900000 : STEP;
  const end=Math.floor(Math.min(before,now)/step)*step;
  for(let t=end;t>now-30*DAY && rows.length<120;t-=step) {
    const x=sample(m,t,serviced);
    const base={asset_id:m.id,ts_epoch_ms:t,source:'demo',simulation_only:true,status:x.condition,health:x.health};
    rows.push(forecast ? {...base,problem:x.problem,service_min_h:x.window?.[0]??null,service_max_h:x.window?.[1]??null,
      inspect_now:x.condition==='act',hydraulic_outlook:forecastAt(m,t,serviced)} :
      {...base,phase:x.phase,...x.r});
  }
  return rows;
}

export function excavators(q, json, now = Date.now()) {
  const kind = q.get('kind'), id = q.get('machine'), before = q.get('before');
  const archive = kind==='history' || kind==='predictions';
  if ([...q.keys()].some(k=>!['kind','machine','source','before','service'].includes(k) || q.getAll(k).length!==1))
    return json({error:'Invalid demo query'},400);
  if (before!==null && (!archive || !/^[1-9]\d{0,15}$/.test(before) || !Number.isSafeInteger(+before))) return json({error:'Invalid time cursor'},400);
  const repairs = new Map();
  // Only the ID and completion timestamp are needed to replay the local service scenario.
  if(q.has('service')) {
    const pairs=q.get('service').split(',');
    if(pairs.length>fleet.length)return json({error:'Too many machines'},400);
    for(const pair of pairs){
      const [key,t]=pair.split('.');
      if(!/^[A-Z]{3}-\d{4}\.\d{13}$/.test(pair) || !fleet.some(m=>m.id===key) || +t>now+60000 || repairs.has(key))
        return json({error:'Invalid demo service'},400);
      repairs.set(key,tick(+t));
    }
  }
  if (kind==='fleet' && !q.has('machine')) return json(fleet.map(m=>status(m,tick(now),repairs.get(m.id))));
  if (kind==='machines' && !q.has('machine')) return json(fleet.map(m=>({machine_id:m.id,name:m.name,source:'demo',site:m.site})));
  const m=fleet.find(x=>x.id===id);
  if(!m)return json({error:'Unknown demo machine'},404);
  if(kind==='status')return json(status(m,tick(now),repairs.get(id)));
  if(archive)return json(records(m,now,Number(before||now),repairs.get(id),kind==='predictions'));
  return json({error:'Unknown demo route'},404);
}
