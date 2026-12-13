# HICORE role-based frontend (V4)

Static HTML/CSS/JS. Uses the existing telemetry and intelligence API Gateway URLs already configured in config.js. No AWS resource changes required for these views.

## Deploy
Back up the current frontend, then copy all eight website files (index.html, intelligent.html, intelligence.html, app.js, roles.js, alarms.js, style.css, config.js) into the website root. Commit and push to the existing Vercel-connected repo. Confirm the new deployment is ready and hard-refresh the browser. Choose a workspace in the sidebar and connect the existing operator token in Settings if needed. Token and machine selection persist in sessionStorage for the browser tab. No token is included in the code.

## Workspaces
- Driver: selected machine only, normal/review/urgent/unavailable advisory, component alerts and recommended actions. No model scores, RUL, graphs or batch-write controls.
- Fleet owner: all four configured machines, counts and priorities, selected-machine five-minute score trend, read-only incident and feedback history, versioned batch configuration writes (10–100 seconds).
- Mechanic: detailed diagnostics, current scores, warning persistence, RUL, forecasts, sensor evidence, contextual comparison and evidence-linked inspection feedback / CSV export. Batch changes are exposed in fleet settings only. Both intelligence.html and intelligent.html are supported.

The role selector is presentation only. The existing backend has one shared operator token; this is NOT server-enforced RBAC. Real deployments require individual identity, server-side role and machine-level authorization before distributing credentials to different users. The MVP outputs are advisory, not proof of operational safety. No invented live data. Driver and fleet summaries classify current API outcomes conservatively, and stale/offline data are never shown as normal.

## Validation
V3 Node syntax checks and Chromium inline mock tests covered normal/urgent driver displays, switching driver/fleet, machine selection, offline fleet state, graph rendering, versioned configuration update, incident history, mechanic diagnostics, evidence-linked feedback POST and mobile driver width. Cross-page navigation and live AWS/Vercel requests were not tested because browser navigation is restricted in the test environment. Preview PNGs are mock data, not live readings.

## V4: audible alarms and remaining operating life
Replace every website file, including the new `alarms.js`. V4 uses cache-versioned scripts and styles. Existing API URLs, operator token handling, maintenance feedback, batch configuration, and three role workspaces are preserved. No backend deployment or extra library is needed.

1. Connect with your existing operator token in Settings.
2. Click **Enable alarm sound** on the open dashboard page. Click **Test beep** to hear two real tones. Adjust the device volume and on-screen alarm volume.
3. Start your local publisher and its AWS batch controller. A new current degradation/uncertain/anomaly advisory plays one beep, a warning under confirmation plays two, and urgent maintenance review plays three every 15 seconds until acknowledged or no longer current. Simultaneous advisories are grouped by severity. Driver and mechanic monitor the selected machine; fleet owner monitors all four machines, including while viewing settings or history.
4. **Acknowledge** silences the current local advisory (all active advisories in fleet view) without resolving the incident or editing AWS. A new run, new warning, or escalation can sound again. Reloading/navigating between pages requires enabling audio again. Changing machine/workspace or reconnecting resets local alarm tracking. No sound is generated for healthy, offline, stale or insufficient-data results. The alarm uses the backend's rule-based maintenance status, not an invented RUL threshold. Pause on the mechanic page also pauses alarms.
5. The mechanic has a separate five-minute historical RUL chart and readable hours/minutes estimates. The fleet owner has compact RUL estimates per machine. Driver retains only action-oriented information. RUL uses model operating time (accelerated in replay), not a real-world countdown. Historical scores and RUL are not forced to be monotonic.

Browser audio is advisory and only supported while the page is active; it may be blocked by browser policies, OS mute or device settings. It is not an emergency shutdown mechanism, certified safety alarm, or background notification service. Visual status is independent of audio acknowledgement. Do not use the screen while operating equipment.

### V4 test results
All JavaScript files passed Node syntax checks. Headless Chromium inline-page tests using mocked API responses and the native AudioContext verified opt-in, two-tone test, one/two/three oscillator patterns, repeated urgent alarm after a simulated 15-second interval, no duplicate sound on unchanged advisory, acknowledgement, escalation, stale-data rejection, fleet view and RUL chart, and mechanic pause. Physical speaker output, live AWS requests and Vercel navigation were not independently verified; use Test beep after deployment.
