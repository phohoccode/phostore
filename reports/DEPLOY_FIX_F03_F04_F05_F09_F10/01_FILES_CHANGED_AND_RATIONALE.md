# File thay ??i v? l? do

Baseline: main `7946cc2ca35d9eb6e172efd8793931f8a3c1e8ea`. Kh?ng reset/stash/force checkout, kh?ng thay .env hay migrations. [Fingerprint manifest](evidence/source-fingerprints.json) ghi SHA-256 source ?? ??i chi?u v?i image/runtime. C?c v? tr? d??i ??y theo worktree cu?i.

| Ngu?n | Thay ??i / l? do |
|---|---|
| `compose.production.yml:9`, `:52`, `:72`, `:116`, `:157` | Per-service ENV, safe defaults, readiness healthcheck, Bot opt-in v? graceful stop; Admin direct Node start tr?nh Corepack network khi startup |
| `.env.production.example:39`, `deploy/compose.keyring.yml:1` | Polling/fulfillment/lease sample; secret file mount ri?ng Admin/Worker, kh?ng raw key trong YAML |
| `.dockerignore:15`, `Dockerfile:36` | B? QA/test/secret/build variants kh?i image context; COPY chown tr?nh layer chown to?n app |
| `packages/config/src/index.ts:78`, `:126` | Keyring path, readiness/lease bounds, polling mode/token exclusivity; config tests |
| `apps/bot/src/bot.ts:507`, `:539` | Abort long poll, remove startup menu mutation, conflict/backoff sanitized, health callback, drain tr??c unlock |
| `apps/bot/src/index.ts:23`, `:79`, `polling-lock.ts:14`, `health.ts:1` | Runtime health lifecycle, DB check, explicit lock conflict; CLI TTL check |
| `apps/worker/src/fulfillment-runtime.ts:12` | Full keyring + historical-version inventory/sample decrypt, enabled config/test-harness guard; unchanged queue/CAS/dispatch semantics |
| `apps/worker/src/observability.ts:4`, `index.ts:57`, `runner.ts:23`, `health.ts:1` | Independent progress-aware heartbeat/capability/queue metrics; observer hook ? runner, health CLI v? shutdown |
| `packages/security/src/fulfillment-keyring.ts:11`, `:54`, `index.ts` | Shared exact-version loader, canonical encoding/size/key separation, sanitized errors; gi? ciphertext/AAD format |
| `packages/fulfillment/src/index.ts:520` | Duplicate entitlement fingerprints gi? m?i retained key ?? rotation kh?ng m? l?i credential ?? d?ng |
| `packages/database/src/readiness.ts:30`, `runtime-health.ts:16`, `index.ts`, `package.json` | Bounded single-flight manifest/schema/rights readiness; atomic health file, exports |
| `packages/database/src/testing.ts:14` | Test-only schema migration ledger/checksum ??ng v?i production migration runner ?? test readiness th?t |
| `apps/api/src/index.ts:19`, `:46` | Idle pool errors sanitized, shared DB readiness thay SELECT1/public-only probe |
| `apps/admin/src/lib/server/customer-orders.ts:37`, `:161`, `session.ts:115` | Server-only historical ZIP key lookup; idle pool error handling kh?ng leak raw PG exception |
| `apps/admin/src/lib/server/readiness.ts:5`, `src/app/api/ready/route.ts:1` | DB/session/Auth config/upstream API readiness, safe no-store response |
| `packages/admin-server/src/index.ts:188` | Ch? th?m internal Compose `http://api:3001/` origin; gi? arbitrary HTTP/credentials rejection; regression test |
| `apps/admin/tsconfig.json`, `apps/worker/package.json`, `apps/worker/tsconfig.json`, `pnpm-lock.yaml` | Workspace security dependency/readiness subpath; lock peer snapshots do pnpm normalize, kh?ng n?ng phi?n b?n dependency security |
| Tests m?i/c?p nh?t | Keyring, DB readiness, actual Bot polling/lock/dedupe/drain, Worker factory/long job/rotation, server-only P10/health, origin contract |
| `tests/deploy/{compose-acceptance,fixtures,provider}.mjs` | Test-only production entrypoint harness, disposable DB + schema, isolated TLS provider boundaries, actual browser downloads/restart/restore; kh?ng import runtime |
| `reports/DEPLOY_FIX_F03_F04_F05_F09_F10/**` | K?t qu?, commands/redacted evidence v? handoff 00?09 |

## C?c file c? s?n ???c b?o to?n

`apps/admin/src/app/login/page.tsx`, `apps/admin/src/components/LoginForm.tsx` v? `apps/admin/__tests__/login-ui.test.ts` c? trong [baseline audit](evidence/baseline.json) tr??c task. Kh?ng s?a/commit ch?ng trong scope backend/deploy. UI pages/drawers/style c?n l?i kh?ng b? s?a. Kh?ng g?p b?o c?o audit c? v?o commit s?a n?m finding; b?o c?o c? gi? nguy?n tr?n disk v? l? ngu?n tham chi?u l?ch s?.

## Danh s?ch ch?nh x?c source/config/test thu?c commit

- `.dockerignore`
- `.env.production.example`
- `Dockerfile`
- `apps/admin/src/lib/server/customer-orders.ts`
- `apps/admin/src/lib/server/session.ts`
- `apps/admin/tsconfig.json`
- `apps/api/src/index.ts`
- `apps/bot/src/bot.ts`
- `apps/bot/src/index.ts`
- `apps/bot/src/p03.test.ts`
- `apps/bot/src/polling-lock.ts`
- `apps/worker/package.json`
- `apps/worker/src/fulfillment-runtime.test.ts`
- `apps/worker/src/fulfillment-runtime.ts`
- `apps/worker/src/index.ts`
- `apps/worker/src/runner.ts`
- `apps/worker/tsconfig.json`
- `compose.production.yml`
- `packages/admin-server/src/index.test.ts`
- `packages/admin-server/src/index.ts`
- `packages/config/src/index.test.ts`
- `packages/config/src/index.ts`
- `packages/database/package.json`
- `packages/database/src/index.ts`
- `packages/database/src/testing.ts`
- `packages/fulfillment/src/index.ts`
- `packages/security/src/index.ts`
- `pnpm-lock.yaml`
- `apps/admin/__tests__/p10-keyring.test.ts`
- `apps/admin/__tests__/readiness.test.ts`
- `apps/admin/src/app/api/ready/route.ts`
- `apps/admin/src/lib/server/readiness.ts`
- `apps/bot/src/health.ts`
- `apps/bot/src/polling-runtime.test.ts`
- `apps/worker/src/deploy-runtime.test.ts`
- `apps/worker/src/health.ts`
- `apps/worker/src/observability.ts`
- `deploy/compose.keyring.yml`
- `packages/database/src/readiness.test.ts`
- `packages/database/src/readiness.ts`
- `packages/database/src/runtime-health.ts`
- `packages/security/src/fulfillment-keyring.test.ts`
- `packages/security/src/fulfillment-keyring.ts`
- `tests/deploy/compose-acceptance.mjs`
- `tests/deploy/fixtures.mjs`
- `tests/deploy/provider.mjs`
