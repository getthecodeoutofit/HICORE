/* Public settings for the HICORE dashboard. No secrets here: this file is sent to every visitor.
   The cloud token lives only in Vercel's environment variables, read by api/data.js on the server. */
window.HICORE_CONFIG = {
  /* Customers, mechanics and sign-in live in js/sample-data.js and js/auth.js: each signed-in customer sees only
     the machines whose ID starts with their customer code (SEM-0001 ...). */

  /* Show the 22-machine sample fleet (synthetic data). Visitors can switch it off under Settings. */
  showSampleFleet: true,

  /* Link to the HICORE cloud (AWS Sydney). true = the page asks /api/data for the fleet's status every
     fleetRefreshSec seconds. A sample machine the cloud knows keeps showing sample data until the cloud has
     assessed it ("no data yet" until health grading is built); then the cloud's answer replaces it. */
  liveData: true,

  /* How often to ask the cloud for new data, in seconds (only when liveData is true). */
  fleetRefreshSec: 4,
  machineRefreshSec: 3,

  /* Machines that report through the HICORE cloud, by machine ID. The same ID is used everywhere:
     this dashboard, the cloud, and the unit's MQTT (Message Queuing Telemetry Transport) topic.
     unit = the HICORE unit's serial. Only machines listed here are shown. */
  liveMachines: {
    ...Object.fromEntries([1,2,3,4,5].map(i=>['hicore-node-'+i,{unit:'hicore-node-'+i,site:'lab',type:i===1?'Water loop':'Simulator'}])),
    'HCL-0001': { unit: 'HCU-2612-0001', site: 'lab', type: 'MVP (minimum viable product) test rig' }
  }
};
