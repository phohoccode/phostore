# Task backlog

## P01

- [x] Pin Node 22.13.1, pnpm 10.34.5, TypeScript, grammY and SDK boundaries.
- [x] Create apps/packages workspace with strict config.
- [x] Add migrations, synthetic seed settings, disposable DB and RLS tests.
- [x] Add structured redacted logger, correlation IDs, health checks and opt-in live read-only provider checks.
- [x] Keep payment, supplier purchase, cancel, refund and webhook registration disabled.

## P02

- [x] Implement GET-only Partner adapter with strict tolerant-field Zod parsing, filters, detail, bounded retry/rate pacing and no mock runtime fallback.
- [x] Capture live products/detail/categories/balance shapes with redacted audit; keep Partner vs Tele API auth distinction explicit.
- [x] Add additive catalog/sync-run/balance migrations, RLS, local isolated schema tests and repeatable seed.
- [x] Sync catalog/balance idempotently with pagination guards, advisory lock, rollback on failure, safe disappearance handling and low-balance snapshots.
- [x] Preserve shop title/description/price/publish/version; add margin/cost-review warnings, stale-write validation and audit actor.
- [x] Add authenticated admin catalog/read-model/sync routes, health/freshness contract and ENV-driven scheduler reconciliation.
- [ ] Resolve partner_ref idempotency, order history semantics, rate quota, resale rights and white-label claims (P05/commercial gate).

## P03-P04

- [x] P03 bot menu/catalog/order/support, update dedupe, private-chat gate, bounded callbacks and test allowlist.
- [x] P03 customer-safe local read model, pagination, preview-only flow and ownership checks.
- [x] P03 deterministic PostgreSQL bot/repository QA; no payment, supplier POST or delivery.
- [ ] One-time customer/web account link (requires a separately scoped website flow).
- [ ] Website public catalog and checkout shell without cost/secrets.
- [x] P04 dry-run payment snapshot/inbox/state engine and owner-scoped Telegram QR test flow.
- [x] P04 official `@payos/node` 2.0.5 SDK contract, signed fixture verification and read-only admin payment contract/routes.
- [x] P04 isolated PostgreSQL/mocked provider tests; no live payOS, Telegram charge or supplier POST.
- [ ] Validate merchant/live payOS acceptance and deployment only after separate compliance/security/ops gates; pinned SDK and synthetic signature contracts are complete, with no connected sandbox or live payment evidence.
- [ ] Decide Stars phase separately; retain in-bot payOS digital QR block.

## P05 (isolated TEST only)

- [x] Audit authoritative paid-event/outbox boundary and document supplier uncertainties/NO_GO.
- [x] Add local migration 0007, immutable snapshots, signed payment provenance and explicit synthetic authorization.
- [x] Implement lease/CAS test worker, stable partner_ref, fencing and crash recovery.
- [x] Implement reconciliation cases and read-only review queue; never blind retry supplier POST.
- [x] Normalize strict Partner responses, encrypt owner-bound fulfillment and handle delivery independently.
- [x] Add safe authenticated admin DTOs/routes, timeline, queue metrics and Gemini contract.
- [x] Verify T01-T17 local failure matrix, P01-P04 regression and deterministic intercepted demo (128 tests total).
- [ ] Resolve supplier/commercial/settlement gates and obtain separately scoped live-transaction authorization before real purchase.

## P06-P07 (not started by P05)

- [x] P06 preflight actual catalog/payment/fulfillment routes and document VERIFIED/MISSING/BLOCKED scope.
- [x] Publish `@sumistore/admin-server` typed server SDK with exact paths, DTOs, auth/session adapter, safe errors, GET retry and versioned mutations.
- [x] Add P06 API inventory, data mapping, auth/security, QA and handoff contracts without editing `apps/admin/**`; verify local API DTOs against shared contracts.
- [ ] Gemini wire the SDK through Supabase SSR HttpOnly cookies, server BFF/actions, origin/CSRF checks and dynamic/no-store private pages; current client token/sessionStorage wiring is not accepted as production auth.
- [ ] Add reviewed read-only Orders/Customers/Settings/overview contracts only when authoritative data and semantics exist.
- [ ] Integrate authenticated admin reports/alerts under Gemini ownership after secure SSR wiring.
- [ ] P07 operational monitoring, recovery/deployment drills and explicit go-live review.

## P07 progress (2026-11-03)

- [x] Audit current runtime/UI/API reality and publish P07 inventory, contract, auth/BFF, E2E, operator, runbook, QA and handoff documents.
- [x] Implement authenticated PostgreSQL-backed orders/customers/overview/settings read routes with shared DTOs and SDK methods.
- [x] Add persisted encrypted admin session schema and server-only TTL/revocation/rotation/CSRF primitives.
- [ ] Gemini replace the client DEMO/sessionStorage auth and generic browser bearer proxy with SSR HttpOnly session/BFF wrappers.
- [ ] Run browser E2E and real-provider read smoke after Gemini wiring; keep live payment/supplier/delivery disabled until separately approved.
