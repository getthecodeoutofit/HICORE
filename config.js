// Public configuration. Never put AWS access keys, certificates or private keys here.
window.HICORE_CONFIG = {
  apiUrl: 'https://06p13yge2f.execute-api.ap-southeast-2.amazonaws.com',
  intervalMs: 5000,
  staleAfterMs: 20000,
  // Optional: async function returning a short-lived JWT from your login provider.
  getAccessToken: null,
  // Fill only after verifying the trained model's exact class labels.
  // Example: { healthy: 'Healthy', pump: 'Pump degradation',
  //            filter: 'Filter degradation', both: 'Combined degradation' }
  classMap: null
};
