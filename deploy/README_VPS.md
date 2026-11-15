# SumiStore â€” VPS deployment

Primary path: Ubuntu 24.04 LTS amd64, Docker Engine + Compose v2, Shared Nginx + Certbot on 80/443, SumiStore Admin/API bound only to verified loopback ports. PostgreSQL and Supabase Auth are external. Bot uses polling; no public Bot/Worker port. Arm64 base manifests exist, but arm64 build/runtime is NOT_RUN.

Public deployment remains NO_GO until F08 dependency security and target infrastructure/release evidence are resolved. LIVE sales remain NO_GO independently: Telegram digital-goods channel F01, WEBSITE ownership F02, trusted refund F06, supplier contract F07 and real provider acceptance. These instructions are an operator handoff, not evidence of a remote deployment.

## Prerequisites and release

Install Docker Engine from its official Ubuntu repository with the Compose plugin, Git, host Nginx and Certbot. Use a dedicated deployment user; Docker group access is root-equivalent. Confirm `uname -m`, `docker version`, `docker compose version`, disk and RAM. Starting estimates: 2 vCPU / 4 GB / 30 GB for runtime; 4 vCPU / 8 GB / 40 GB when building on the VPS. These are estimates, not a capacity benchmark; build in CI where possible. Measurements and limits are in [test evidence](../docs/deploy-audit/02_TEST_EVIDENCE.md).

Preserve SSH access before changing firewall rules. Expose only approved SSH and 80/443. Never publish 3000/3001/5432 or any Docker ingress port publicly. Configure DNS for a domain you own; publish AAAA only if IPv6 works. Check occupied ports and preserve other projects' Nginx sites. No domain ownership is assumed.

Use a reviewed clean checkout. Pre-existing uncommitted login UI changes on the development machine were excluded from this deployment release; include them only through their own reviewed change. Never copy Windows `.env`, `node_modules`, `.next` or credential bundles to the VPS.

```bash
git clone YOUR_APPROVED_REPOSITORY_URL sumistore
cd sumistore
git fetch --tags
git checkout --detach REVIEWED_COMMIT_ID
```

Replace the repository/revision placeholders with the approved source. The local Docker acceptance also rebuilt a clean deployment-only staged snapshot, excluding concurrent UI edits; those edits are not a dependency of this deployment commit.

```bash
git status --short
git rev-parse HEAD
export SUMISTORE_RELEASE="$(git rev-parse --short=12 HEAD)"
export SUMISTORE_ENV_FILE=/etc/sumistore/production.env
sudo install -d -m700 -o "$USER" -g "$(id -gn)" /etc/sumistore
install -m600 .env.production.example "$SUMISTORE_ENV_FILE"
${EDITOR:-nano} "$SUMISTORE_ENV_FILE"
```

Set the same release ID inside the private file; shell variables override Compose env-file values. Never reuse a release tag or use `latest`. Record immutable image IDs/digests and retain the previous release. Optional `SUMISTORE_IMAGE_PREFIX` supports an approved registry namespace; pushing/publishing requires its own authorized workflow. Never publish the `qa` image.

Required names: `DATABASE_URL`, `SUPABASE_URL`, either `SUPABASE_SECRET_KEY` or legacy `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_SESSION_ENCRYPTION_KEY_BASE64`, `ADMIN_ALLOWED_ORIGINS`. Later approved capabilities require Bot/callback/supplier/payOS credentials and historical fulfillment keys. Values remain outside Git. `ADMIN_API_ORIGIN=http://api:3001` is server-only; browsers use the same-origin BFF. Customer and Admin origins must be exact HTTPS origins. `SUPABASE_URL` is Auth, not database routing.

