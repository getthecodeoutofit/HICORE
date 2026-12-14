# HICORE Frontend V5

Static frontend with Driver, Fleet owner, Mechanic and Developer workspaces. Both existing API URLs are in config.js. No backend changes.

- Driver: operational alerts and precautions, sound controls.
- Fleet owner: fleet status, maintenance priorities/history, estimated remaining life and recent life graph.
- Mechanic: prominent pump/filter remaining operating life cards and trend, inspection guidance, sensor values/forecasts, incident review and feedback. No raw scores, confidence, batch counters or batch settings.
- Developer: raw scores, thresholds, batch statistics, technical graphs, configuration version and 10–100 second batch interval control. Open developer.html or choose Developer in the workspace selector.

Deploy all files in the ZIP to the same static website root. Keep the original API URLs; use the operator token in Settings. Enable alarm sound after page navigation.

RUL is retrieved from predictions.remaining_useful_life.pump_rul_min and filter_rul_min. Historical values are shown only when returned by the backend. No artificial countdown or failure extrapolation. Values are model operating time; real equipment applicability is not validated. Missing and stale current outputs are unavailable.

Workspace selection is presentation only, not real role-based access control. Shared token permits backend operations regardless of selected view; implement server-side roles for production.
