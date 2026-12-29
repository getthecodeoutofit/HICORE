// The browser's own lists, read by the server too, so there is one list of machines, sites, mechanics, sample jobs and
// users. Imported in this order: the name "window" first, then the data, then the users.
import './_window.js';
import '../js/sample-data.js';
import '../js/site-log.js';
import '../js/auth.js';

export const HC = globalThis.window.HC;
export const USERS = HC.auth.users();
// machine ID -> its site
export const SITE_OF = Object.fromEntries([...HC.sampleMachines({}).map(m => [m.id, m.s]), ...HC.NODES.map(id => [id, 'lab'])]);
export const CUSTOMERS = HC.CUSTOMERS.map(c => c.code);
export const custOf = id => HC.custCode(id);
