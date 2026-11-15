# Files, production artifacts and configuration

## Changed scope

| File | Purpose |
|---|---|
| `Dockerfile`, `.dockerignore` | Multi-stage Linux targets, frozen install, production dependencies, no env/secrets/reports/caches in context |
| `apps/admin/next.config.mjs` | Next standalone + experimental tracing root for installed Next14; no visual changes |
| `compose.production.yml` | Canonical five-service stack, immutable release names, safe defaults, bounds and loopback ingress |
| `.env.production.example` | Placeholder-only runtime template; internal server API origin |
| `deploy/nginx.production.conf` | Ingress routing/headers/body/timeouts, Docker DNS re-resolution, privacy-conscious logging |
| `deploy/nginx.host.conf.example` | Configurable host TLS/ACME vhost, no assumed domain |
| `deploy/{runtime,preflight,smoke,inspect-images}.mjs` | Runtime package resolution, config/read-only probes and image checks |
| `deploy/{migrate,migrations}.mjs` | Explicit managed DB plan/apply; no reset/seed/checksum updates |
| `deploy/{prepare-runtime,check-runtime-lock}.mjs` | Build-only workspace source pruning and frozen external-version validation |
| `deploy/README_VPS.md` | Canonical executable operator runbook |
| `tests/deploy/{compose-acceptance,operator.test,run-validation,build-staged,image-security}.mjs`, `scan-image-layers.py` | Isolated browser/lifecycle/migration/build/security evidence |
| `docs/deploy-audit/` | Reports and redacted actual results; earlier failed attempts retained |

Existing `deploy/compose.keyring.yml` remains the optional file-secret override; no duplicate production Compose, DB migration or financial endpoint was added. Final staged diff is captured in `evidence/git-diff-stat.txt`. Pre-existing login UI and `reports/DEPLOY_READINESS_AUDIT_2026-11-08/` are excluded.

## Images and startup

| Target/service | Release image | CMD / port | Health | Memory / CPU |
|---|---|---|---|---|
| api | `${PREFIX}-api:${RELEASE}` | `node dist/index.js`; private3001 | `/ready` |384MiB /0.75|
| admin | `${PREFIX}-admin:${RELEASE}` | `node apps/admin/server.js`; private3000 | `/api/ready` |768MiB /1|
| bot | `${PREFIX}-bot:${RELEASE}` | `node dist/index.js`; no port | `node dist/health.js` when running |384MiB /0.75|
| worker | `${PREFIX}-worker:${RELEASE}` | `node dist/index.js`; no port | `node dist/health.js` |384MiB /0.75|
| nginx | nginx1.28.3 Alpine digest | image entrypoint; host127.0.0.1:8080→80 | smoke checks actual upstreams |64MiB /0.25|

`PREFIX` means SUMISTORE_IMAGE_PREFIX (default sumistore), `RELEASE` means required SUMISTORE_RELEASE. All four application targets run as app UID100. No runtime pnpm/tsx/watch. Base Node22.23.4 and nginx image index digests are committed in source. QA is a separate full-workspace test target and is never a production service/release.

Install uses `pnpm install --frozen-lockfile`. `pnpm deploy --legacy --prod` materializes workspace runtime dependencies without changing injection settings; because legacy deployment computes a deployment lock, a second build gate checks all installed external versions against the committed lockfile (139 package roots in the validated build). Own source/tests/types are pruned; vendor src-based runtime files remain. Next standalone includes static/public assets. The workspace marker and migration manifest are required by readiness and explicitly copied.

Compose uses init, 60s drain, 128 application PIDs/64nginx and json-file10m×3. Bot is opt-in profile `bot` with bounded on-failure:5 to avoid disabled exit loops; other services use unless-stopped. Health failure alone does not restart Docker. Only ingress publishes a port; API/Admin `expose` is private metadata. Production has a bridge with outbound connectivity, no PostgreSQL service.

## Runtime ENV matrix

Most variables below are server/runtime configuration. The explicitly listed
`NEXT_PUBLIC_*` Website fields are public build arguments as well as runtime
values; no provider/session/key secret is injected at build time. Client
requests stay same-origin.

