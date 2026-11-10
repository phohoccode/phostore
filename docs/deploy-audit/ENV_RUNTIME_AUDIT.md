# Production environment mapping audit — 2026-11-10

Audited `compose.production.yml` against the API, Bot, Worker and Next server entrypoints, their shared runtime packages and `packages/config/src/index.ts`. Compose reads the host `.env` for interpolation; it only injects variables explicitly listed under each service's `environment`. These services set `ENV_FILE=/dev/null`, so a host-only setting is otherwise replaced by a runtime default.

## Mappings added

| Service     | Variables                                                      | Effect                                                                                                                                                   |
| ----------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API         | `INTEGRATION_MODE`, `CATALOG_SYNC_INTERVAL_SECONDS`            | Preserve configured Admin settings display/fallback values.                                                                                              |
| API         | `BOT_TEST_MODE`, `BOT_TEST_USER_IDS`                           | Pass the configured payment factory test/allowlist settings.                                                                                             |
| API and Bot | `STORE_DISPLAY_NAME`, `STORE_SUPPORT_TEXT`, `STORE_TERMS_TEXT` | Use the same content defaults for DB-backed Bot content and Telegram. Existing DB overrides still take precedence.                                       |
| API and Bot | `PAYMENT_LINK_TTL_SECONDS`                                     | Use the configured payment expiry instead of silently reverting to 900 seconds.                                                                          |
| Bot         | `PAYOS_REQUEST_TIMEOUT_MS`, `PAYOS_MAX_RETRIES`                | Match the configured payOS transport policy used by API.                                                                                                 |
| Bot         | `BOT_RATE_LIMIT_PER_MINUTE`, `TELEGRAM_WEBHOOK_URL`            | Honor configured interaction limits and detect polling/webhook configuration conflicts.                                                                  |
| Admin       | `STORE_SUPPORT_TEXT`, `SUPABASE_SECRET_KEY`                    | Honor customer order support text and the existing server-side Supabase key preference. `SUPABASE_SERVICE_ROLE_KEY` remains required by Admin readiness. |

The earlier QR fix also added the Bot's six supplier settings: `LIVE_READ_ONLY_CONSENT`, `SUMISTORE_BASE_URL`, `SUMISTORE_PARTNER_API_KEY`, `SUMISTORE_REQUEST_TIMEOUT_MS`, `SUMISTORE_MAX_RETRIES`, and `SUMISTORE_MIN_INTERVAL_MS`.

The production template `.env.production.example` now documents these knobs and the existing catalog/policy settings. Existing production values and safe enablement defaults are preserved; the real `.env` was not changed.

## Deliberate exclusions

- Production Worker scheduling reads `settings.catalog_sync_interval_seconds` in PostgreSQL. The ENV variable is the API's display fallback and the optional local scheduler's input; passing it to Worker would not change its actual schedule. Configure the production schedule in Admin.
- `LOG_LEVEL` and `CUSTOMER_LINK_TTL_SECONDS` are declared in the shared schema but currently have no runtime consumer. Adding them to Compose would not make those settings functional.
- `NEXT_PUBLIC_SUPABASE_*` and `SUPABASE_ANON_KEY` are optional login fallbacks. Production already supplies server-side `SUPABASE_URL` and the required service role key; no public auth variables are required for this server-mediated flow.
- `TEST_DATABASE_URL` and `LOCAL_DATABASE_ALLOW_NONLOOPBACK` belong to local test helpers. Production keeps a single `DATABASE_URL` and verified TLS.
- The API fulfillment read repository only reads safe database projections; it does not load decryption keys. The optional Admin session key comparison in the shared keyring helper runs in Admin, where both keys are available. No Admin session secret was copied to Worker.
- Internal API origins/ports, `NODE_ENV=production` and secure Admin cookies remain explicitly set in Compose.

## Verification performed locally

- Traced environment reads through runtime imports: API, Worker, Bot and Next server files; manually reviewed optional/shared-helper references.
- Rendered Compose with an isolated fixture environment, without loading the real `.env`; checked both defaults and non-default values for the new mappings.
- Parsed rendered API/Worker/Bot environments with the real `parseEnv()` schema.
- Confirmed supplier settings and sellability thresholds match across API/Worker/Bot.
- Confirmed polling plus a configured webhook is rejected by the Bot's real config validator.
- Validated the combined production Compose + `deploy/compose.supabase-ca.yml`; all four services retain their read-only CA mounts and production safety defaults.
- No container started, no provider contacted, no database written. The VPS's private `compose.shared-proxy.yml` is absent locally, so validate that complete merge on VPS.

## Apply on VPS

After updating the Compose file, retain the existing reviewed image release, environment file, Supabase CA override and any additional keyring override already used by the deployment:

```bash
docker compose -f compose.production.yml -f compose.shared-proxy.yml -f deploy/compose.supabase-ca.yml --profile bot config --quiet

docker compose -f compose.production.yml -f compose.shared-proxy.yml -f deploy/compose.supabase-ca.yml --profile bot up -d --no-deps --no-build api admin bot

docker compose -f compose.production.yml -f compose.shared-proxy.yml -f deploy/compose.supabase-ca.yml --profile bot ps

docker compose -f compose.production.yml -f compose.shared-proxy.yml -f deploy/compose.supabase-ca.yml --profile bot logs --since=5m api admin bot
```

The environment-only mapping changes do not require an image rebuild. `restart` alone does not inject the new variables; use `up` to recreate the affected containers. Do not restart the Docker daemon or shared proxy. This audit has not deployed or tested live payment creation on VPS.
