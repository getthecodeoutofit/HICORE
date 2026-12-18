# HICORE fleet and service dashboard

Open [HICORE](https://hicore.vercel.app/) and choose a demo profile, or open [AWS fleet](https://hicore.vercel.app/fleet.html?source=cloud) directly. Profiles are a public demo switcher. Anyone with the URL can switch profiles. Use sample job details only.

## Routes

| Entry | Purpose |
| --- | --- |
| `index.html` | Three sample customers, eight mechanics and an admin. Choose a profile and open its demo. |
| `fleet.html?demo=jason` | Customer example for Chennai, Mumbai and Paradip. Choose a machine, book a mechanic and view completed visits. |
| `fleet.html?demo=shyam` | Chennai mechanic queue, calendar, sensors and inspection feedback. |
| `fleet.html?demo=admin` | Seven sample sites, profile directory, service scheduling, reports and model review. |
| `fleet.html?source=cloud` | Existing AWS fleet with four simulated machines. |
| `mechanic.html?source=esp&machine=mvp-01#sensors` | Measured ESP32 channels from the device worker. |
| `driver.html`, `mechanic.html`, `developer.html` | Original role entry points. Use the header to change roles. |
| `/?preview=1` | Original six-machine simulation with browser-only records. |
| `review.html` and `review.html?preview=1` | V2 Model Review from AWS or the 360 recorded EX-037 predictions. |
| `flow.html` | Interactive cloud flow. Check AWS reads the selected stream. |
| `data.html` | Example messages, topics and a browser-only JSON format check. |

## Demo behavior

- The seven regional excavators EX-101 through EX-107 use six bundled simulated trajectories. EX-107 reuses the healthy control with a different simulated meter age. They need no AWS telemetry. The four original AWS IDs and Model Review are separate.
- Jason, Aravind and Srihari see the sample sites in their profiles. A mechanic sees assigned bookings and open requests in the listed service area. Admin sees all profiles. These filters are presentation only.
- Bookings use India time. The sample flow checks the current browser schedule for one-hour overlaps. This is a demo check, with no atomic reservation for simultaneous clients. No email or SMS is sent.
- Items beginning with Sample are illustrative appointments and costs generated relative to today. Saving an edit supersedes its example. Reports total completed visits by completion date including today in IST. Print or save PDF uses the browser print dialog. Restart demo restarts readings and retains service records.
- Demo jobs, calendars, costs, profile alert reviews and photos stay on the current browser. Use the same browser and origin to see customer bookings in the mechanic view. Clearing site data removes the local records. Previously stored AWS demo jobs are left in place and excluded from fleet results.
- Extract the ZIP and open index.html for offline replay. The query `fleet.html?demo=jason&offline=1` also runs locally on a static server. AWS features require the hosted backend.

## Shared staff workspace

Public sample views never grant AWS edit access. The simulation fleet and device telemetry retain the existing read routes. Use the hosted AWS fleet and the Staff access control for shared jobs, calendar entries, costs and inspection reviews. In Developer settings, Connect as admin enables cloud processing edits. Without staff keys the shared workspace is read-only and shared jobs are private.

- Set separate, high-entropy HICORE_TEAM and HICORE_ADMIN values of at least 16 characters as server-only Vercel environment variables for staff who need those permissions. Redeploy after configuration. The first allows shared jobs and reviews. The second also permits changing global settings. A missing variable disables its corresponding access. Never reuse HICORE_KEY or AWS credentials for these values.
- Enter a staff key only in the hosted HTTPS staff dialog. It stays in memory for that tab. The server authorizes every protected operation. Disconnect or reload when finished. Profile selection grants no staff privileges.
- Old browser jobs are never automatically sent to AWS. Staff can explicitly import eligible jobs from the same source. Photos stay in the originating browser.

## Data and models

| Stream | Target | Input |
| --- | --- | --- |
| Four simulated machines | `hicore/<machine_id>/telemetry` | One flat hicore-v9-sim message each second per ID. Send ten numeric channels plus operating_hours and the run envelope. Increments are 0.25 simulated operating hours. A complete batch uses 20–50 consecutive samples, default 30. |
| Physical rig | `hicore-device/mvp-01/telemetry` | source esp32, machine_id, run_id, seq and measured numeric channels. Change detection and device history only. |
| V2 | `hicore/v2/EX-037/telemetry` | Ordered readings at 10-second intervals. Supply machine and component identities, hour counters, timezone-aware timestamp and nine keys inside sensors. Use a new component ID and reset its own age on replacement. Old or duplicate timestamps are ignored. |

Choose AWS fleet when the ESP32 replays the four simulated datasets. Use ESP32 for real bench readings only. The V2 models include one Isolation Forest, two XGBoost condition regressors and two XGBoost survival models. Model Review is advisory and separate from the service queue. Training and validation used simulated data. No prediction guarantees a failure time. A public profile or a new dashboard view needs no replacement models.

## Hosting

Deploy the repository root using Vercel's Other preset. There is no frontend build. Preserve the following server-only variables. Never commit credentials or device keys.

- HICORE_URL and HICORE_KEY for the Sydney fleet API ending in /fleet.
- HICORE_V2_URL and HICORE_V2_KEY for /review.
- HICORE_V9_API_URL and HICORE_V9_TOKEN for the legacy simulation fallback.
- Optional UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN for the original archive.

Set HICORE_DEMO_OPEN to false in Vercel and redeploy to block ESP32 data, shared job access, writes and the V2 API even for staff. Simulation reads and local examples remain available. Restrict old deployments separately. Real deployments need authenticated users, server-side tenant and role checks, and authorized scheduling.

Run `npm test` with Node 22 or newer to check sample coverage, time slots, message formats and job separation. Tests use local mocks and make no AWS calls.
