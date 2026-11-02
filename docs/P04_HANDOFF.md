# P04 handoff

P04 is complete as a local TEST-only payment foundation. Codex-owned implementation is in `packages/payments`, `packages/payos`, `packages/contracts`, `packages/customer`, `apps/api`, `apps/bot`, `supabase/migrations/0006_payment_foundation.sql`, config and the P04 documents. `apps/admin/**` remains Gemini-owned.

## Verified API and schema

The five authenticated GET routes are `/admin/payments`, `/admin/payments/:id`, `/admin/payments/summary`, `/admin/payments/health` and `/admin/payments/reconciliation`. The exact envelopes, DTO fields, enums, nullable values and UI limitations are in [the Gemini contract](P04_PAYMENT_UI_CONTRACT.md). `POST /webhooks/payos` verifies signed TEST data, stores the inbox projection and returns 200 only after processing commit; malformed signatures return 400, oversized input 413, rate-limited input 429 and storage/processing failure 503. No public checkout or admin mutation route is enabled.

Migration 0006 retains legacy nullable snapshot compatibility. P04 order rows require approved title/version, effective-sellable flag, Telegram owner, total integer VND, expiry and TEST channel/provider/currency snapshots. Existing P01 price/quantity guards and P02/P03 approval rules remain. New tables are `payment_intents` (unique order/payment/idempotency/callback/order code), `payment_event_inbox` (unique event key, mutable processing metadata), `payment_events` (append-only audit) and `payment_notifications` (unique intent/status outbox). All four have RLS enabled and no public/anon/authenticated access policy. Existing unique payOS code/link/transaction indexes on `payments` and existing durable `worker_jobs` are reused. The payOS sequence is bounded to JavaScript safe integers.

## Local verification

```powershell
$env:LOCAL_DATABASE_URL='postgresql://sumistore:sumistore_dev_only@127.0.0.1:54329/sumistore'
pnpm db:migrate
pnpm -r --filter '!@sumistore/admin' typecheck
pnpm -r --filter '!@sumistore/admin' build
pnpm lint
pnpm format:check
pnpm -r --filter '!@sumistore/admin' test
pnpm test:smoke
pnpm test:p03:local
```

To exercise the bot with a real development bot, add local-only values to `.env`: `TELEGRAM_BOT_TOKEN`, `BOT_CALLBACK_SECRET` (at least 32 characters), `BOT_TEST_MODE=true`, `BOT_TEST_USER_IDS=<numeric Telegram ID>`, `PAYMENT_TEST_MODE=true`, `BOT_QR_CHECKOUT_ENABLED=true`, `BOT_POLLING_ENABLED=true`, and the loopback `LOCAL_DATABASE_URL`. The bot remains TEST-only and must be used in a private chat. A Telegram user ID is the numeric `id` returned by Telegram's `getUpdates` or an identity helper such as `@userinfobot`; never use the bot token as the user ID.

Run `pnpm dev:bot` only when you intend to send messages to that development bot. This handoff did not start polling. The catalog must already have a fresh, approved and published P02 product; there is no seed/fake catalog fallback and P04 publishes no products. At verification, all 505 persistent catalog rows remained unpublished.

| Variable | Default / requirement |
|---|---|
| `PAYOS_LIVE_ENABLED` | false; true is always rejected with the compliance block |
| `BOT_QR_CHECKOUT_ENABLED` | false; explicit opt-in, rejected under NODE_ENV=production |
| `PAYMENT_TEST_MODE` | false; must be true for QR |
| `BOT_TEST_MODE`, `BOT_TEST_USER_IDS` | private allowlist required for QR/polling |
| `PAYMENT_LINK_TTL_SECONDS` | 900; engine accepts 60–3600 |
| `SALES_ENABLED`, `LIVE_PURCHASE_ENABLED` | false; true rejected |
| `API_HOST` | 127.0.0.1 required when QR processing is enabled |
| `PAYOS_*` credentials/URL | placeholders for later work; unused by the explicit P04 TEST adapters |

The API test webhook and bot share local database records but use distinct adapters: API uses the SDK verifier with the public dummy checksum `p04-test-checksum-not-a-secret` and a network-rejecting transport; bot uses a synthetic in-memory provider for QR/pending/cancel UX. This is not an end-to-end payOS sandbox. The synthetic provider's remote map is intentionally not durable: after restart a prior link GET produces review and is never recreated. Manual provider-settlement simulation belongs in the automated signed-fixture suite, not a public manual-paid endpoint.

Expiry/inbox replay/notifications run at each bot polling iteration (at most 100 expiries and 100 inbox events by default). Without a running bot loop they require an explicit engine invocation; API health reads do not run a background scheduler. Notification delivery is at least once: a crash after Telegram accepted a send but before `sent_at` commits can repeat an informational message. Payment/job dedupe remains transactional and unaffected. Refunds and manual review resolution are intentionally outside P04.

## Migration backup and rollback

Before applying migration 0006 in a non-disposable environment, take a PostgreSQL backup and record the migration checksum. P04 migration is additive: it adds nullable order snapshot columns, payment tables, triggers, indexes and a bounded order-code sequence. Do not edit an applied migration. Rollback is an operator-reviewed restore of the backup or a separately reviewed reverse migration; do not drop payment tables while application processes are running. For local disposable tests, stop processes, drop/recreate the loopback database, then run `pnpm db:migrate` again. No remote migration or rollback was performed for this handoff.

For a local backup with PostgreSQL client tools installed (keep it outside version control):

```powershell
New-Item -ItemType Directory -Force secrets/backups | Out-Null
pg_dump --format=custom --file=secrets/backups/before-p04.dump $env:LOCAL_DATABASE_URL
Get-FileHash supabase/migrations/0006_payment_foundation.sql -Algorithm SHA256
```

Do not pipe a binary custom dump through PowerShell text redirection. Restore into a separate empty local database with `pg_restore --dbname=<reviewed-local-target> secrets/backups/before-p04.dump`, then verify schema, counts and application reads before switching. This is a runbook, not a claim that a backup/restore drill or remote operation was executed here.

## Gates for a later phase

Resolve the Telegram Stars/commercial policy decision, perform an independent security/ops review, define a real payOS merchant and webhook deployment plan, and scope P05 purchase/delivery separately. Do not enable `PAYOS_LIVE_ENABLED`, sales, live purchase or production synthetic QR as a shortcut. P04 has no refund endpoint and no manual admin payment mutation.
