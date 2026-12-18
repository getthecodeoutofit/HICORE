const simulatedRows={
  "sim-01": {
    "dataset_timestamp": "2026-01-01T00:00:00+00:00",
    "oil_temperature_c": 61.05,
    "oil_flow_lpm": 197.06,
    "oil_level_pct": 83.86,
    "pump_vibration_rms_mm_s": 1.924,
    "dust_contamination_particles_ge_4um_per_ml": 1005.0,
    "filter_inlet_pressure_bar_g": 1.297438,
    "filter_outlet_pressure_bar_g": 0.37706,
    "pump_inlet_pressure_bar_g": -0.150574,
    "pump_outlet_pressure_bar_g": 199.849426,
    "pump_case_drain_flow_lpm": 3.958317,
    "operating_hours": 0.0
  },
  "sim-02": {
    "dataset_timestamp": "2026-01-01T00:00:00+00:00",
    "oil_temperature_c": 61.05,
    "oil_flow_lpm": 197.06,
    "oil_level_pct": 83.86,
    "pump_vibration_rms_mm_s": 1.924,
    "dust_contamination_particles_ge_4um_per_ml": 1005.0,
    "filter_inlet_pressure_bar_g": 1.297438,
    "filter_outlet_pressure_bar_g": 0.37706,
    "pump_inlet_pressure_bar_g": -0.150574,
    "pump_outlet_pressure_bar_g": 199.849426,
    "pump_case_drain_flow_lpm": 3.958317,
    "operating_hours": 0.0
  },
  "sim-03": {
    "dataset_timestamp": "2026-01-01T00:00:00+00:00",
    "oil_temperature_c": 61.05,
    "oil_flow_lpm": 197.06,
    "oil_level_pct": 83.86,
    "pump_vibration_rms_mm_s": 1.924,
    "dust_contamination_particles_ge_4um_per_ml": 1005.0,
    "filter_inlet_pressure_bar_g": 1.297438,
    "filter_outlet_pressure_bar_g": 0.37706,
    "pump_inlet_pressure_bar_g": -0.150574,
    "pump_outlet_pressure_bar_g": 199.849426,
    "pump_case_drain_flow_lpm": 3.958317,
    "operating_hours": 0.0
  },
  "mvp-01": {
    "dataset_timestamp": "2026-01-01T00:00:00+00:00",
    "oil_temperature_c": 61.05,
    "oil_flow_lpm": 197.06,
    "oil_level_pct": 83.86,
    "pump_vibration_rms_mm_s": 1.924,
    "dust_contamination_particles_ge_4um_per_ml": 1005.0,
    "filter_inlet_pressure_bar_g": 1.29743767,
    "filter_outlet_pressure_bar_g": 0.37706,
    "pump_inlet_pressure_bar_g": -0.150574,
    "pump_outlet_pressure_bar_g": 199.849426,
    "pump_case_drain_flow_lpm": 3.95831719,
    "operating_hours": 0.0
  }
};
const v2Sample={
  "excavator_id": "EX-037",
  "timestamp": "2026-01-02T02:47:50+00:00",
  "machine_operating_hours": 26.797222222222224,
  "pump_component_id": "EX-037-pump-1",
  "filter_component_id": "EX-037-filter-1",
  "pump_operating_hours": 26.797222222222224,
  "filter_operating_hours": 26.797222222222224,
  "sensors": {
    "oil_temperature_c": 76.83349038216654,
    "oil_flow_lpm": 30.262464161506422,
    "oil_level_pct": 83.03971136668325,
    "pump_vibration_rms_mm_s": 6.966338834941842,
    "oil_particles_ge_4um_per_ml": 2115.0240733672595,
    "filter_inlet_pressure_bar_g": 0.6765644885279715,
    "filter_outlet_pressure_bar_g": 0.6117467128932313,
    "pump_inlet_pressure_bar_g": -0.12927615319649757,
    "pump_outlet_pressure_bar_g": 192.3285630555667
  }
};
const byId=id=>document.getElementById(id);
const modes={
  fleet:{
    title:'Four simulated machines',
    details:'Publish one flat packet per machine each second. Add 0.25 simulated hours per row. Keep the run ID stable and increment seq by one. Predictions use 20–50 consecutive readings per machine, with 30 by default.',
    models:['Ridge regression estimates component health.','Logistic regression estimates risk over 10, 25, 50 and 100 operating hours.','Gradient boosting estimates hours remaining for eligible alerts.','Isolation Forest flags unusual patterns.'],
    note:'Send the same ten channels whether your sender is a PC or an ESP32 replaying CSVs. Use AWS fleet for both. Start a fresh run ID for every new replay.',
    ids:Packets.fleetIds,labels:['Healthy','Pump wear','Filter restriction','Combined faults']
  },
  esp:{
    title:'Measured bench readings',
    details:'Send one flat message per second. Start a new run ID after each reboot. Only include channels you measure. The fleet worker uses AWS arrival time.',
    models:['The device worker compares the first and last five readings of a batch for changes.','Stored inspection patterns can flag similar behavior. This mode does not estimate hydraulic failure time.'],
    note:'This example shows a water rig. Send the LDR reading as a raw count. A digital-only LDR gives a 0 or 1 state. Never label it as calibrated NTU. Replace example values with measurements before publishing.',
    ids:['mvp-01','sim-01','sim-02','sim-03']
  },
  v2:{
    title:'V2 model review',
    details:'Send an ordered reading every 10 seconds. Include the nine sensor keys under sensors. Use null for a dropout. Use a new component ID after replacement and restart only that component’s hour counter.',
    models:['Isolation Forest flags unusual behavior.','Two XGBoost regressors estimate pump degradation and filter clogging.','Two XGBoost survival models estimate remaining operating hours for the pump and filter.'],
    note:'The recorded example uses historical timestamps. AWS skips old and duplicate messages for each excavator. Use a new, authorized simulation ID for another run if needed. The five models were trained on synthetic data.',
    ids:['EX-037']
  }
};
let mode;
function example(){
  const id=byId('unit').value,now=new Date();
  const common={machine_id:id,source:mode==='esp'?'esp32':'simulated',run_id:'example-'+now.valueOf(),seq:1};
  const packet=mode==='fleet'?{...common,telemetry_schema:'hicore-v9-sim',timestamp:now.toISOString(),expires_at:Math.floor(+now/1000)+600,...simulatedRows[id]}:
    mode==='esp'?{...common,water_temperature_c:27.3,tank_level_pct:71.5,ldr_raw:1}:v2Sample;
  byId('sample').value=JSON.stringify(packet,null,2);
  byId('topic').textContent=Packets.topic(mode,id);
  byId('destination').href=mode==='v2'?'review.html':('mechanic.html?source='+(mode==='esp'?'esp':'cloud')+'&machine='+id+'#sensors');
  byId('destination').textContent=mode==='v2'?'Open model review':'Open sensor dashboard';
  if(location.protocol==='file:'){
    byId('destination').href=mode==='v2'?'review.html?preview=1':'mechanic.html?preview=1#sensors';
    byId('destination').textContent='Explore the recorded simulation';
  }
  validate();
}
function switchMode(){
  const key=location.hash.slice(1);
  mode=Object.hasOwn(modes,key)?key:'fleet';
  const view=modes[mode];
  for(const tab of document.querySelectorAll('[data-source]'))tab.setAttribute('aria-pressed',tab.dataset.source===mode);
  byId('title').textContent=view.title;byId('cadence').textContent=view.details;byId('note').textContent=view.note;
  byId('models').replaceChildren(...view.models.map(t=>{const li=document.createElement('li');li.textContent=t;return li}));
  byId('unit').replaceChildren(...view.ids.map((id,i)=>new Option(id+(view.labels?' · '+view.labels[i]:''),id)));
  example();
}
function validate(){
  let errors,packet;
  const result=byId('feedback');
  try{
    packet=JSON.parse(byId('sample').value);
    errors=Packets.check(mode,byId('unit').value,packet);
  }catch{errors=['Paste one valid JSON object.']}
  result.dataset.ok=String(!errors.length);
  result.textContent=errors.length?errors.join('\n'):'Packet format matches this stream. No data was sent. Sequence order, model readiness and AWS access are checked separately.';
  return errors.length?null:packet;
}
byId('check').onclick=validate;
byId('unit').onchange=byId('example').onclick=example;
byId('sample').oninput=()=>{byId('feedback').textContent='Select Check format to verify your changes.';delete byId('feedback').dataset.ok};
byId('export').onclick=()=>{
  const x=validate();if(!x)return;
  const a=document.createElement('a');a.download=mode+'-'+byId('unit').value+'.json';
  a.href=URL.createObjectURL(new Blob([JSON.stringify(x,null,2)],{type:'application/json'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
};
for(const tab of document.querySelectorAll('[data-source]'))tab.onclick=()=>{location.hash=tab.dataset.source};
window.onhashchange=switchMode;switchMode();
