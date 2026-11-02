# P03 handoff

Changed Codex-owned areas: `apps/bot/src/{bot,index,presenters,reliability,polling-lock,p03.test}.ts`, `packages/customer`, `packages/contracts/src/customer.ts`, config and `.env.example`, plus `tests/p03-local.mjs`. `apps/admin/**` remains untouched.

PowerShell local run:

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
docker compose up -d postgres
$env:LOCAL_DATABASE_URL='postgresql://sumistore:sumistore_dev_only@127.0.0.1:54329/sumistore'
pnpm db:migrate
pnpm --filter @sumistore/bot dev
```

To use a real bot token, add values locally to `.env`: `TELEGRAM_BOT_TOKEN`, `BOT_CALLBACK_SECRET` (at least 32 random characters), `BOT_TEST_MODE=true`, `BOT_TEST_USER_IDS=<your Telegram numeric ID>`, `BOT_POLLING_ENABLED=true`, and a valid local DB URL. Polling will refuse to start without the allowlist, repository and PostgreSQL advisory lock. Do not paste credentials into chat or commands.

P03 uses the real P02 local catalog read model. P02 synchronization remains the sanctioned way to refresh supplier data; the bot does not perform supplier GETs from button clicks. New products remain unpublished until admin approval.

## Config and real data setup

`.env.example` includes these P03 additions; it contains placeholders only:

| Variable                    | Default / rule                                   |
| --------------------------- | ------------------------------------------------ |
| `BOT_POLLING_ENABLED`       | false; explicit operator opt-in                  |
| `BOT_TEST_MODE`             | false; must be true for P03 polling              |
| `BOT_TEST_USER_IDS`         | comma-separated numeric IDs, without spaces      |
| `BOT_CALLBACK_SECRET`       | blank; operator generates >=32 random characters |
| `BOT_RATE_LIMIT_PER_MINUTE` | 12; accepted 1..60                               |
| `BOT_CATALOG_PAGE_SIZE`     | 6; accepted 1..20                                |
| `BOT_LOW_STOCK_THRESHOLD`   | 5; accepted 0..10000                             |
| `STORE_DISPLAY_NAME`        | Cửa hàng                                         |
| `STORE_SUPPORT_TEXT`        | configurable support contact/message             |
| `STORE_TERMS_TEXT`          | blank uses the content module default            |

The entrypoint intentionally uses `LOCAL_DATABASE_URL`/`TEST_DATABASE_URL`, with the existing loopback guard, instead of writing remote `DATABASE_URL` in P03. No new migration is needed: customers and update hashes use existing P01 tables; catalog data uses existing P02 tables. Use a session connection for the advisory lock. It prevents another consumer using the same token/database; Telegram conflict detection also refuses an active webhook or a competing poller. It is not a global distributed lock across unrelated databases.

To refresh real supplier data after configuring the Partner key locally:

```powershell
$env:LIVE_READ_ONLY_CONSENT='true'
pnpm catalog:sync:local -- --live-read-only
Remove-Item Env:LIVE_READ_ONLY_CONSENT
```

Do not run a synthetic seed for the customer bot. Approval is an authenticated P02 PATCH with current version, explicit shop `title`, approved `description` (or null), sale price and `isPublished=true`. The existing P02 update audit records text approval. A price/publish-only edit cannot approve a source-derived name. No product was automatically published by P03. A source description without explicit description approval is replaced with a neutral message. Keep sync cadence and `SUPPLIER_DATA_MAX_AGE_SECONDS` aligned; the default 60-second freshness intentionally makes old data unavailable. A scheduler with a 300-second cadence needs an operator-selected matching freshness policy.

## Validation commands

```powershell
pnpm install --frozen-lockfile
pnpm -r --filter '!@sumistore/admin' typecheck
pnpm -r --filter '!@sumistore/admin' build
pnpm lint
pnpm format:check
pnpm -r --filter '!@sumistore/admin' test
pnpm test:smoke
pnpm test:p03:local
git diff --check
```

The existing `.env` was preserved. The automated tests run actual SQL/migrations/constraints in isolated local schemas and intercept Telegram transport to avoid real sends. Runtime has no in-memory catalog, fixture provider, or fallback. The real local smoke reads the persistent P02 dataset without any mutations.

## Operational limits

- P03 allows manual test polling only. API `/webhooks/telegram` still checks its secret and refuses processing with 503; no webhook was registered and no updates are falsely acknowledged by that route.
- `botHealth` stays `UNKNOWN` because no live bot heartbeat has been verified. P03 does not advertise ONLINE.
- A poll waits at most the Telegram client timeout (35 seconds) to stop; cancellation is checked between polls. Fatal auth/consumer conflicts stop; other polling failures retry at most three times before stopping.
- Dedupe is claimed before read-only rendering. A crash after claim can lose that response; users can issue a new command. This is not a durable exactly-once message outbox or payment inbox.
- Orders show the latest 10 genuine owned records; no order-detail route or user-supplied ownership ID exists. Payment-expired state is explicit, mismatch/reconciliation is shown as support needed. Amounts outside safe integer range fail closed.
- Product/category scans fail closed above 10,000 candidates. Pagination is stable by sort order/ID for an unchanged catalog; concurrent merchant changes can change pages.
- One-time web account linking, public website checkout, payment, purchase, delivery and remote rollout remain separate work; P03 contains no external payment URL.

P04 dependencies: decide Telegram Stars for in-bot digital goods or a separate web storefront with payOS; add payment state/idempotency and revalidation only after that compliance decision. Supplier `partner_ref` idempotency and reconciliation remain unresolved P05 gates.
