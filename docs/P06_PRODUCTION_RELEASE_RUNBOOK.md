
# P06 production release runbook

This is a plan only. It does not authorize migration, deploy, payment, supplier purchase, refund or Telegram delivery.

## 1. Approvals and preflight

An operator records target name (local/staging/production), DB host class, role, schema and migration fingerprint without printing credentials. Confirm commit, intended diff, lockfile, Node/pnpm versions, image digest and environment names. Run on an approved isolated target:

    pnpm install --frozen-lockfile
    pnpm typecheck
    pnpm lint
    pnpm build
    pnpm --filter @sumistore/admin-server test
    pnpm --filter @sumistore/api test

## 2. Database safety

Before migration approval:

    select current_database(), current_user, current_schema();
    select version, checksum from schema_migrations order by version;
    select count(*) from orders;
    select count(*) from payment_event_inbox where processed_at is null;

Compare ledger/checksums with the reviewed repository. Confirm PITR/backup and restore drill, lock impact, forward-only compatibility with old/new app versions, pooler/TLS verify-full and least-privilege runtime role. Never run db:migrate, reset, rollback or destructive SQL against production from this task.

## 3. Candidate deployment

Deploy only an approved immutable candidate behind the existing shared phostore.shop proxy. Confirm no CodeMarket/Phở Việt QR listener, port or Nginx rule changes. Keep PAYMENT_RUNTIME_MODE=disabled and PURCHASE_RUNTIME_MODE=disabled until provider approvals. Validate HTTPS, fixed ADMIN_ALLOWED_ORIGINS, Secure cookies, CSRF origin, webhook signature verification, CORS and health/readiness.

Read-only smoke sequence:
1. /health and /ready.
2. Admin login/session/logout with operator-provided account and active admin_users row.
3. Dashboard/order/customer/catalog/payment/fulfillment reads.
4. Orders channel TELEGRAM_QR, WEBSITE, UNKNOWN and dateField=paidAt.
5. 401/403/503, no-store, redacted errors and no token in HTML/network analytics.

## 4. Commerce gate

Separate written approval must name provider, channel, SKU, amount, test account, time window, reconciliation owner and incident contact. Only then may a sandbox/intercepted provider smoke run. Live payment, supplier purchase, refund and Telegram send are outside this commit and must not be inferred from a GET health check.

Supplier timeout/unknown stays reconciliation/manual review; never blind-retry POST. Delivery retry reuses the existing artifact and does not purchase again. Refund states requested, reviewed, pending confirmation and confirmed evidence remain distinct.

## 5. Monitoring and rollback

Monitor redacted real metrics: order/payment by channel, webhook signature/dedupe failures, payment review age, supplier timeout/unknown, delivery failure/unknown ACK, refund evidence age, DB pool/latency, worker lease health and 4xx/5xx. Alert on missing data and stale snapshots.

Rollback application image/config to last approved candidate. Do not delete applied migrations or force PAID/REFUNDED/DELIVERED. Disable sales/purchase flags, preserve audit/events, reconcile ambiguous provider operations and revoke sessions only through approved incident procedure.

## GO gates

- CODE_READY: current commit builds and targeted P06 tests pass.
- STAGING_READY: staging ledger/checksum, isolated full test, browser/network evidence, backup/restore and observability pass.
- PRODUCTION_READY: production preflight, secrets/roles, TLS/proxy, migration approval and rollback drill pass.
- LIVE_COMMERCE_READY: explicit provider/business approval plus bounded smoke and reconciliation evidence.

Current status: CODE_READY only; STAGING, PRODUCTION and LIVE_COMMERCE remain NO-GO or unverified.
