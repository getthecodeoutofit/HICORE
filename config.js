// Public configuration only. Never store credentials or operator tokens here.
window.HICORE_CONFIG = {
  // Existing live telemetry API
  apiUrl: 'https://06p13yge2f.execute-api.ap-southeast-2.amazonaws.com',

  // New contextual intelligence API
  intelligenceApiUrl: 'https://dsi9377pya.execute-api.ap-southeast-2.amazonaws.com',

  // Optional authentication provider for the telemetry API
  getAccessToken: null,

  // Verified ML classification labels (for legacy compatibility)
  classMap: {
    healthy: 'Healthy',
    pump: 'Pump fault',
    filter: 'Filter fault',
    both: 'Both faults'
  }
};