The Website image host allowlist uses `SUPABASE_URL` during the Admin image build.
Public Website fields `NEXT_PUBLIC_SITE_OWNER_NAME`, `NEXT_PUBLIC_SITE_TAX_ID`,
`NEXT_PUBLIC_SITE_CONTACT_ADDRESS`, `NEXT_PUBLIC_SITE_CONTACT_EMAIL`,
`NEXT_PUBLIC_SITE_CONTACT_PHONE`, `NEXT_PUBLIC_BCT_VERIFIED`, and
`NEXT_PUBLIC_BCT_URL` are passed to both build and runtime. Leave unknown fields
empty and BCT verification false until verified; these values are public.
Changing a `NEXT_PUBLIC_*` value requires rebuilding the Admin image; restarting
with a changed runtime env alone does not update the compiled browser bundle.
Customer Google/Telegram OIDC flags remain server-side runtime switches.

For Supabase TLS verification, store the downloaded Root CA at `/etc/sumistore/prod-ca-2021.crt`, set `SUPABASE_CA_HOST_FILE` to that host path, and use `sslmode=verify-full&sslrootcert=%2Frun%2Fsecrets%2Fsupabase-root.crt` in `DATABASE_URL`. The `deploy/compose.supabase-ca.yml` override mounts the CA read-only into API, Admin, Worker and Bot. The certificate is never baked into an image.

Initially keep payment/purchase **disabled**, polling/consent/bootstrap **false**, and maintenance **true**. DB settings can override maintenance, so inspect settings before future activation. No legacy `SALES_ENABLED`, `PAYOS_LIVE_ENABLED` or `LOCAL_DATABASE_URL`.

## Keys, build and configuration

Provision the versioned fulfillment JSON outside Git using approved secret management. Preserve all versions referenced by DB/backups; never generate replacement historical keys during deployment. Current ENV and file keys must agree. Session and fulfillment keys must differ. See [ENV matrix](../docs/deploy-audit/01_FILES_AND_CONFIG.md).

Compose file secrets are read-only bind mounts, not encrypted secret storage. The fulfillment keyring must be mounted into **API and Worker**: API decrypts/rebuilds the authenticated Website ZIP download, while Worker creates and delivers it. Local Compose does not automatically repair host UID/mode permissions. Give image app UID **100** read access using dedicated ownership or a reviewed ACL; restrict the parent directory and other users. Verify readability without printing keys. Do not make secrets world-readable or put them in a build context.

```bash
# Set FULFILLMENT_KEYRING_HOST_FILE in the private env file.
export FULFILLMENT_KEYRING_HOST_FILE=/etc/sumistore/fulfillment-keyring.json
export SUPABASE_CA_HOST_FILE=/etc/sumistore/prod-ca-2021.crt
dc() { docker compose --env-file "$SUMISTORE_ENV_FILE" -f compose.production.yml -f deploy/compose.supabase-ca.yml -f deploy/compose.keyring.yml "$@"; }
# Omit the keyring override if ZIP/fulfillment is intentionally disabled and no keys exist.
dc config --quiet
dc --profile bot build --no-cache
```

Do not print expanded Compose configuration. Each service has a genuine Node production CMD, no pnpm/watch/tsx startup. Builds use Node/pnpm pins, frozen lockfile, production dependencies and Next standalone. Optional host Node 22 tooling can inspect images:

```bash
node deploy/inspect-images.mjs --release="$SUMISTORE_RELEASE"
```

## Backup, target verification and explicit migration

Create a verified managed-DB snapshot/PITR point and separate backup of matching keys/config. Rehearse restore on another database. Preserve unfinished jobs, dispatch/ACK, attempts and audit records. Review pending SQL; no reset, seed, truncation or checksum rewriting.

Get the official connection details from the intended Supabase project. Use a direct connection or verified **session** pooler. Transaction pooling on 6543 is rejected by tools and unsupported for Bot/Worker session advisory locks. Port 5432 alone does not prove session affinity. Validate IPv4/IPv6 reachability, quotas, role rights and TLS peer chain; never disable TLS to pass a check. One canonical `DATABASE_URL` per runtime.