| Variables | Consumers | Requirement / safe initial value |
|---|---|---|
| SUMISTORE_RELEASE, SUMISTORE_IMAGE_PREFIX | Compose/operator | Unique reviewed release required; prefix defaults sumistore |
| NODE_ENV, APP_ENV, ENV_FILE | all | production/production; Compose forces ENV_FILE=/dev/null |
| DATABASE_URL | all | One intended external PostgreSQL URL with TLS; never local or transaction-pooler6543 |
| SUPABASE_URL, SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY | API/Admin | Required Auth HTTPS project + one server-only key; separate from DB |
| NEXT_PUBLIC_SITE_OWNER_NAME, NEXT_PUBLIC_SITE_TAX_ID, NEXT_PUBLIC_SITE_CONTACT_ADDRESS, NEXT_PUBLIC_SITE_CONTACT_EMAIL, NEXT_PUBLIC_SITE_CONTACT_PHONE, NEXT_PUBLIC_BCT_VERIFIED, NEXT_PUBLIC_BCT_URL | Admin build/runtime | Public Website legal/contact values; passed as Next build args and runtime values; unknown values remain empty and BCT false |
| ADMIN_API_ORIGIN, INTERNAL_API_BASE_URL | Admin server | Compose fixes both to http://api:3001; browser never calls this origin |
| ADMIN_ALLOWED_ORIGINS | API/Admin | Exact approved HTTPS origins, comma-separated; no wildcard |
| ADMIN_SESSION_ENCRYPTION_KEY_BASE64 | Admin only | Required32-byte key (supported hex alternative); not supplied to normal API |
| ADMIN_SESSION_TTL_SECONDS, ADMIN_SESSION_COOKIE_NAME | Admin |3600, sumistore_admin_sid defaults |
| ADMIN_SESSION_SECURE_COOKIE | Admin | Compose forces true; false only in isolated HTTP test override |
| ADMIN_AUTH_SUBJECT_ALLOWLIST | API | Optional restrictive subject list; real active membership/RBAC still enforced |
| ADMIN_BOOTSTRAP_ENABLED, ADMIN_BOOTSTRAP_EMAIL, ADMIN_BOOTSTRAP_PASSWORD, ADMIN_BOOTSTRAP_INSTANCE_ID, ADMIN_BOOTSTRAP_TIMEOUT_MS | API | false, empty credentials,5000; no automatic initial seed |
| PAYMENT_RUNTIME_MODE | API/Bot | disabled; never enable to prove smoke |
| PURCHASE_RUNTIME_MODE | Worker | disabled; covers purchase/delivery/recovery runtime |
| LIVE_READ_ONLY_CONSENT | API/Worker | false; catalog/provider probes remain disabled |
| SALES_MAINTENANCE | API/Bot | true initial fallback; inspect DB-backed settings before activation |
| SUMISTORE_BASE_URL, SUMISTORE_PARTNER_API_KEY | API/Worker | Official configured origin; key needed only for approved enabled runtime |
| SUMISTORE_REQUEST_TIMEOUT_MS, SUMISTORE_MAX_RETRIES, SUMISTORE_MIN_INTERVAL_MS | API/Worker |10000/2/600 Compose defaults; purchase ambiguity safeguards still authoritative |
| CATALOG_SYNC_BATCH_SIZE, CATALOG_SYNC_MAX_PAGES, CATALOG_SYNC_TIMEOUT_MS, CATALOG_MAX_MISSING_BPS | API/Worker |100/100/120000/2000; actual scheduler settings DB-backed |
| SUPPLIER_DATA_MAX_AGE_SECONDS, SUPPLIER_LOW_BALANCE_THRESHOLD_VND | API/Worker |60/100000 defaults |
| PAYOS_BASE_URL, PAYOS_CLIENT_ID, PAYOS_API_KEY, PAYOS_CHECKSUM_KEY | API/Bot | Official URL, credentials empty while disabled |
| PAYOS_WEBHOOK_URL, PAYMENT_RETURN_URL, PAYMENT_CANCEL_URL | API/Bot | Reviewed owned HTTPS callbacks before any future approved activation |
| PAYOS_REQUEST_TIMEOUT_MS, PAYOS_MAX_RETRIES | API |10000/0 defaults |
| TELEGRAM_BOT_TOKEN, BOT_CALLBACK_SECRET | API/Bot; token also Worker | Empty while disabled; required for approved consumer/delivery |
| TELEGRAM_UPDATE_MODE, BOT_POLLING_ENABLED | Bot | polling / false; one active consumer |
| BOT_TEST_MODE, BOT_TEST_USER_IDS | Bot | false / empty; production must not depend on test data |
| TELEGRAM_WEBHOOK_SECRET | API | Optional existing incoming route guard; no public Bot webhook is enabled by this stack |
| CUSTOMER_WEB_BASE_URL | Admin/Bot | Exact owned HTTPS frontend origin for customer links |
| FULFILLMENT_ENCRYPTION_KEY_VERSION, FULFILLMENT_ENCRYPTION_KEY_BASE64, FULFILLMENT_KEYRING_FILE | Admin/Worker | Current version + all historical keys; optional only when entitlement capability unused |
| SUPABASE_CA_HOST_FILE, FULFILLMENT_KEYRING_HOST_FILE | Compose optional override/operator | Private host paths outside repository; readable by UID100; mounted only by the corresponding override |
| WORKER_LEASE_SECONDS, WORKER_HEARTBEAT_SECONDS | Worker |60/15; heartbeat strictly below lease |
| API_HOST, API_PORT; HOSTNAME, PORT | API; Admin | Compose fixes0.0.0.0:3001;0.0.0.0:3000 |

Other parser variables keep source defaults unless explicitly passed by a reviewed override; putting an arbitrary variable in Compose's interpolation file does not automatically forward it. No LOCAL_DATABASE_URL precedence or legacy live-enable flag exists in this deployment.

Keep private env in /etc/sumistore with restrictive ownership/mode600 and preserve keys across releases/backups. Compose secrets are read-only bind files, not an encrypted vault; Docker metadata/group access can reveal runtime env. The operator preflight one-shot receives the full file, including the Admin key, while normal API does not. The 2026-11-15 env sync appended missing names to the local private files while preserving existing values; it did not change the VPS environment.
