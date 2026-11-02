# P05 handoff

P05 implements a local, production-shaped purchase/fulfillment architecture without live monetary or supplier operations. Codex-owned additions are migration 0007, `@sumistore/fulfillment`, typed Partner purchase boundaries/fakes in `@sumistore/sumistore`, contract/API read DTOs, test worker/demo and P05 documents. `apps/admin/**` remains Gemini-owned.

## Setup and demo

```powershell
pnpm install --frozen-lockfile
pnpm -r --filter '!@sumistore/admin' build
docker compose up -d postgres
$env:LOCAL_DATABASE_URL='postgresql://sumistore:sumistore_dev_only@127.0.0.1:54329/sumistore'
pnpm db:migrate
pnpm demo:p05 -- --synthetic
```

The demo creates an isolated schema, an SDK-signed synthetic P04 PAID receipt, a fake approved product, one stable purchase reference, encrypted entitlement and one intercepted private delivery. It proves ciphertext exists and the admin DTO is redacted. It never reads `.env`, uses production `DATABASE_URL`, calls SumiStore POST, sends Telegram, creates money or uses source stock.

Expected output: `demo=P05_SYNTHETIC_ONLY`, `supplierCalls=1` (fake provider), `blockedProviderHttpAttempts=0`, `interceptedDeliveryCount=1`, `storage.encrypted=true`, nonce/tag lengths 12/16, `detail.purchaseStatus=DELIVERED`, `detail.mode=TEST`, `detail.secretsRedacted=true`. IDs/timestamps differ each run. The isolated schema and ephemeral key are removed/discarded after the command; there is no persistent admin demo seed or live credential fallback. Backend packages must be built first on a clean checkout: `pnpm -r --filter '!@sumistore/admin' build`.

`apps/worker/src/index.ts` remains the foundation worker with no live purchase handler. `apps/worker/src/p05.ts` is an explicit TEST engine wrapper and is not selected by ordinary worker startup. Do not turn it on through an env flag in production.

## Schema and transaction boundary

Migration 0007 is additive. It adds P05 supplier snapshots/leases and attempt metadata, explicit signature provenance on P04 inbox, immutable supplier product snapshot, synthetic authorization, fulfillment owner/sealed-data constraints, `purchase_events`, `reconciliation_cases`, delivery uncertainty and relevant indexes/RLS. Existing `supplier_purchases`, `purchase_attempts`, `fulfillments`, `delivery_attempts` and `worker_jobs` are reused. POST/Telegram calls happen outside SQL transactions; commit uses lease token/fencing checks. Stable `partner_ref` is unique locally but supplier-side idempotency is UNVERIFIED.

Docker PostgreSQL can report a bridge address from `inet_server_addr()`. The P05 boundary checks the actual client connection URL for loopback, forbids URL connection options and requires `current_schema()` to match `test_<32 hex>`. It rejects the persistent public schema. This does not permit remote databases.

## Workspace changes for Gemini rebase

Root `package.json` adds only `demo:p05`; `pnpm-lock.yaml` adds the fulfillment workspace importer and links from API/worker (plus the API test dependency on supplier). No new external dependency version is introduced. API/worker manifests and TypeScript project references include fulfillment; worker also references supplier. Shared contracts export `fulfillment.ts`; existing DTO names are retained. `.env.example` adds P05 usage comments and retains disabled defaults; `.env` is untouched. Keep Gemini's existing `apps/admin/**` changes when rebasing. No admin source, build output or formatting was produced by this P05 work.

## Verified handoff

Backend regression: **128 passed, 0 failed**. Typecheck, build, lint, format, migration checksum verification, seven HTTP smoke checks, persistent read-model check and the P05 demo all exited 0. Full counts and T01-T17 evidence are in `P05_QA_REPORT.md`.

## APIs for Gemini

Read [P05_ADMIN_FULFILLMENT_CONTRACT.md](P05_ADMIN_FULFILLMENT_CONTRACT.md). Routes are `/admin/fulfillment`, `/admin/fulfillment/:id`, `/admin/fulfillment/reconciliation`, `/admin/fulfillment/health`, `/admin/fulfillment/metrics`. They require existing P02 bearer/member auth and expose only TEST safe projections. There is no force-paid, supplier retry, refund, decrypt or uncertain-delivery mutation.

## Release gates

Live remains NO_GO until Telegram channel policy, reseller/license rights, supplier `partner_ref` idempotency/history/reconciliation, settlement proof, security/ops review and separate real-transaction authorization are complete. P05 does not start P06 and does not silently switch payment architecture.