```bash
# One-shot tools need the complete private config, including Admin's session key.
# The normal API container intentionally does not receive that key.
# This form assumes the keyring override above; omit --mount when no keyring exists.
ops() { docker run --rm --env-file "$SUMISTORE_ENV_FILE" -e ENV_FILE=/dev/null \
  --mount "type=bind,src=$FULFILLMENT_KEYRING_HOST_FILE,dst=/run/secrets/fulfillment-keyring.json,readonly" \
  "${SUMISTORE_IMAGE_PREFIX:-sumistore}-api:$SUMISTORE_RELEASE" node "$@"; }
# Config-only; no provider probes or DB writes. Network remains unused by default:
ops deploy/preflight.mjs
# Explicit read-only network check; identifiers contain no password:
ops deploy/preflight.mjs --network \
  --expected-host=YOUR_REVIEWED_DB_HOST --expected-database=YOUR_REVIEWED_DB_NAME
# READ ONLY migration plan, no CREATE TABLE:
ops deploy/migrate.mjs \
  --expected-host=YOUR_REVIEWED_DB_HOST --expected-database=YOUR_REVIEWED_DB_NAME
# Only after backup, SQL review and explicit operator approval:
ops deploy/migrate.mjs --apply --backup-confirmed \
  --expected-host=YOUR_REVIEWED_DB_HOST --expected-database=YOUR_REVIEWED_DB_NAME
```

The existing `pnpm db:migrate` is intentionally local-only (`createLocalPool`); do not point it at Supabase. The new managed CLI requires production env, exact expected host/database, public schema and TLS. APPLY additionally requires backup confirmation. It rejects future/gapped/changed history, preserves the known compatible 0026 checksum, and uses the existing advisory lock and transactional ledger inserts. 0027 remains required. No startup migration or automatic initial admin/customer seed. Investigate any failed apply before retrying. No production migration was executed in this task.

Before migration, compare the database used by every actual container, rather than trusting the host `.env` alone. The immutable images include a read-only probe:

```bash
for service in api admin worker bot; do
  dc exec -T "$service" node deploy/runtime-db-audit.mjs --service="$service"
done
```

Run it with sales/payment/purchase disabled. Compare each report's `endpointFingerprint`, `identity.databaseFingerprint`, TLS flag, application/native ledger, allocator and `readiness` fields. The endpoint fingerprint excludes the password and is stable across CA-file path changes; different fingerprints require operator review. The probe uses only the container's injected `DATABASE_URL`, opens `BEGIN READ ONLY`, bounds rows/statement bytes, and never loads `LOCAL_DATABASE_URL`, writes a ledger, calls a provider or prints credentials. Admin must be included after the image containing `deploy/` is rebuilt; do not substitute the API container's env for Admin's env.

If `nativeLedger.present=true` while `applicationLedger.present` is false, stop and use `deploy/adopt-supabase-ledger.mjs --apply --backup-confirmed` only after matching every native migration and reviewed SQL checksum. The normal `deploy/migrate.mjs` planner deliberately refuses this state with `MIGRATION_NATIVE_LEDGER_REVIEW_REQUIRED`; this prevents rerunning 0001 onward against a Supabase database whose history is recorded in the native ledger.

Adoption accepts only a non-empty, contiguous applied prefix of the source manifest with exact version/name and SQL/hash evidence. For example, a verified history through 0031 records only that prefix; 0032–0036 remain pending for the normal migration runner. It never stamps unapplied source files as applied. Gaps, future rows, missing evidence and byte mismatches still stop adoption. Supabase statement splitting/formatting can produce byte mismatches, so review the actual SQL before choosing a migration strategy; matching names alone is insufficient.

The apply transaction obtains the same advisory lock as the migration runner and a SHARE lock on native history before reading/validating it. This prevents a stale preflight from authorizing changed SQL and blocks concurrent native-history writes until commit/rollback. Lock waits are bounded to five seconds. The read-only plan acquires neither write lock and performs no ledger creation. A matching existing app ledger is preserved. The configured reference database still requires SQL/checksum review; this tooling change does not make it ready to adopt.

