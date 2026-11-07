# P16C verdict: PASS WITH LIVE OPERATIONS GAPS

P16C Admin stock and reconciling integration is accepted for the isolated test environment. The UI uses the real BFF, Fastify Admin API and isolated PostgreSQL data; no runtime mock or external transaction was used.

Browser evidence: `apps/admin/__tests__/p16c-browser.mjs` passed 18 actions across 1440px and 390px, including real login, products, overview, orders, reconciling fulfillment, stock filtering, Owner actions, CSRF/body rejection, 409 conflict, 503 recovery, no-loop idle check and non-owner denial. Evidence is in `.qa-artifacts/sequential-route-qa/p16c-admin-stock-recovery/evidence.json`.

- UI Gemini calls the correct API through `/api/admin/*` and the BFF preserves the response envelope.
- Products and RECONCILING data render from PostgreSQL/API fixtures, including `0`, `null`, stale and insufficient quantity states.
- Owner actions require authenticated Owner role, Origin/CSRF, strict `{}` and backend state guards. Retry delivery only queues DELIVERY.
- No uncontrolled fetch loop, contract mismatch, secret leakage or false success was observed.
- P16B Worker recovery consumer remains complete; no Worker changes were needed for P16C.

Production browser smoke with a real operator account is NOT_RUN. This is an operational prerequisite, not a UI contract failure.
