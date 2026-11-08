# Page-by-page browser QA

Browser evidence: `.qa-artifacts/sequential-route-qa/p17-admin-order-resolution/evidence.json`. The run used the actual Admin login/session flow, local Next BFF, authenticated Fastify API, isolated PostgreSQL fixtures, and intercepted provider transports. Screenshots are `1440-orders-resolutions-tab.png`, `390-orders-resolutions-tab.png`, and `1440-resolution-drawer-open.png` in the same directory.

| ID | Result | Evidence / boundary |
|---|---|---|
| A01 Owner login/session restore | **PASS** | Browser login/session restore; 17 requests; repeated page navigation remained authenticated. |
| A02 Resolution list and filters | **PASS (covered path)** | Real queue rendered PAID `REFUND_REQUESTED` and `RECONCILING` fixtures; status options and overdue control rendered; list/detail reads were real BFF/API requests. Full pagination/count matrix was not exhaustively exercised. |
| A03 Order detail/drawer | **PASS** | Drawer opened from a real row and showed public code, server product title, amount, and the three independent payment/purchase/delivery sections plus history/refund card. |
| A04 Incoming refund request | **PASS** | Isolated refund request appeared for the correct order and remained a request state, not a completed refund. |
| A05 Owner review/refund transitions | **NOT_RUN (browser)** | API and BFF transition tests pass; no browser click was performed because the QA fixture did not mutate a production-like order. |
| A06 Trusted verifier unavailable | **NOT_RUN (browser)** | API contract test proves `REFUND_NOT_VERIFIED`; default runtime has no verifier. Browser green-state mutation was intentionally not attempted. |
| A07 Trusted verification adapter | **PASS (isolated API only)** | Isolated verifier mismatch is rejected; matching independent evidence reaches `REFUNDED` only after CAS. No live provider evidence. |
| A08 Race/duplicate/stale revision | **PASS (isolated API only)** | Revision conflict and cross-entry request race tests pass; no duplicate request/outbox/audit rows. Browser duplicate-click test is NOT_RUN. |
| A09 Already DELIVERED refund denial | **PASS (isolated API only)** | Backend eligibility and fulfillment concurrency tests deny the transition. Browser denial path NOT_RUN. |
| A10 RECONCILING purchase outcome | **PASS** | Browser list showed `Đang đối soát`; assertions reject `WAITING_FOR_STOCK`, `Mua lại`, and “out of stock” language. |
| A11 Supplier lookup unavailable | **PASS (source/API boundary)** | Local `RECONCILING`/`SUPPLIER_UNKNOWN` state is preserved; no supplier POST or guessed success is made. Official supplier GET capability remains UNVERIFIED. |
| A12 24-hour overdue | **NOT_RUN (browser)** | SQL/API computes `slaDueAt`, `slaOverdue`, and `overdue=true`; a dedicated aged fixture was not used in this browser run. |
| A13 Manual review and safe delivery retry | **PASS (source/API tests only)** | Existing retry route is Owner-only and queues delivery only; no browser click or worker start was used. |
| A14 401/403 role denial | **PASS (API/BFF tests only)** | Anonymous, wrong role, forged Authorization, CSRF and Origin cases are rejected. No anonymous browser page was run. |
| A15 CSRF/Origin/malformed/foreign ID | **PASS (BFF/API tests only)** | BFF and Fastify tests assert rejection with no mutation. Browser interception of malformed requests was NOT_RUN. |
| A16 422/409/503/transient failures | **PASS (client/API tests only)** | Error envelopes, no mutation retry, refresh-after-409 and actionable error mapping pass. A browser fault-injection run was NOT_RUN. |
| A17 Empty/zero/null values | **PASS (unit/API)** | Empty queue, verified zero, null capture and null stock tests pass; UI renders `Chưa xác minh` instead of converting null to the order amount. Dedicated empty browser fixture NOT_RUN. |
| A18 Mobile drawer/table | **PASS** | 390px browser screenshot and `scrollWidth <= innerWidth + 1`; no page overflow or clipped queue controls. Drawer mobile interaction itself was not opened. |
| A19 Idle 30–60 seconds | **NOT_RUN** | Source uses abortable fetches and bounded refresh; no timed idle observation was performed in this run. |
| A20 Refresh/back navigation | **PASS (partial)** | Browser navigated repeatedly to `/orders?tab=resolutions` and retained the selected tab and fresh server state. Back-button/filter persistence was not exhaustively exercised. |

No browser case caused payment-link creation, supplier purchase, refund, Telegram send, or production DB writes. Cases marked API/unit/source-only are not browser PASS claims.
