# SumiStore Telegram Bot and payOS website

This workspace contains the P00 design, P01 foundation, P02 catalog backend, P03 Vietnamese customer bot and P04 TEST payment foundation for an independent VND payOS website plus a Telegram bot. The supplier runtime factory uses real GET requests after credentials and consent are configured, with no mock fallback. The bot reads the actual local PostgreSQL catalog. Live payOS, supplier purchase and delivery remain disabled; no live transaction has been made. Synthetic test data is isolated from runtime; the Gemini-owned Admin demo is separate.

Read [PRD](docs/PRD.md), [Architecture](docs/ARCHITECTURE.md), [API integration](docs/API_INTEGRATION.md), [API uncertainties](docs/API_UNCERTAINTIES.md), [Payment flow](docs/PAYMENT_FLOW.md), [P04 payment flow](docs/P04_PAYMENT_FLOW.md), [P04 handoff](docs/P04_HANDOFF.md), [Database](docs/DATABASE.md), [State machine](docs/ORDER_STATE_MACHINE.md), [Security](docs/SECURITY.md), [Plan](docs/PLAN.md), [Tasks](docs/TASKS.md), [Test plan](docs/TEST_PLAN.md) and [Risks](docs/RISKS.md).

The controlled server-side OWNER bootstrap is documented in [ADMIN_BOOTSTRAP_FROM_ENV](docs/ADMIN_BOOTSTRAP_FROM_ENV.md), with [QA](docs/ADMIN_BOOTSTRAP_QA_REPORT.md) and [security audit](docs/ADMIN_BOOTSTRAP_SECURITY_AUDIT.md). It is disabled by default and never runs from Admin requests, Bot, Worker, or catalog jobs.

The in-bot payOS QR for digital goods is `PLATFORM_COMPLIANCE_BLOCKED` under the Telegram Stars policy. The original independent VND website design remains historical; the separately requested P04 implements only a local TEST QR experience in Telegram. Sources were fetched over HTTPS on 2026-11-02. Supplier integration mode is `live`; details without evidence remain `UNVERIFIED`.

## P01 foundation

P01 adds the pnpm workspace, strict TypeScript packages, API/Bot/Worker boundaries, PostgreSQL migrations, AES-256-GCM utility, live read-only supplier diagnostic, health/readiness routes, and the shared admin contract. `apps/admin/**` is owned by Gemini and is not edited by Codex.

Keep these flags disabled in `.env`:

```env
PAYMENT_RUNTIME_MODE=disabled
PURCHASE_RUNTIME_MODE=disabled
BOT_POLLING_ENABLED=false
LIVE_READ_ONLY_CONSENT=false
```

On Windows PowerShell:

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
pnpm install
pnpm typecheck
pnpm lint
pnpm build
```

Start local PostgreSQL with Docker Desktop:

```powershell
docker compose up -d postgres
$env:DATABASE_URL='postgresql://sumistore:sumistore_dev_only@127.0.0.1:54329/sumistore'
pnpm db:migrate
pnpm db:seed
pnpm db:where
pnpm --filter @sumistore/database test:integration
pnpm test
```

The API runs at `http://127.0.0.1:3001/health` and `/ready`. It does not expose provider secrets or payment data. The bot remains disabled until `BOT_POLLING_ENABLED=true`; P01 never calls `setWebhook` and has no purchase or payment handler.

To run the real supplier read-only diagnostic after checking `.env` locally, set consent in the current PowerShell session:

```powershell
$env:LIVE_READ_ONLY_CONSENT='true'
pnpm live:read-only -- --live-read-only
```

It only calls documented GET endpoints and prints status, elapsed time, and shape counts. It fails closed without a key or consent and never creates a payment, purchases stock, cancels a link, refunds, or enables sales.

See [P01 handoff contract](docs/P01_HANDOFF_CONTRACT.md), [decisions](docs/P01_DECISIONS.md), and [QA report](docs/P01_QA_REPORT.md).

### Run the foundation processes

Start API, Admin, Bot, and Worker together from the repository root:

```powershell
pnpm dev
```

`pnpm dev` first removes every workspace's `dist` and TypeScript build cache plus the Admin build directory (`.next`, or `ADMIN_BUILD_DIR=.next-<name>` when set), then rebuilds the entire workspace. The four development processes start only after the build succeeds. Use `pnpm run rebuild` to run just the clean build.

Logs are prefixed with each app's name. Press `Ctrl+C` to stop all four processes.
API, Bot, Worker, and catalog runtime use `DATABASE_URL` from the local DB setup above.

To run an app individually, use its existing command:

```powershell
pnpm dev:api
pnpm dev:bot
pnpm dev:worker
# Gemini's dashboard uses synthetic data only.
pnpm dev:admin
```

