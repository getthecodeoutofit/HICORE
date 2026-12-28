// Use the browser's roster and site validation rules on the server as well.
import './_window.js';
import { excavators } from '../frontend/api/_excavators.js';
import '../frontend/js/sample-data.js';
import '../frontend/js/site-log.js';
import '../frontend/js/auth.js';
export const HC = globalThis.window.HC;
export const USERS = HC.auth.users();
export const SITE_OF = Object.fromEntries(HC.sampleMachines({}).map(m => [m.id,m.s]));
const simulated = excavators(new URLSearchParams({kind:'machines'}), rows=>rows);
for (const row of simulated) SITE_OF[row.machine_id]=row.site.id;
for (let n=1;n<=5;n++) SITE_OF['hicore-node-'+n]='lab';
export const owner = id => SITE_OF[id]==='lab' ? 'SEM' : id.slice(0,3);
