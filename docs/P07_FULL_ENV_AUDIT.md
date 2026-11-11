# P07 full environment audit

Only variable names and redacted targets are recorded here. Secret values, passwords, tokens and raw credential URLs are never included. Source of truth is the workspace-root `.env` for local processes and Compose `environment` entries for containers. `.env.example` and the newly synchronized `.env.production.example` are checked-in templates only.

## Runtime contract

| Variable | Scope | Required | Consumer / rule |
|---|---|---:|---|
| `APP_ENV`, `NODE_ENV` | all | yes | config and DB host guard; production rejects local DB |
| `DATABASE_URL` | API/admin/bot/worker | yes | the only runtime DB URL; local loopback/Docker in development, managed TLS Postgres in production |
| `TEST_DATABASE_URL` | integration tests only | no | optional isolated test target; never a runtime fallback |
| `LOCAL_DATABASE_ALLOW_NONLOOPBACK` | migrations/tests | no | permits named Compose DB hosts only |
| `API_HOST`, `API_PORT`, `READY_TIMEOUT_MS` | API | no | bind and readiness timeout |
| `ADMIN_API_ORIGIN`, `INTERNAL_API_BASE_URL` | Admin server | yes in deployment | server-side BFF origin; HTTPS outside local development |
| `ADMIN_ALLOWED_ORIGINS` | Admin/BFF | yes for mutations | exact Origin allowlist |
| `ADMIN_SESSION_ENCRYPTION_KEY_BASE64`, `ADMIN_SESSION_TTL_SECONDS`, `ADMIN_SESSION_COOKIE_NAME`, `ADMIN_SESSION_SECURE_COOKIE` | Admin session | key required in production | encrypted HttpOnly session, TTL, cookie policy |

## Auth, provider and feature gates

| Variables | Scope | Rule |
|---|---|---|
| `SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL` | Auth/Admin | Auth project URL only; never a Postgres URL |
| `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | server only | one valid server key is required for bootstrap/Auth admin; never sent to browser |
| `ADMIN_AUTH_SUBJECT_ALLOWLIST` | API bootstrap | optional subject restriction |
| `ADMIN_BOOTSTRAP_ENABLED`, `ADMIN_BOOTSTRAP_EMAIL`, `ADMIN_BOOTSTRAP_PASSWORD`, `ADMIN_BOOTSTRAP_INSTANCE_ID`, `ADMIN_BOOTSTRAP_TIMEOUT_MS` | API startup | one-time guarded OWNER bootstrap; disabled after success |
| `SUMISTORE_BASE_URL`, `SUMISTORE_PARTNER_API_KEY` | catalog/provider | key must be real; origin is fixed to the partner API |
| `LIVE_READ_ONLY_CONSENT` | catalog/provider | only explicit `true` enables supplier GET/sync; false blocks with `SUPPLIER_CONFIG_OR_CONSENT_MISSING` |
| `SUMISTORE_REQUEST_TIMEOUT_MS`, `SUMISTORE_MAX_RETRIES`, `SUMISTORE_MIN_INTERVAL_MS` | provider | bounded timeout/retry/rate interval |
| `CATALOG_SYNC_INTERVAL_SECONDS`, `CATALOG_SYNC_BATCH_SIZE`, `CATALOG_SYNC_MAX_PAGES`, `CATALOG_SYNC_TIMEOUT_MS`, `CATALOG_MAX_MISSING_BPS` | catalog | Worker sync default is 900 seconds; ENV reconciles deployment-managed DB settings, while owner overrides remain authoritative |
| `SUPPLIER_DATA_MAX_AGE_SECONDS`, `SUPPLIER_LOW_BALANCE_THRESHOLD_VND`, `MIN_GROSS_MARGIN_BPS`, `COST_INCREASE_HALT_BPS` | catalog/bot | freshness, wallet warning and sellability policy |
| `PAYMENT_RUNTIME_MODE`, `PURCHASE_RUNTIME_MODE` | payment/fulfillment | `disabled`, `test`, or `live`; Telegram QR cannot use payment `live` |
| `PAYOS_BASE_URL`, `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY`, `PAYOS_WEBHOOK_URL`, `PAYOS_REQUEST_TIMEOUT_MS`, `PAYOS_MAX_RETRIES` | payment adapter | validated credentials and bounded transport settings for website LIVE checkout |

## Bot, worker and content

`TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `TELEGRAM_UPDATE_MODE`, `TELEGRAM_WEBHOOK_URL` configure transport. `BOT_POLLING_ENABLED` additionally requires `BOT_TEST_MODE`, `BOT_TEST_USER_IDS` and a 32-character `BOT_CALLBACK_SECRET`; this prevents accidental broadcast. `BOT_RATE_LIMIT_PER_MINUTE`, `BOT_CATALOG_PAGE_SIZE`, `BOT_LOW_STOCK_THRESHOLD`, `STORE_DISPLAY_NAME`, `STORE_SUPPORT_TEXT`, `STORE_TERMS_TEXT` are bot presentation/policy values. `PAYMENT_RUNTIME_MODE`, `PAYMENT_LINK_TTL_SECONDS`, `FULFILLMENT_ENCRYPTION_KEY_BASE64`, `FULFILLMENT_ENCRYPTION_KEY_VERSION`, `WORKER_LEASE_SECONDS`, `WORKER_HEARTBEAT_SECONDS`, and `CUSTOMER_LINK_TTL_SECONDS` are server-side worker/payment settings.

## Findings and synchronization

- Runtime, migration and seed code read `DATABASE_URL`; `TEST_DATABASE_URL` is an optional isolated integration-test override. `LOCAL_DATABASE_URL` is unsupported and is not part of the synchronized environment contract.
- `.env.example` contains the same names as the schema, including disabled payment settings. Values are placeholders and must not be copied as credentials.
- `packages/config` validates names and dangerous combinations at startup. `scripts/config-check.ts` reports `CONFIGURED`, `MISSING`, `INVALID`, or `BLOCKED` without printing secret values and performs no connection, migration, sync or write.
- Current local evidence from `pnpm config:check`: local Docker DB target is configured, Supabase server key and supplier key are present, live sales/payOS gates are false, and supplier read-only status follows the explicit consent flag. A separate explicitly requested read-only diagnostic completed without printing provider payloads or credentials.