The probe's separate `statementBytesMatch` field compares recorded native statements with source in sequence, omitting only statement-boundary whitespace and requiring source semicolons. It preserves all internal SQL bytes. This can explain a raw joined-statement digest mismatch without asserting semantic drift. Adoption may use this evidence only together with the source file's own manifest SHA-256; it never accepts names or normalized SQL alone and does not prove the materialized database schema.

Use plain `NAME=value` lines without shell quoting/interpolation in the private file, compatible with both Compose and Docker `--env-file`. Escape/encode reserved database URL characters correctly. When using the file keyring, also set `FULFILLMENT_KEYRING_FILE=/run/secrets/fulfillment-keyring.json` there for `ops`; export the same reviewed image prefix as the file if using a registry. Never log the file or expanded environment.

## Start with sales disabled

```bash
dc up -d --no-build api
dc ps
dc logs --tail=100 api
dc up -d --no-build admin worker
dc ps
dc exec -T api node -e "fetch('http://127.0.0.1:3001/ready').then(r=>process.exit(r.ok?0:1))"
dc exec -T admin node -e "fetch('http://127.0.0.1:3000/api/ready').then(r=>process.exit(r.ok?0:1))"
dc exec -T worker node dist/health.js
node deploy/smoke.mjs --base-url="http://127.0.0.1:${SUMISTORE_ADMIN_PORT_HOST}"
```

API `/health` is liveness; `/ready` checks DB/schema/rights. Admin `/api/ready` checks DB/upstream/session configuration, not actual Auth/provider reachability. A healthy DISABLED Worker cannot purchase/deliver. Disabled Bot exits 0 without restarting endlessly. `depends_on` gates initial startup, not continuous recovery; unhealthy alone does not restart a container.

Bot activation is later and requires approval: exactly one consumer/token, polling mode/flag, credentials, callback secret and session lock. Registered webhook conflicts fail; startup does not deleteWebhook or mutate menus. Review Worker cutover/backlog and DB-backed catalog schedule before enabling consent or purchase. Keep one Worker until scaling is accepted. Root `pnpm dev` is not a smoke command.

## HTTPS on the existing host proxy

Use [nginx.host.conf.example](nginx.host.conf.example) for a new approved vhost. Replace `shop.example.invalid` consistently. Bootstrap only the HTTP ACME challenge vhost before enabling certificate paths. Obtain a real certificate after DNS/firewall verification, then install the TLS vhost, test and reload under operator approval:

```bash
sudo install -d /var/www/letsencrypt
sudo certbot certonly --webroot -w /var/www/letsencrypt -d YOUR_DOMAIN
sudo nginx -t
sudo systemctl reload nginx
sudo certbot renew --dry-run
systemctl list-timers
# Install the renewal hook after reviewing the host's existing hook policy:
sudo install -d -m755 /etc/letsencrypt/renewal-hooks/deploy
printf '%s\n' '#!/bin/sh' 'nginx -t && systemctl reload nginx' | \
  sudo tee /etc/letsencrypt/renewal-hooks/deploy/sumistore-nginx >/dev/null
sudo chmod 750 /etc/letsencrypt/renewal-hooks/deploy/sumistore-nginx
```

Verify the renewal reload hook and alert on certificate expiry. Never use a self-signed public fallback. The host proxy overwrites forwarded headers. Ingress routes payOS POST `/webhooks/payos` to the API loopback port and payment redirects to Fastify; Admin/BFF/customer routes go to Next. Direct `/admin`, `/checkout` and raw health/ready routes are blocked publicly. Signature/ownership guards remain in the application; no fake signed evidence.

Fastify currently does not trust arbitrary forwarded client IPs; webhook rate limiting sees the proxy peer, an aggregate 120/min. Review this capacity before live volume. No websocket route is currently needed. Existing host Traefik/managed TLS can alternatively forward to loopback using the same headers and limits. Do not start another TLS proxy on occupied 80/443; an in-stack TLS alternative is not shipped/tested here.

```bash
# Explicit remote read-only smoke; GET webhook404 is expected for a POST-only route.
node deploy/smoke.mjs --base-url=https://YOUR_DOMAIN --remote-read-only
# Then perform approved browser login/reload/BFF/P10 acceptance using a test identity.
```

