# HICORE fleet dashboard

Open index.html locally for a six-machine replay. On Vercel, use /?preview=1 to start in Simulation or / to start with the four AWS simulation endpoints. Choose the data source in the sidebar. Use the menu button on small screens. Replay starts partway through the supplied scenario, advances every three seconds and stops at the final reading. Replay restarts at the first reading.

## Deploy

Extract the ZIP into the existing Vercel frontend project root. Keep index.html, store.js, api/ and the other frontend files together. Use the Other framework preset with no build command or output override. Set these server environment variables on the desired deployments, then redeploy.

* HICORE_V9_API_URL is the HTTPS API Gateway base URL with stage, without /machines. Sydney and Mumbai execute-api endpoints are accepted.
* HICORE_V9_TOKEN is the existing raw bearer token. Keep it out of frontend files.

From the extracted folder you can use `npx vercel link` and `npx vercel` for a preview. Check /api/data?kind=forecast&machine=sim-01 and the dashboard with the AWS sender running. Use `npx vercel --prod` after preview testing. Protect the deployment before sharing. Roles change the interface only. Anyone with site access can switch roles and read all simulated machines. No accounts or driver assignments are enforced.

## History and export

History automatically records each distinct successful forecast observed while the dashboard is open and visible. Polling runs independently per machine every three seconds, skipping requests still in progress. Faster polling increases API traffic and does not speed up AWS model generation. Data older than one minute is flagged. Only simulation_only responses are accepted. Operating hours are model estimates, not calendar deadlines. The supplied model and recorded scenarios are unchanged.

IndexedDB holds snapshots and review events per browser and origin until cleared or evicted. Reuse the same production URL and browser to import any existing hicore-history archive. Private browsing may discard data. History separates replay from AWS. Replay charts include the supplied preceding samples for context. Only observed frames enter the log. Filter by machine and local date, then select Export PDF to download every matching row across pages. PDF timestamps are UTC.

## Optional shared AWS forecast history

Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN for a dedicated Upstash Redis REST database on Vercel. Use separate databases for production and preview. Redeploy. The proxy retains the latest 500 successful forecast payloads across the four machines. /api/history imports them on connection and when History opens. Browser records are independent of that rolling window. Reviews and replay remain local. No extra database is required for browser storage.

This frontend only sees forecasts fetched through its proxy. For uninterrupted long-term collection while every dashboard is closed, archive each forecast in the AWS worker and expose a paginated history endpoint. Missing earlier readings cannot be reconstructed from a latest-only API.

## Reading the chart

Each trace uses a fixed zero to 100% scale. Segment colors follow the component state at the end of each interval. Green means healthy, amber means plan service, red means inspect now and blue means monitor. Invalid health scores are rejected and flagged separately. The last valid readings remain visible. Risk bars change gradually from green at 0% risk to red at 100%.

The AWS chart uses local forecast timestamps. Replay uses operating hours and shows the local capture time for observed frames. Earlier prerecorded samples have no wall-clock timestamps. Hover or tap to inspect a reading. Select Prediction for the service outlook or Why? for the model factors and supporting sensor readings.

The animated rings show current machine and component health. Ring length represents the score and color follows the reported status. A dash indicates an unavailable reading. The separate Prediction panel shows service estimates and risk. Reduced motion preferences disable animation.

## Live readings and maintenance
Install the matching live Lambda worker in the existing Sydney stack. GET /api/data?kind=live&machine=sim-01 requests /machines/sim-01/forecast?view=live with the existing server credentials. The selected machine is polled each second on visible Sensors and owner Overview pages. Slow requests are skipped while one is in flight. A 409 means the legacy worker is active. The comparison then uses a labelled forecast snapshot. Normal values come from the 500-row simulation healthy control at fixed load. They are illustrative, not operating limits.

The 10-hour health projection extends the recent slope of component scores from this run and clips to 0–100. It is separate from the trained service forecast. Positive factor contributions are in log odds, not percentages or confirmed diagnoses.

Maintenance jobs are stored in browser IndexedDB by source. Open the same browser and origin to see them. Anyone with access to the browser profile can access these records. Use sample data and non-sensitive photos only. No user authentication, technician notifications, synchronization or automatic retraining is provided. Save printable reports before clearing browser data.
