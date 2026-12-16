# HICORE Fleet · Public demonstration

Anyone with the deployed URL can view fleet and device data, read or change service records and update global settings during the demo. The role picker changes the interface only. Use sample job details. Inspection photos stay local.

## Vercel configuration

Use the repository root and Other framework preset. Keep HICORE_URL and HICORE_KEY for the fleet API and HICORE_V2_URL and HICORE_V2_KEY for Model Review. All four belong in server-side Vercel environment variables. Keep HICORE_V9_API_URL and HICORE_V9_TOKEN for the legacy simulation service. This version does not read HICORE_TEAM or HICORE_ADMIN. Never commit secrets.

Model Review loads EX-037 from AWS automatically. The fleet dashboard still uses its separate fleet service. Select Simulation for a local replay, or open /?preview=1. Simulated jobs and reviews in the deployed app are shared. The recorded V2 run is available at /review.html?preview=1.

## End the demo

Set HICORE_DEMO_OPEN to false in Vercel and redeploy. This blocks access to real devices, Model Review API, job records and fleet writes on that deployment. Legacy simulation and locally recorded examples remain available. Restrict or remove older public deployments separately. This switch does not undo changes or restore authentication. Before operational use implement individual accounts and role permissions.