## Monitoring, update and rollback

```bash
dc ps
dc logs --since=10m --tail=200 api admin worker
dc stats --no-stream
dc exec -T worker node dist/health.js
# Review in-flight work and uncertain dispatches before stopping; allow drain.
dc stop -t 60 worker bot
dc restart -t 60 api
```

Logs are bounded at 10 MB Ã— 3 per container, around 120 MB across four services plus engine overhead. Ingress access logging is off to avoid customer/token paths; API structured route/requestId/status logs remain. Review host error-log rotation separately. Caps: Admin 768 MiB, API/Bot/Worker 384 MiB each. CPU bounds are Compose `cpus`, not Swarm-only reservations. Include Docker/OS overhead and connection quotas; observe OOM/restart count and load before changing limits.

Monitor API5xx/Auth/webhook errors, TLS/pool saturation, stale heartbeats, queue oldest age (>300s DEGRADED), RECONCILING, DELIVERY_UNCERTAIN/SEND_UNKNOWN, stalled/repeated jobs, disk/log growth, RAM/OOM and cert expiry. Never requeue ambiguous supplier/ZIP operations to clear alerts. Missing trusted verifier correctly returns REFUND_NOT_VERIFIED; real supplier lookup remains unsupported.

Update sequence: backup â†’ reviewed clean release/keys â†’ new immutable images â†’ target preflight/plan â†’ approved forward migration â†’ drain Worker/Bot as needed â†’ start API/Admin/Worker/ingress â†’ health/smoke/auth. Expect a short single-instance interruption; no zero-downtime claim. Keep sales disabled until separate gates pass.

Rollback uses previous compatible source/config/image IDs and all required historical keys. Roll back code/images, not migration history. No `down -v`, DB/volume deletion, reseed, checksum edits or manual PAID/DELIVERED/REFUNDED mutation. Preserve ambiguous attempts. Incompatible migration requires the approved restore/forward-fix plan and financial reconciliation.

```bash
# After reviewing schema compatibility, unfinished dispatches, previous config and keys:
dc stop -t 60 worker bot
# Select a previously retained immutable image tag; align private env with this release.
export SUMISTORE_RELEASE=PREVIOUS_REVIEWED_RELEASE_ID
dc config --quiet
dc images
dc up -d --no-build --pull never --force-recreate api admin worker
dc ps
node deploy/smoke.mjs --base-url="http://127.0.0.1:${SUMISTORE_ADMIN_PORT_HOST}"
# Keep Bot polling and sales disabled until the existing authorization/gates allow them.
```

| Symptom                           | Safe next check                                                                    |
| --------------------------------- | ---------------------------------------------------------------------------------- |
| Supabase TLS/DNS/connection limit | Official target, CA, IPv4/IPv6, session mode and quotas; never disable TLS         |
| Schema not ready                  | Read-only manifest/schema/rights; no rewriting 0026/0027                           |
| BFF503/origin error               | Internal `http://api:3001`, DNS and API readiness; browser stays same-origin       |
| Auth loop/CSRF403                 | Auth project, active membership, exact HTTPS origin, Secure cookie, host and clock |
| Webhook404/401/503                | POST path, body limit/type, signature and disabled mode; GET404 is expected        |
| Polling conflict                  | One replica/token, session lock, webhook review; no automatic deletion             |
| Worker not ready/lease loss       | DB/schema/keys/progress and stalled attempts; no blind supplier retry              |
| ZIP unavailable                   | Correct historical key/version, owner grant and ACK state; no plaintext fallback   |
| OOM/restart/log growth            | Stats, restart count, limits and disk; preserve evidence                           |

Windows local validation: `node tests/deploy/run-validation.mjs`, synthetic Compose `config --quiet`, Linux Docker build, then `node tests/deploy/compose-acceptance.mjs`. The harness uses disposable DB/schema, internal TLS adapters and no real credentials. Never substitute production secrets/DB into that harness.
