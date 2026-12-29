/* Public settings for the HICORE dashboard. No secrets here: this file is sent to every visitor.
   The cloud token lives only in Vercel's environment variables, read by api/data.js on the server. */
window.HICORE_CONFIG = {
  /* The sample fleet (synthetic data, marked "Sample" everywhere). Each visitor can switch it off under Settings. */
  showSampleFleet: true,

  liveData: true,

  /* How often to ask the cloud for new data, in seconds (only when liveData is true). New readings also arrive by push. */
  fleetRefreshSec: 15,
  machineRefreshSec: 5,

  /* The machines that report through AWS. cls = the machine size whose prices they use. */
  liveMachines: Object.fromEntries([1, 2, 3, 4, 5].map(i => ['hicore-node-' + i, { unit: 'Node ' + i, site: 'lab', type: i === 1 ? 'Water loop with real sensors' : 'PC simulator', cls: '20 t excavator' }]))
};
