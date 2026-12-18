// Browser and Node share the same structural checks. No network calls.
const Packets=(()=>{
  const fleetIds=['sim-01','sim-02','sim-03','mvp-01'];
  const shared=['oil_temperature_c','oil_flow_lpm','oil_level_pct','pump_vibration_rms_mm_s',
    'filter_inlet_pressure_bar_g','filter_outlet_pressure_bar_g','pump_inlet_pressure_bar_g','pump_outlet_pressure_bar_g'];
  const oilFields=[...shared,'dust_contamination_particles_ge_4um_per_ml','pump_case_drain_flow_lpm'];
  const deviceFields=[...oilFields,'water_temperature_c','tank_level_pct','ldr_raw','turbidity_ntu','motor_current_a','humidity_pct'];
  const v2Fields=[...shared,'oil_particles_ge_4um_per_ml'];
  const counters=['machine_operating_hours','pump_operating_hours','filter_operating_hours'];
  const v2Keys=['excavator_id','timestamp','pump_component_id','filter_component_id',...counters,'sensors'];
  const topic=(type,id)=>({fleet:'hicore/',esp:'hicore-device/',v2:'hicore/v2/'})[type]+id+'/telemetry';
  const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
  const number=x=>Number.isFinite(x)&&Math.abs(x)<1e9;
  const timestamp=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d\d:\d\d:\d\d(?:\.\d{1,9})?(?:Z|[+-]\d\d:\d\d)$/.test(x)&&Number.isFinite(Date.parse(x));
  function check(type,id,p,now=Date.now()){
    if(!object(p))return ['Expected one JSON object.'];
    const errors=[];
    const required=(data,keys)=>{for(const k of keys)if(!Object.hasOwn(data,k))errors.push('Missing '+k)};
    const allowed=(data,keys)=>{for(const k of Object.keys(data))if(!keys.includes(k))errors.push('Unexpected field '+k)};
    if(type==='v2'){
      required(p,v2Keys);allowed(p,v2Keys);
      if(!/^(EX|DEV)-[0-9]{3}$/.test(id)||p.excavator_id!==id)errors.push('excavator_id must match the selected topic.');
      if(!timestamp(p.timestamp)||Date.parse(p.timestamp)%1000!==0)errors.push('Use an ISO 8601 timestamp with timezone and whole seconds.');
      for(const k of counters)if(!Number.isFinite(p[k])||p[k]<0||p[k]>p.machine_operating_hours+1e-6)errors.push('Check the operating hours for '+k);
      for(const k of ['pump_component_id','filter_component_id'])if(typeof p[k]!=='string'||!p[k].trim()||p[k].trim()!==p[k]||p[k].length>128)errors.push('Invalid '+k);
      if(!object(p.sensors))errors.push('Provide the nested sensors object.');
      else{
        required(p.sensors,v2Fields);allowed(p.sensors,v2Fields);
        for(const [k,v] of Object.entries(p.sensors))if(v!==null&&!Number.isFinite(v))errors.push('Use a number or null for '+k);
      }
      return errors;
    }
    if(!['esp','fleet'].includes(type))return ['Select a supported source.'];
    if(!fleetIds.includes(id)||p.machine_id!==id)errors.push('machine_id must match the selected fleet topic.');
    if(p.source!==(type==='esp'?'esp32':'simulated'))errors.push('Wrong source for this topic.');
    if(typeof p.run_id!=='string'||!/^[-_a-zA-Z0-9]{1,64}$/.test(p.run_id))errors.push('Provide a valid run_id.');
    if(!Number.isInteger(p.seq)||p.seq<1||p.seq>=1e11)errors.push('seq must start at 1 and increase.');
    if(['received_ms','route'].some(k=>Object.hasOwn(p,k)))errors.push('Leave route and received_ms to the AWS rule.');
    if(type==='esp'){
      allowed(p,['machine_id','run_id','seq','source','timestamp','operating_hours',...deviceFields]);
      if(!deviceFields.some(k=>number(p[k])))errors.push('Include at least one measured channel.');
      for(const k of [...deviceFields,'operating_hours'])if(Object.hasOwn(p,k)&&!number(p[k]))errors.push('Omit or correct '+k);
      if(p.tank_level_pct<0||p.tank_level_pct>100)errors.push('Tank level must be 0–100%.');
      return errors;
    }
    if(p.telemetry_schema!=='hicore-v9-sim')errors.push('Use telemetry_schema hicore-v9-sim.');
    if(!timestamp(p.timestamp))errors.push('Use an ISO 8601 timestamp with timezone.');
    if(!Number.isFinite(p.expires_at)||p.expires_at<=now/1000)errors.push('Refresh expires_at in Unix seconds.');
    for(const k of [...oilFields,'operating_hours']){
      if(!number(p[k])||(k!=='pump_inlet_pressure_bar_g'&&p[k]<0))errors.push('Check '+k);
    }
    const rise=p.pump_outlet_pressure_bar_g-p.pump_inlet_pressure_bar_g;
    const drop=p.filter_inlet_pressure_bar_g-p.filter_outlet_pressure_bar_g;
    if(p.oil_level_pct>100||p.oil_flow_lpm<40||p.oil_flow_lpm>350||p.oil_temperature_c<35||p.oil_temperature_c>100||rise<50||rise>350||drop<0||drop>15)
      errors.push('Outside the simulated load range used by the fleet worker.');
    return errors;
  }
  return {fleetIds,topic,check};
})();
