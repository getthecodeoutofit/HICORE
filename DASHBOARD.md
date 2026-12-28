# Fleet dashboard

Build from the repository root with `node scripts/vercel-build.mjs`. The build publishes the dashboard at `/` and preserves the legacy entry at `/legacy.html`. Run `node --test tests/dashboard-integration.test.mjs` for the five-node and site record checks. The tests substitute an in-memory store for cloud calls.

### Walk through a service visit

1. Sign in as Jason (`jason@sem.example`) and use Machines to inspect Excavators 1–5. Open a machine's Service tab to book a visit.
2. In a second browser tab sign in as Deepak (`lab@sem.example`). My site shows all five Chennai nodes. Enter conditions, daily checks and work, report an observation and confirm whether the machine will be available.
3. Return to the owner to see the alert, machine log and booking status. The assigned mechanic can confirm the visit and enter findings, work and costs. The Money page uses a 20-tonne reference for lab nodes.
4. As `admin@hicore.example`, open Cloud data flow in the account menu to inspect the existing system checks and current packets. Lab rig is an isolated fault simulation. The 3D Test Rig follows the five configured nodes.

The default demo password is `hicore`. Setting `HICORE_SIGNIN_PASSWORD` replaces the shared demo password on the server. These demo roles are unsuitable for production identity or access control. The original fleet and maintenance APIs keep their existing access model.

### Shared records

Settings shows whether the current session is using shared site records or local browser storage. The site manager can keep working during a connection interruption. A signed-in session queues changes for retry. Reset local demo records leaves shared jobs intact.

The five nodes, simulated project sites and optional sample fleet have separate labels. Only the lab nodes use the configured gateway and simulator streams. Market prices and weather have fallbacks when live sources are unavailable.
