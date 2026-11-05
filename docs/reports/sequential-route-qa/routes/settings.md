# Settings route

The live browser smoke loaded settings, toggled the maintenance switch, saved through the owner-only PATCH route, reloaded, and verified persistence. Evidence: `.qa-artifacts/sequential-route-qa/operational-routes-real/evidence.json`.

Settings are environment-backed with a persisted `sales_maintenance` override. No secret is sent to the browser. The override is reflected by the API settings read model and audit log; broader runtime flag editing remains intentionally unavailable.
