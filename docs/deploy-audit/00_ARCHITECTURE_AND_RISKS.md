# Architecture and risks — 2026-11-08

Baseline `main` at `ff620db1acb7ab22e657f96c453596bbb33fa44e`. Initial status and plan were recorded before deployment edits in [baseline.json](evidence/baseline.json). No repository AGENTS.md was found. This mission changes packaging, proxy, operator tools and validation; business state machines and Admin appearance are unchanged.

## Verified runtime map

```mermaid
flowchart LR
  Browser -->|HTTPS| Host[Host Nginx + Certbot]
  Host -->|127.0.0.1:8080| Ingress[Compose nginx]
  Ingress -->|Admin / BFF / P10| Admin[Next standalone :3000]
  Ingress -->|payOS webhook / payment redirects| API[Fastify :3001]
  Admin -->|private HTTP + Bearer session| API
  Admin --> DB[(External managed PostgreSQL TLS)]
  API --> DB
  Bot[Bot polling, one consumer] --> DB
  Worker[Worker, one instance] --> DB
  Admin --> Auth[Supabase Auth HTTPS]
  API --> Auth
  Bot --> Telegram[Telegram HTTPS]
  Worker --> Telegram
  Worker --> Supplier[SumiStore HTTPS]
  API --> PayOS[payOS HTTPS]
```

Bot also constructs the Telegram payment runtime when enabled; catalog reads can originate in API/Worker after consent. Provider arrows describe capabilities, not authorization to enable them. Production Compose has **no database container** and no local fallback. Its bridge is named `internal` but permits outbound traffic; the acceptance override sets `internal: true` and routes provider names to internal TLS adapters.

| Boundary | Actual source / behavior |
|---|---|
| Configuration | `packages/config/src/index.ts`: `loadEnvFile`, `parseEnv`; containers set `ENV_FILE=/dev/null` and inject runtime variables |
| DB | `packages/database/src/pool.ts`: one DATABASE_URL, production rejects known local targets, TLS peer verification; Auth URL does not choose DB |
| Browser → BFF | `apps/admin/src/app/api/admin/[...path]/route.ts`: server session, Origin/CSRF, redacted error envelopes |
| BFF → API | `apps/admin/src/lib/server/client.ts` → `packages/admin-server/src/index.ts`; server-only `http://api:3001`, Bearer token, 5s client timeout |
| API | `apps/api/src/index.ts` → `server.ts`: listen on 0.0.0.0:3001, durable repositories, authenticated routes and request IDs; no startup migrations |
| Customer P10 | Next customer routes → customer repository/PostgreSQL; entitlement keys stay server-side; link token is a fragment, not a server query parameter |
| Polling | `apps/bot/src/index.ts`, Bot lifecycle/polling lock: one active consumer/token; disabled exits0; registered webhook conflict rejected, never deleted automatically |
| Worker | `apps/worker/src/index.ts`: queue runner, DB-backed catalog scheduler, fulfillment/recovery handlers; disabled mode has no purchase/delivery handlers |
| Shutdown | API SIGTERM closes Fastify/pool; Bot stops polling/releases its lock; Worker stops scheduler/runner and closes observability/pool. Compose init forwards signals and allows60s |
| Readiness | API `/health` liveness vs `/ready` DB/schema/rights; Admin `/api/ready` DB/upstream/session/key configuration; Bot/Worker `dist/health.js` checks runtime heartbeat/capabilities |

`package.json` requires Node >=22.13.1 <23 and pnpm10.34.5. The Linux image pins Node22.23.4 Alpine and pnpm10.34.5. Native Next SWC resolves for amd64 in the actual Linux build. Multiarch base manifests exist; arm64 compilation/runtime remains NOT_RUN.

## Audit findings addressed

The initial Dockerfile copied development dependencies/source into all runtimes and used mutable bases. Next standalone and monorepo tracing were absent. The local migration command deliberately rejects remote databases; there was no safe managed-production command. Release tags, resource/log bounds, proxy update DNS, preflight and TLS/rollback handoff needed completion.

Implementation retains the existing Dockerfile/Compose filenames, adds pinned targets with production dependencies, Next14-compatible tracing, a runtime-version lock gate, read-only operational defaults and an explicit migration CLI. Startup never migrates or seeds. Actual migrations are `0001_foundation.sql` through `0027_p17_refund_guards.sql`; none was rewritten.

## Remaining release risks

| Gate | Current disposition |
|---|---|
| F08 dependency advisories | **BLOCKED public deployment**. Fresh `pnpm audit --prod --json` exit1: 3critical/12high/13moderate/2low. No claim of exploitability or remediation from image slimming |
| Target VPS/TLS/managed DB/backup/permissions/session pooler | **NOT_RUN / ACCESS_REQUIRED**. Local isolated PostgreSQL is not Supabase acceptance |
| F01 Telegram digital-goods channel / F02 WEBSITE owner contract | Existing LIVE blockers remain; proxy blocks direct public checkout but is not a business-contract fix |
| F06 trusted refund verifier | Missing in default LIVE runtime; `REFUND_NOT_VERIFIED` stays fail-closed; never infer REFUNDED |
| F07 supplier lookup/idempotency/no-debit | **UNVERIFIED**; ambiguous purchase stays RECONCILING/SUPPLIER_LOOKUP_UNSUPPORTED, no blind POST retry |
| A02 real payment → supplier → private Telegram/ZIP | **NOT_RUN**, requires separate authorization and independent provider evidence |
| Scaling/capacity/24h soak | **NOT_RUN**. One Bot and one Worker recommended; no zero-downtime or load acceptance claim |
| Concurrent UI | Baseline login page changes, new LoginForm/test and old audit reports remain outside this deployment commit. Release validation must use a clean staged snapshot, not absorb these edits |

P09 fencing, dispatch-before-I/O, unknown-send handling, payment signature and P17 refund guards were not modified. Regression evidence and limits are in [02](02_TEST_EVIDENCE.md); independent decisions are in [04](04_GO_NO_GO.md).
