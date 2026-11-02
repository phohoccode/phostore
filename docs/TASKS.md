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
- [x] Add authenticated admin catalog/read-model/sync routes, health/freshness contract and scheduler opt-in.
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

## P05-P07

- [ ] Implement lease/CAS worker and stable partner_ref.
- [ ] Implement reconciliation/manual review; never blind retry supplier POST.
- [ ] Encrypt fulfillment and retry delivery independently.
- [ ] Add admin pages, reports, audit, alerts, concurrency/security/deployment drills.