`pnpm dev:bot` exits safely while polling is disabled. To test commands on a real development bot in P03, configure `BOT_TEST_MODE=true`, numeric `BOT_TEST_USER_IDS`, `BOT_CALLBACK_SECRET` (at least 32 random characters), the loopback database, and `BOT_POLLING_ENABLED=true`; keep the update mode `polling`. See the P03 handoff below. The bot checks `getWebhookInfo` and refuses to run if a remote webhook is active. It never registers or deletes a webhook.

Run the database setup **before** `pnpm test`: the DB suite intentionally fails if no loopback test database is configured. Existing `.env` values are never overwritten by these instructions. Runtime, migration and seed commands use the same validated local `DATABASE_URL`; an optional `TEST_DATABASE_URL` may be supplied only for an isolated integration database. `LOCAL_DATABASE_URL` is unsupported. No process runs migrations automatically.

The live diagnostic requires both the CLI flag and consent. Clear the session consent when finished:

```powershell
$env:LIVE_READ_ONLY_CONSENT='true'
pnpm live:read-only -- --live-read-only
Remove-Item Env:LIVE_READ_ONLY_CONSENT
```

For Ubuntu, use the same pnpm/Docker commands and set `export DATABASE_URL='postgresql://sumistore:sumistore_dev_only@127.0.0.1:54329/sumistore'`. No application script contains a drive-specific path. Node is pinned in `.nvmrc`; activate it before installing.

`pnpm test:smoke` checks real local HTTP health/readiness plus unauthenticated admin denial after the backend build. `pnpm format:check` and the root ESLint command exclude the Admin source tree. Use `pnpm -r --filter '!@sumistore/admin' build` for a Codex-only build during parallel UI work.

## P02 catalog and admin data

P02 adds validated real Partner v1 GET products/detail/categories/balance, transactional local catalog sync, source/shop separation, wallet snapshots, versioned admin edits and authenticated catalog APIs. Runtime never falls back to mocks. Shop prices/publish/content survive repeated source syncs; new products remain unpublished.

Follow [P02 setup/handoff](docs/P02_HANDOFF.md) for migration and opt-in `pnpm catalog:sync:local -- --live-read-only`, wallet sync and live smoke commands. API methods, nullable fields, authentication and Gemini UI mapping are in [P02 data contract](docs/P02_DATA_CONTRACT.md). See [schema audit](docs/P02_API_SCHEMA_AUDIT.md), [sync design](docs/P02_SYNC_DESIGN.md) and [QA report](docs/P02_QA_REPORT.md).

Catalog writes executed here target only local PostgreSQL. Admin endpoints require a verified Supabase access token and active OWNER/ADMIN membership in the backend DB. No login/session UI or auto-enrollment is provided. Periodic sync is opt-in (default disabled). Payment, supplier purchase and in-bot payOS digital-goods checkout remain disabled.

## P03 customer bot

Commands: `/start`, `/products`, `/orders`, `/help`, `/support`, `/terms`, `/paysupport`. The bot supports category/product pagination, approved shop text, integer VND prices, private order lookup and a quantity-1 preview. Preview creates no order or payment. New, unapproved, stale or unsafe products cannot preview; source cost/balance/IDs are never returned to customers.

Configure placeholders from [.env.example](.env.example) locally, then follow [P03 handoff](docs/P03_HANDOFF.md). Runtime uses the real P02 local catalog and has no fixture fallback. `pnpm test:p03:local` checks the persistent local read model without writes or upstream calls; tests also exercise real PostgreSQL constraints with isolated deterministic records and intercepted Telegram transport. Real Telegram manual sends remain NOT RUN.

See [bot flow](docs/P03_BOT_FLOW.md), [customer contract](docs/P03_CUSTOMER_DATA_CONTRACT.md) and [QA report](docs/P03_QA_REPORT.md).

## P04 payment foundation

P04 adds a local TEST-only payOS QR foundation: immutable VND snapshots, signed SDK fixture verification, durable webhook inbox and deduplicated payment transitions. The bot can render a distinct TEST QR PNG only for an allowlisted private Telegram user when the explicit test flags and loopback database are enabled. It never creates a live payment, calls a supplier, or fulfills an order. The Telegram digital-goods QR channel remains `PLATFORM_COMPLIANCE_BLOCKED` under the Stars policy; see the [QR specification](docs/P04_PAYOS_QR_TELEGRAM_SPEC.md), [state machine](docs/P04_STATE_MACHINE.md), [security/compliance notes](docs/P04_SECURITY_AND_COMPLIANCE.md) and [QA report](docs/P04_QA_REPORT.md).
