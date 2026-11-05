# Roadmap P00-P07

| Phase | Deliverable | Exit criteria | Dependency |
|---|---|---|---|
| P00 | Discovery, PRD, architecture, ERD, state, risks | Consistent docs, compliance gate, no live transaction | None |
| P01 | pnpm workspace, config, migrations, logging, mocks | Typecheck/lint/build, disposable DB, secret scan and live read-only config | P00 |
| P02 | Partner client, catalog/balance sync, pricing | Live GET verification, response contract capture and approved products | S1-S7 |
| P03 | Bot UX, customer links, website catalog shell | Ownership/security tests, no payment confirmation | P01/P02 |
| P04 | payOS TEST QR foundation, signed webhook, reconciliation; separate Stars decision | TEST-only verification and local QA; live payOS remains gated; compliance review | P1-P4 |
| P05 | Purchase/delivery/reconciliation workers and encryption | Crash/timeout/concurrency tests and runbook | S1/S2/S5/S6 |
| P06 | Admin server integration, auth and real-data contract | Typed server SDK, verified auth boundary, null-aware DTO mapping; secure UI SSR wiring remains Gemini handoff | P02-P05 |
| P07 | Integration, security, Docker, deployment gate | No critical findings, recovery drill, explicit go-live approval | All |

P00-P03 and the P04 TEST foundation are implemented. P05 purchase/delivery/reconciliation is implemented and verified only in isolated local TEST mode. Commercial Telegram checkout and live supplier purchase remain blocked. P06-P07 are not started by this backend handoff.

## P01 execution status (2026-11-02)

Foundation implementation is complete in Codex-owned areas: workspace/config/contracts/security, API/Bot/Worker boundaries, database migrations and queue, supplier/payOS boundaries, tests, and handoff docs. `apps/admin/**` remains Gemini-owned. No payment, supplier purchase, cancel, refund, Telegram webhook registration, or production write was executed.

## P02 execution status (2026-11-02)

P02 catalog foundation is complete in Codex-owned areas: observed live Partner v1 GET schemas, strict parser/DTO, additive migrations 0004-0005, transactional catalog/balance sync, stale-write protected admin routes, Supabase/admin authorization boundary, scheduler CLI and local/live QA. P02 did not send any supplier POST or payment/Telegram operation. Admin UI wiring remains Gemini's follow-up.

## P03 execution status (2026-11-02)

P03 customer bot is complete in Codex-owned areas: Vietnamese private-chat menu, local P02 catalog browsing, approved text/public DTO boundary, HMAC callbacks, pagination, preview-only quantity/total, truthful orders/support/terms, update dedupe, rate limits, safe Telegram retry/edit fallback, test allowlist and PostgreSQL consumer lock. P03 did not send Telegram messages, create payments/orders, call supplier purchase endpoints, register a webhook, or deploy.

## P04 execution status (2026-11-02)

P04 QR payment foundation is implemented in dry-run TEST mode only. It adds immutable payment snapshots, payOS link/inbox/event/payment-notification tables, owner-scoped checkout/status/cancel callbacks, verified SDK-backed test adapter, PNG QR rendering labelled TEST, idempotent payment transitions, read-only admin payment contracts/routes and bounded reconciliation. The requested payOS QR-in-Telegram commerce path remains `PLATFORM_COMPLIANCE_BLOCKED` under Telegram's digital-goods Stars policy. `PAYMENT_RUNTIME_MODE=disabled` and `PURCHASE_RUNTIME_MODE=disabled` remain the default until their respective reviewed activation paths are configured.

## P05 execution status (2026-11-03)

P05 TEST implementation is complete: migration 0007 reuses existing purchase/attempt/fulfillment/outbox tables; signed payment provenance and explicit isolated-fixture authorization gate purchase; stable Partner reference, one-dispatch CAS, lease fencing and reconciliation prevent blind retries; AES-GCM seals owner-bound entitlements; separate intercepted private delivery handles failures/uncertainty; authenticated read-only admin DTOs expose safe timelines and queue counts. Ordinary worker startup still has no live purchase handler.

Final backend regression: 128 tests passed, 0 failed, including P01-P04. Typecheck, build, lint, format, local migrations, API smoke and deterministic P05 demo passed. See `P05_QA_REPORT.md` and `P05_HANDOFF.md`. No real supplier POST, monetary action, Telegram delivery, remote migration, deploy or P06 implementation was performed. Supplier idempotency/history/rights and commercial channel/settlement gates remain unresolved.

## P06 execution status (2026-11-03)

Codex P06 backend scope is delivered in `@sumistore/admin-server`: exact P02/P04/P05 route adapters, server session boundary, bounded GET retry/refresh, no-store/error handling, additive catalog DTO types, precheck/inventory/mapping/auth/SDK/QA/handoff documents and contract tests. Verification passed for the SDK (4 tests), API route/DTO/auth suites (15 tests), workspace regression and local smoke/read-model checks; no `apps/admin/**` file was edited by Codex. Gemini's current client/demo wiring is not accepted as secure SSR evidence until HttpOnly Supabase session, server BFF/actions and CSRF/origin checks are wired. P06 did not enable live commerce; P07 extends the backend read contracts without enabling it.

## P07 execution status (2026-11-03)

P07 backend/read-model work is implemented locally: PostgreSQL-backed orders, customers, overview and safe settings routes; shared DTOs and SDK methods; persisted encrypted admin-session migration and server session/CSRF primitives; reality audit, contract, E2E, operator and runbook documents. API and session tests pass on loopback PostgreSQL. Browser SSR/BFF wiring remains blocked pending Gemini ownership; live payments, supplier purchase, Telegram delivery and production deployment remain NO_GO.
