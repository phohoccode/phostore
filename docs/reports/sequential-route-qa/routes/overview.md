# Overview

Status: IN_PROGRESS.

The authenticated browser harness exercises the populated/empty overview, refresh, notifications, global order search, settings/orders navigation, back navigation and reload. Evidence is saved only as redacted metadata under `.qa-artifacts/sequential-route-qa/overview/` and is ignored by Git.

## R3-R6: financial and detail fixes

- Reproduced by source/read-model inspection: supplier cost was constant zero, profit equaled live revenue, low-balance threshold was hardcoded, and integration badges were static.
- Mini-plan: extend the overview contract with nullable snapshot cost/profit; aggregate only paid LIVE orders; distinguish estimates from settled supplier costs; use API health and balance policy; test null/loss/missing-contract behavior. No migration or provider write. Rollback is the matching contract/API/UI change together.
- Implemented estimates from immutable order cost snapshots. Missing cost produces null; test/unknown-mode money never becomes live revenue. The current database schema does not yet allow LIVE orders; nonzero live financial SQL acceptance remains pending the payment route implementation.
- Recent-order drawer previously fabricated timestamps, payment references and successful purchase state. It now loads detail, exposes detail errors and uses only persisted events. Unknown mode/state remain unknown.
- Missing favicon caused the only unexpected console error; added the app icon.

## Browser results

`node tests/browser/overview.mjs`: six real action groups pass and one injected outage/recovery group is TEST_ONLY. Refresh sends four GETs (overview, recent orders, payment health, catalog health); three-second idle sends zero. Cold load, search/back, settings/orders links, reload and 390px mobile pass. The only console error is the deliberately injected 503. Dev StrictMode canceled requests are recorded separately.

`node --import tsx tests/browser/overview-populated.mjs`: three TEST_ONLY groups pass. Creates randomized records in a disposable PostgreSQL schema, reads them using the actual repository, intercepts only list/detail browser responses, and drops the schema. Exercises recent-list search/all seven tabs, drawer close/Escape, absence of synthetic timeline/reference, and visible detail failure. This is not live-order acceptance and writes no records to public runtime tables.

Evidence: `.qa-artifacts/sequential-route-qa/overview/` and `overview-populated-test-only/`, including screenshots and per-request status, request ID, initiator, timing and action counts. Trace/password/raw auth bodies are not captured.

Targeted tests: Admin 32/32; API read-model 2/2. Typechecks for Admin/API pass. Remaining route gate: populated real-order evidence, financial LIVE path, sorting/copy/deep links and full auth fault matrix. No full-route PASS claimed.
