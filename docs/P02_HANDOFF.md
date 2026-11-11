# P02 handoff

P02 backend is implemented; P03-P07 are not started. Runtime supplier access is live GET-only. Tests instantiate explicit synthetic fixtures. No supplier purchase, payOS operation, production deploy, Telegram message or remote migration/write was executed.

## Changed areas

- `packages/sumistore`: products/detail/categories/balance parsers, pagination/filter encoding, safe GET retry/timeout/abort/rate pacing, redacted transport fixtures and tests. GET orders retained but excluded from sync.
- `packages/catalog`: transactional full/partial/detail/wallet sync, advisory concurrency lock, recorded runs/errors, repository/read models, pricing/margin/freshness/version/audit rules, opt-in local CLI/scheduler and real DB tests.
- `packages/contracts/src/catalog.ts`: admin DTO types; baseline P01 types preserved.
- `packages/config`: bounded sync/rate/threshold config; `.env.example` includes new variables with safe defaults. Existing `.env` is untouched.
- `packages/database/src/testing.ts`: isolated loopback PostgreSQL schema harness for repeatable integration tests.
- `apps/api`: authenticated catalog/product/wallet/sync/health routes and Supabase token + active DB admin verification; P01 endpoints stay intact.
- `supabase/migrations/0004_catalog.sql`, `0005_catalog_price_review.sql`: additive changes on existing catalog tables, sync and balance history, RLS, stock checks, indexes and reviewed cost. Seed updated for the latest stock constraint; still synthetic.
- Root scripts/lockfile, HTTP smoke, opt-in live smoke, P02 docs and roadmap/backlog.

`apps/admin/**` is Gemini-owned. Its parallel P02 edits remain intact; Codex did not edit, format, generate or build that tree. See `docs/P02_DATA_CONTRACT.md` for mapping the current P02 UI extensions. The UI handoff's suggestion to edit its provider does not override the user's explicit ownership rule.

## Local PowerShell setup and GET-only smoke

Use Node 22.13.1 and pnpm 10.34.5. Keep secrets local; never paste them into a command/chat or commit `.env`.

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
pnpm install --frozen-lockfile
docker compose up -d postgres
$env:LOCAL_DATABASE_URL='postgresql://sumistore:sumistore_dev_only@127.0.0.1:54329/sumistore'
pnpm db:migrate
# Optional synthetic local seed; excluded from source identity counts.
pnpm db:seed
pnpm -r --filter '!@sumistore/admin' typecheck
pnpm lint
pnpm format:check
pnpm -r --filter '!@sumistore/admin' test
pnpm -r --filter '!@sumistore/admin' build
pnpm test:smoke
```

After supplying SUMISTORE_PARTNER_API_KEY in `.env`, opt into real reads explicitly:

```powershell
$env:LIVE_READ_ONLY_CONSENT='true'
# Existing .env MAX_RETRIES=0 remains respected; 2 is recommended for transient GET errors.
$env:SUMISTORE_MAX_RETRIES='2'
pnpm catalog:sync:local -- --live-read-only
pnpm catalog:sync:local -- --live-read-only --balance
pnpm test:p02:live -- --live-read-only
Remove-Item Env:LIVE_READ_ONLY_CONSENT
Remove-Item Env:SUMISTORE_MAX_RETRIES
```

The smoke makes real GET requests and writes normalized catalog/balance only to the explicit loopback DB. It outputs counters/status, not source content or wallet amount. PRODUCT refresh can be run through the authenticated sync route or CLI `--product=<external-id>`; it populates source description without touching shop overrides. No credentials are placed in CLI arguments.

On Ubuntu use the same commands and `export LOCAL_DATABASE_URL=...`, `export LIVE_READ_ONLY_CONSENT=true`; clear with `unset`. Scripts contain no drive-letter paths.

## Admin connection

Start `pnpm dev:api` with the explicit local DB environment. Local override takes precedence; otherwise the backend API uses DATABASE_URL, never running migrations itself. Before remote use, its schema rollout must be reviewed/authorized separately. Configure SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY locally, then provision the intended verified Supabase subject in the target DB's `admin_users` through a reviewed operation. No user was auto-enrolled by P02.

Gemini's future server provider should supply a valid access token, read paginated `/admin/catalog/products`, PATCH with version, and poll `/admin/catalog/sync-runs/:id`. Cost/balance are admin-only. Missing credentials/member/session => 401; missing supplier consent => sync 503. Browser login/session integration and live admin enrollment verification are NOT RUN in P02; the verifier/authorization paths are tested with synthetic auth transport and real local DB.

The production Worker uses `CATALOG_SYNC_INTERVAL_SECONDS=900` by default and reconciles that deployment-managed value into PostgreSQL every scheduler tick. Set it to `0` to disable deployment-managed scheduling, or choose a supported cadence of at least 300 seconds. An owner-edited Admin setting remains authoritative. For the local CLI, set the ENV and `LIVE_READ_ONLY_CONSENT=true`, then run `pnpm catalog:schedule:local -- --live-read-only`. Choose a matching freshness TTL. The DB lock prevents overlap with manual sync.

## Follow-up gates

- Wire Gemini's authenticated server provider; resolve nullable unconfigured price/unknown balance explicitly rather than presenting 0 as real data.
- Apply reviewed migrations remotely only after authorization. Retain session-level DB connectivity for advisory locks; do not use transaction pooling for sync.
- Verify supplier commercial rights, permanent ID/sort semantics, quota, white-label claims and Partner reconciliation/idempotency before purchase phases.
- P03 handles bot/customer UX; P04/P05 implement payment/purchase under their own gates. P02 product publish config does not enable sales. In-bot payOS digital-goods checkout remains COMPLIANCE_BLOCKED.
- Scale beyond 10,000 filtered catalog candidates needs a SQL read model. Description detail refresh is explicit, avoiding automatic 500+ GET detail bursts per full scan.

Evidence and exact commands/results: `docs/P02_QA_REPORT.md`. Live schemas: `docs/P02_API_SCHEMA_AUDIT.md`. Failure/recovery: `docs/P02_SYNC_DESIGN.md`.
