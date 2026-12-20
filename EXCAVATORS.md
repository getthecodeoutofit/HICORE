# HICORE excavator simulation

Sign in as the HICORE admin and open Globe to see the whole fleet, or choose a fleet owner to see the machines for that customer. Settings → Display controls the simulated excavators separately from the older sample fleet. The setting is on by default and saved in the browser.

The machines, projects, operators, model designations and operating data are fictional. Markers are illustrative coordinates near the named towns, with one marker per worksite. The work zone identifies a machine within its site. These values are for dashboard demonstrations and testing only.

| Owner | Machine | Fleet name | Model | Project |
| --- | --- | --- | --- | --- |
| Sample Earthmovers | SEM-0010 | Sahyadri | HX 210 LC | Chakan logistics park, Pune |
| Sample Earthmovers | SEM-0011 | Pavana | HX 140 LC | Chakan logistics park, Pune |
| Sample Earthmovers | SEM-0012 | Deccan | HX 220 LC | Shamshabad freight link, Hyderabad |
| Sample Earthmovers | SEM-0013 | Musi | HX 200 LC | Shamshabad freight link, Hyderabad |
| Sample Mining | SMN-0006 | Aravalli | HX 380 LC | Debari stone quarry, Udaipur |
| Sample Mining | SMN-0007 | Subarnarekha | HX 450 LC | Ormanjhi crusher yard, Ranchi |
| Sample Infra | SIP-0009 | Kaveri | HX 250 LC | Devanahalli rail corridor, Bengaluru |
| Sample Infra | SIP-0010 | Gomti | HX 180 LC | Bijnor canal works, Lucknow |

## Data flow

1. The registry in `frontend/api/_excavators.js` assigns equipment, customer, shift, local conditions, geographic coordinates and a covering mechanic. Machine IDs stay fixed when site assignments change.
2. The server clock selects a five-second interval. Indian operating windows control engine hours and parking. Machine size, cycle phase and demand drive speed, pressures, flow, load, fuel rate, vibration, oil temperature and contamination. The pressure differences are calculated from the same inlet and outlet values shown on the machine.
3. Load-matched baselines expose excess case drain, filter restriction and abnormal temperature. The worst component score determines health. The simulation projects a service window from the assumed wear rate. The service estimates are illustrative, independent of the cloud rig model.
4. The dashboard fetches one demo fleet snapshot per visible session every five seconds. The snapshot contains 30 daily health values and three minutes of operating traces. It is mapped through the dashboard's existing machine adapter, customer filters, site aggregation, globe, alerts, cost estimates, service and history screens. A failed request is labelled as paused and stale data is marked after two minutes.
5. Both API entry points handle the explicit demo source before cloud access. Demo requests never publish to AWS, change the five cloud assets or enter the training pipeline. The server reconstructs the last 30 days on demand, without a continuously running publisher or a database of sensor packets.
6. Bookings, reports and settings retain the existing browser-local demo workflow. On completion the next demo query includes the machine ID and completion time, so subsequent readings in that browser reflect the simulated repair. The server receives no free-text maintenance notes. Resetting the dashboard's demo jobs removes this adjustment. Demo accounts and the public simulation API are for fictional data only.

## Read-only API

| Request | Result |
| --- | --- |
| `/api/data?source=demo&kind=machines` | IDs, names and worksites |
| `/api/data?source=demo&kind=fleet` | All eight simulated machine snapshots |
| `/api/data?source=demo&kind=status&machine=SEM-0010` | A single snapshot with readings, baselines and trends |
| `/api/data?source=demo&kind=history&machine=SEM-0010` | Up to 120 five-second samples, newest first |
| `/api/data?source=demo&kind=predictions&machine=SEM-0010` | Up to 120 fifteen-minute service estimates |

Use `before` in epoch milliseconds for the two archive routes. To continue, subtract one millisecond from the last timestamp. The optional `service` parameter takes comma-separated machine ID and epoch millisecond pairs joined by a dot. It only affects the response to that request.

## Verification

Run `npm test`, `node tests/proxy.mjs`, `node tests/health.mjs` and `node scripts/vercel-build.mjs`. With Playwright installed, run `python3 tests/excavators_browser.py` from the root. Set `CHROME` if using a system Chromium binary. The browser test starts an isolated local server, runs the real simulator and uses an empty cloud roster. It checks map selection, machine updates, CSV, service booking, draft retention, completion, reload and role visibility.
