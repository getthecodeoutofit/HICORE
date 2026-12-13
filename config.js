// Public configuration only.
// Never store AWS credentials or operator tokens here.

window.HICORE_CONFIG = {

  // Live telemetry API
  apiUrl: 'https://06p13yge2f.execute-api.ap-southeast-2.amazonaws.com',

  // Contextual intelligence API
  intelligenceApiUrl: 'https://dsi9377pya.execute-api.ap-southeast-2.amazonaws.com',

  // Optional telemetry authentication
  getAccessToken: null,

  // Verified ML classification labels
  classMap: {
    healthy: 'Healthy',
    pump: 'Pump fault',
    filter: 'Filter fault',
    both: 'Both faults'
  }

};