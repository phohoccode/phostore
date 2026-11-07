# P17 QA Matrix

Checkpoint: 2026-11-07. PASS describes isolated execution, not live acceptance.

## Current focused evidence

| Scope | Result | Evidence and limits |
| --- | --- | --- |
| P17 API and delivery integration | PASS 10/10 | `apps/api/src/order-resolution.test.ts` (7) and P17 cases in `fulfillment.test.ts` (3). Temporary PostgreSQL schemas; no real payment, supplier or Telegram I/O. |
| Next BFF security | PASS 5/5 | `apps/admin/__tests__/p17-bff.test.ts`: session/CSRF/origin rejection, one authenticated forwarding, strict overdue filter. Real Next handlers, in-memory encrypted sessions, intercepted API. |
| Admin regression | PASS 22/22 | Admin package tests, including the five BFF cases. |
| Admin server client | PASS 11/11 | `packages/admin-server/src/index.test.ts`; exact routes, no mutation retry, overdue query. Excludes session tests. |
| Fulfillment regression | PASS 40/40 | Last focused run included P16B lease/dedupe, 429/403/timeout, encrypted delivery, copy presentation. |
| Bot regression | PASS 45/45 | Full Bot suite after preserving the refund amount display through requested/review/pending states. |
| Trusted refund boundary | PASS | `apps/api/src/order-resolution.test.ts`: verifier mismatch is rejected; independently returned evidence reaches `REFUNDED` only after the final revision/row-lock check. Default runtime still has no verifier. |
| Type checks | PASS | Latest API, Admin, admin-server checks. |
| Whitespace | PASS | `git diff --check`. |

Database/engine test flags: `NODE_ENV=test`, `APP_ENV=test`, `PURCHASE_RUNTIME_MODE=disabled`, `PAYMENT_RUNTIME_MODE=disabled`. Build dependencies first: workspace imports resolve compiled exports. BFF tests set synthetic session key/origin, intercept HTTP, and restore overrides.

## Requirement coverage

| Case | Status | Coverage / remaining gap |
| --- | --- | --- |
| G1 migrations | PASS | Persistent local runner applied `0027` after schema-verifying the historical `0026` checksum; temporary schemas apply the full chain and repeat both migrations safely. No V1 dependency. |
| G2 repeated status | PARTIAL | Ten owner reads leave worker job count unchanged; foreign owner rejected. Supplier lookup not implemented. |
| G3 purchased, failed delivery and retry | PARTIAL | Existing fulfillment retry regression; P17 ZIP retry capability needs integrated coverage. |
| G4 delivered rejects refund | PARTIAL | Concurrent engine test completes intercepted text delivery then rejects refund. Final P09 ZIP ACK regression remains. |
| G5 unknown supplier request | PASS for isolated DB state | Valid state-machine path to `RECONCILING` accepts one review request, leaves `refund_state=NONE`, does not retry jobs, and blocks pending confirmation. External supplier lookup remains unsupported. |
| G6 concurrency | PASS | One request/outbox row in cross-entry race; one Owner transition in revision race. Webhook replay covered in fulfillment regression. |
| G7 authorization | PASS for isolated coverage | API 401/403/409/422, P10 ownership, BFF session/CSRF/origin, and full Bot/group regression pass. |
| G8 evidence/amount | PASS for isolated trusted boundary | Arbitrary metadata cannot enable REFUNDED; corrupted capture disables pending mutation; injected verifier success is covered. Live provider/bank verification remains NOT_RUN. |
| G9 delivery/refund | PASS for tested paths | Refund-first fences dispatch; delivery-first blocks pending; concurrent claim/record permits one winner. Expired leases and Telegram retries covered separately. Synthetic TestFulfillmentEngine, not live ZIP race proof. |
| G10 browser | NOT_RUN | Handler tests are not browser UI tests. No Admin UI redesign. |
| G11 workspace regression | PASS | Root `pnpm test` now sets the isolated flags itself and passes; `pnpm typecheck`, `pnpm lint`, and `pnpm build` also pass. The latest full run covered 319 tests across workspace suites. |

## Remaining evidence and deployment limits

- SLA test proves an undelivered order older than 24 hours enters the queue. Delivered/refunded exclusions exist in SQL but lack explicit assertions. No automatic Owner reminder transport exists.
- `pnpm db:where`: local Docker, development, `127.0.0.1:54329/sumistore`, latest recorded migration `0027_p17_refund_guards.sql`. No production migration was executed.
- Official supplier GET/refund capability verification remains UNVERIFIED. Source adapters alone do not establish provider-wide capabilities.
- Real supplier lookup, external refund, customer Telegram send, live E2E: NOT_RUN. No production migration executed.
- Historical P09 ten-worker test intermittently reported purchase POST=1, sends=0. Added diagnostics and passing reruns do not establish root cause or a production fix.
