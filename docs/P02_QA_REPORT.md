# P02 QA report

Date: 2026-11-02. All commands ran from `E:\phohoccodeshop_bot`. No secret values, raw supplier payloads, wallet amounts, customer/account identifiers or response bodies were printed. `apps/admin/**` remained Gemini-owned and was not edited by Codex.

## Live evidence

- `pnpm db:migrate` with loopback `LOCAL_DATABASE_URL`: PASS; additive migrations `0004_catalog.sql` and `0005_catalog_price_review.sql` applied.
- Real Partner GET shape probe (redacted): list/detail/categories/balance returned HTTP 200. Observed list shape includes `product_id`, `name`, `category`, VND `price`, integer `stock`, `is_available`, root `page/limit/total/count`; detail adds `description`; wallet validates `data.balance` + `currency=VND`.
- `LIVE_READ_ONLY_CONSENT=true pnpm catalog:sync:local -- --live-read-only`: PASS; FULL run `SUCCEEDED`, 6 pages, 504 products, 113 category references, 0 unavailable. It wrote only normalized records to local PostgreSQL.
- `LIVE_READ_ONLY_CONSENT=true pnpm catalog:sync:local -- --live-read-only --balance`: PASS; BALANCE run `SUCCEEDED` and stored a validated snapshot without persisting account fields.
- `pnpm test:p02:live -- --live-read-only`: PASS; a second real FULL sync remained idempotent (504 source products, 505 local rows including the synthetic P01 seed, distinct-ID count equal), PRODUCT detail refresh PASS, BALANCE schema sync PASS, local read model contained 505 rows with new products unpublished.
- Exploratory Node calls encountered transient connection timeouts twice; bounded retries and the later live sync completed successfully. No timeout was treated as a schema or integration PASS.

## Automated evidence

- `pnpm install --frozen-lockfile`: PASS.
- `pnpm -r --filter '!@sumistore/admin' typecheck`: PASS across 11 Codex-owned workspaces.
- `pnpm -r --filter '!@sumistore/admin' build`: PASS across 11 Codex-owned workspaces.
- `pnpm lint`: PASS.
- `pnpm format:check`: PASS.
- `git diff --check`: PASS.
- Secret exact-value scan over Codex source/docs/tests (excluding ignored `.env` and placeholder `.env.example`): PASS; no configured provider credential value matched.
- `LOCAL_DATABASE_URL=... pnpm -r --filter '!@sumistore/admin' test`: PASS. Counts: Config 5; Security 3; Database 6; Supplier transport/schema 14; Catalog sync/repository/RLS 11; API/auth/routes plus P01 server tests 11; Bot 5; Worker 2; payOS 3. Total 60 tests; empty test packages are not counted.
- `pnpm test:smoke`: PASS after build: `/health` 200, `/ready` 200, unauthenticated admin/catalog paths 401; no private fields in response checks.
- Admin source was not built/generated/formatted by Codex in P02. Gemini's `apps/admin/P02_UI_HANDOFF.md` independently reports its own UI QA; this report does not treat those results as backend verification.

## Covered invariants

1. GET-only supplier requests: methods/allowlist/origin/redirect/body limits, timeout/abort, 401/403/429/5xx behavior, Retry-After, parser/schema rejection and no sensitive error body.
2. Pagination: filter encoding, stable total/page/limit, duplicate IDs, incomplete/empty pages, max-page guard and safe empty/shrink abort.
3. Catalog: first sync creates disabled shop records; repeated full sync has no duplicates; partial/detail sync never disables unseen products; full disappearance uses a bounded missing threshold; failed page rolls back all catalog writes.
4. Separation: supplier rename/category/cost/stock updates while shop title/description/sale price/publish/sort/version remain intact. New cost over the configured review threshold raises a warning; sync never edits sale price.
5. Pricing/publication: positive VND, margin bps/bigint arithmetic, cost/stock/freshness gates, explicit publish validation, negative margin visibility, stale version 409 and audited actor/fields.
6. Wallet: validated VND snapshot, low-balance threshold, last-known balance retention, stale/error state and no transaction-history fabrication.
7. Concurrency/recovery: two sync lock contention, orphan RUNNING recovery, advisory lock release, signal shutdown, version race, isolated local schemas and no public RLS access.
8. Admin API: bearer verifier + Supabase user lookup + active OWNER/ADMIN DB role, denial of spoofed headers/user metadata, safe envelopes, query/body validation, admin-only costs/balance and no public mutation route.

## PASS / NOT RUN / blockers

- PASS: P02 client, strict observed DTO parser, migrations, local sync, real GET sync, admin contract/routes, auth boundary, ENV-driven scheduler reconciliation, tests and docs.
- NOT RUN: production/remote migration; API remote DB rollout; Admin browser session wiring; supplier POST/order lookup import; payOS create/cancel/refund/webhook; Telegram send/webhook registration; purchase/reconciliation; automatic alert delivery.
- UNVERIFIED: Partner `partner_ref` idempotency and reconciliation, order retention/lookup semantics, formal rate quota/error envelope, long-term IDs/sort/filter snapshot behavior, resale/white-label rights, full supplier permission. These remain P05/commercial gates.

P02 is complete within its explicit GET-only/catalog scope. P03-P07 remain out of scope. See [schema audit](P02_API_SCHEMA_AUDIT.md), [data contract](P02_DATA_CONTRACT.md), [sync design](P02_SYNC_DESIGN.md) and [handoff](P02_HANDOFF.md).
