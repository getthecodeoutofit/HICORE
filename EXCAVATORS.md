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
2. The server clock selects a five-second interval. Indian operating windows control work shifts and parking. Machine size, cycle phase and demand drive seven readings. The API returns oil flow, oil temperature, filter differential pressure (inlet minus outlet), pump differential pressure (outlet minus inlet), hydraulic oil level, pump vibration and oil contamination (estimated ISO code for particles ≥4 µm). Each trace contains the timestamp followed by values in the order specified by `activity.traceFields`.
3. Load-matched baselines expose pump vibration, filter restriction and abnormal temperature. The simulation’s worst component score determines the demonstration health and booking priorities. The simulation projects a service window from the assumed wear rate. The service estimates are illustrative, independent of the cloud rig model.
4. The dashboard fetches one demo fleet snapshot per visible session every five seconds. The snapshot contains 30 daily health values and three minutes of operating traces. It is mapped through the dashboard's existing machine adapter, customer filters, site aggregation, globe, alerts, cost estimates, service and history screens. A failed request is labelled as paused and stale data is marked after two minutes.
5. Both API entry points handle the explicit demo source before cloud access. Demo requests never publish to AWS, change the five cloud assets (displayed as Excavator 1–5, with an estimated ISO code for contamination) or enter the training pipeline. The server reconstructs the last 30 days on demand, without a continuously running publisher or a database of sensor packets.
6. Bookings, reports and settings retain the existing browser-local demo workflow. On completion the next demo query includes the machine ID and completion time, so subsequent readings in that browser reflect the simulated repair. The server receives no free-text maintenance notes. Resetting the dashboard's demo jobs removes this adjustment. Demo accounts and the public simulation API are for fictional data only.

## Read-only API

| Request | Result |
| --- | --- |
| `/api/data?source=demo&kind=machines` | IDs, names and worksites |
| `/api/data?source=demo&kind=fleet` | All eight simulated machine snapshots |
| `/api/data?source=demo&kind=status&machine=SEM-0010` | A single snapshot with readings, baselines and trends |
| `/api/data?source=demo&kind=history&machine=SEM-0010` | Up to 120 five-second samples, newest first |
| `/api/data?source=demo&kind=predictions&machine=SEM-0010` | Up to 120 fifteen-minute service estimates and event forecasts |

Use `before` in epoch milliseconds for the two archive routes. To continue, subtract one millisecond from the last timestamp. The optional `service` parameter takes comma-separated machine ID and epoch millisecond pairs joined by a dot. It only affects the response to that request.

## Hydraulic event forecasts

`python -m ml.hydraulic_events` generates the dashboard model at `frontend/api/_hydraulic_model.js`. The script uses the current `simulator.physics` profile and synthetic life labels. Legacy CSVs with turbidity percentages or tank height in centimetres are incompatible. The current profile uses estimated ISO contamination and percentage level. Mixing these units changes the predictions.

The gateway applies three small decision trees to recent observations of the seven displayed parameters. It uses medians of pressure-adjusted flow, temperature, temperature- and flow-adjusted filter differential, pump differential, level, load-adjusted vibration and contamination. No component age, incident label, schedule or site identifier is a predictor. The model sees only past and present readings. The data generator uses known simulated lifetime to label the next transition.

- Wear and clogging start at the simulator's warning limit, 70% of the synthetic component lifetime. Failure means the end of that lifetime. Oil degradation means reaching the oil warning limit. This indicator cannot establish actual oil chemistry.
- The dashboard distinguishes current patterns from estimated future risks. Operating horizons are 250 hours for pump wear, pump failure and oil quality decline, and 50 hours for filter clogging and failure. They are independent of the AWS service window.
- At least half of the training examples at a leaf must be in the current or later stage for “Indicated now”. Otherwise the cumulative frequency at the forecast horizon maps to elevated at 50% or above, watch at 20% or above and low below 20%. These bands are illustrative. They have no calibration on field data.
- A 90-second window has 19 five-second positions. The rig adapter requires at least 13 populated positions spanning at least 70 seconds, gaps of at most 22 seconds and at least six warm loaded observations. Missing data, invalid readings, mixed sessions and parked machines can pause forecasts. The demo waits for a fresh window after a recorded repair.
- The dashboard gateway adds `hydraulic_outlook` to rig status and demo snapshots. Only the demo replay reconstructs past event bands. Rig history retains its existing AWS prediction records. The new preview never writes back to AWS, controls equipment or sets maintenance deadlines.

### Held-out synthetic evaluation

Training used 21,387 eligible windows from simulated units 1 through 3. The 19,266 held-out windows use units 4 and 5, including additional climate and load scenarios. Metrics exclude cases where the target event was already present. The evaluation shares a physics simulator with training and cannot establish field reliability.

| Future transition | Horizon (h) | Cases / at risk | Average precision |
| --- | ---: | ---: | ---: |
| Pump wear | 250 | 392 / 15,562 | 0.911 |
| Pump failure | 250 | 383 / 18,888 | 0.965 |
| Filter clogging | 50 | 1,097 / 15,548 | 0.891 |
| Filter failure | 50 | 1,109 / 18,877 | 0.871 |
| Oil quality decline | 250 | 1,784 / 15,527 | 0.925 |

## Verification

Run `python -m unittest tests.test_hydraulic_events`, `npm test`, `node tests/proxy.mjs`, `node tests/health.mjs` and `node scripts/vercel-build.mjs`. With Playwright installed, run `python3 tests/excavators_browser.py` from the root. Set `CHROME` if using a system Chromium binary. The browser test starts an isolated local server, runs the real simulator and uses an empty cloud roster. It checks map selection, machine updates, CSV, service booking, draft retention, completion, reload and role visibility.
