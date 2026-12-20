/* Public settings for the HICORE dashboard. No secrets here: this file is sent to every visitor.
   The cloud token lives only in Vercel's environment variables, read by api/data.js on the server. */
window.HICORE_CONFIG = {
  showSampleFleet: false,

  liveData: true,
  freshness: { delayed: 30000, expired: 120000 },

  /* How often to ask the cloud for new data, in seconds (only when liveData is true). */
  fleetRefreshSec: 4,
  machineRefreshSec: 3,

  liveMachines: Object.fromEntries([1,2,3,4,5].map(i=>['hicore-node-'+i,{unit:'hicore-node-'+i,site:'lab',type:i===1?'Water loop':'Simulator'}]))
};
