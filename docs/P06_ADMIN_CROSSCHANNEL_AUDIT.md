
# P06 Admin cross-channel audit

Audit date: 2026-11-14. Repository: main. Scope: Fastify API V1, PostgreSQL migrations, server-side Admin BFF/SDK and Gemini-owned Admin routes.

## Evidence and baseline

The trust path is Admin browser -> Next BFF -> encrypted HttpOnly session -> server-only SDK -> Fastify -> verified Supabase subject plus active admin_users membership -> PostgreSQL. The API authority is implemented in apps/api/src/admin-auth.ts and apps/api/src/server.ts; browser role headers and Customer sessions are not authorization. The BFF in apps/admin/src/app/api/admin/[...path]/route.ts is allowlisted, dynamic/no-store, rejects browser Authorization and protects mutations with exact Origin plus session-bound CSRF. DTOs are assembled in apps/api/src/admin-read-model.ts and omit supplier credentials, ciphertext and Telegram message bodies.

Database evidence is the migration ledger under supabase/migrations: 0001 foundation, 0006 payment foundation, 0010/0012 channel/runtime constraints, 0018 fulfillment, 0026-0028 refund resolution, 0033 cancellation, 0037 evidence and 0038-0039 customer identities. Join paths are orders.customer_id -> customers.id; orders.id -> payments.order_id/payment_intents.order_id; orders.id -> supplier_purchases.order_id -> purchase_attempts; orders.id -> fulfillments.order_id -> delivery_attempts; orders.id -> refund_requests.order_id -> refund_request_events.

Target DB verification (run only against a named, approved target and redact output):

    select current_database(), current_user, current_schema();
    select version, checksum from schema_migrations order by version;
    select table_name from information_schema.tables
    where table_schema=current_schema()
      and table_name in ('orders','payments','payment_intents','supplier_purchases',
        'fulfillments','delivery_attempts','customers','refund_requests','audit_logs');

No remote or production database was accessed during this task; production migration/checksum state is UNVERIFIED.

## Matrix

| Area | Evidence | Defect/risk | Severity | Scope/owner | Baseline |
|---|---|---|---|---|---|
| Auth/role | admin-auth.ts, server.ts, BFF, API 401/403 tests | Real browser account and membership are external | P0 | Operator + Gemini browser QA | CONDITIONAL |
| Orders/channels | GET /admin/orders, AdminReadRepository.listOrders | NULL/unsupported legacy channels need review | P1 | Codex added channel and UNKNOWN filter | PASS isolated |
| Order dates | DTO paidAt from PAID payment receipt; dateField createdAt/paidAt | Legacy receipt can have null received_at | P1 | Codex contract/test | PASS isolated |
| Payments | /admin/payments*, payment inbox/events, signed webhook owner | No live provider/refund evidence | P0 | Keep TEST/disabled | NO-GO live |
| Fulfillment | /admin/fulfillment*, worker jobs, safe event read model | Supplier/delivery unknown must stay reconciliation | P0 | Existing state machine | CONDITIONAL |
| Customers | /admin/customers*, exact UUID, Owner-only masked identity and audit | Identity migration/orphan history needs target DB evidence | P1 | Operator review; no auto-merge | CONDITIONAL |
| Catalog | /admin/catalog/* and wallet snapshot | Supplier consent/freshness are external | P1 | Existing guards | CONDITIONAL |
| Refunds | /admin/order-resolutions*, evidence guards 0026-0037 | Approval is not confirmed refund; no provider refund endpoint | P0 | Capability/evidence only | NO-GO live |
| Dashboard | overview and revenue timeline SQL | Production KPI policy/data not signed off | P1 | Operator validates timestamps/EXPLAIN | CONDITIONAL |
| Security/ops | redacted errors, no-store, bounded retries, audit logs | Browser E2E and production observability not run | P1 | Gemini/operator | CONDITIONAL |

## KPI/data findings

Channel is orders.sales_channel, falling back to the active payment intent; absent/unsupported maps to UNKNOWN. Legacy NULL is never guessed. createdAt is order creation time. paidAt is payments.received_at only when the resolved state is PAID; null means no confirmed receipt timestamp. Amounts are integer VND snapshots.

Before production KPI approval, prove one deduplicated paid receipt per order, timezone-aware half-open Asia/Ho_Chi_Minh ranges, refund totals by confirmed evidence timestamp, null profit when any cost is missing, and no multiplication from multi-item/payment joins. The current overview remains a read model and must not be promoted to live revenue without those proofs.

## P06 implementation

- GET /admin/orders accepts channel=TELEGRAM_QR|TELEGRAM_STARS|WEBSITE|UNKNOWN.
- from/to can target dateField=createdAt|paidAt; default remains createdAt.
- AdminOrderDto.paidAt is nullable and redaction-safe.
- SDK and same-origin BFF forward the new fields.
- Isolated PostgreSQL test covers Website/Telegram/legacy channels and paid-time boundaries.

No production migration, provider call, refund, supplier purchase, Telegram send, deploy or push was performed.

Decision: CODE_READY for the bounded contract change; CONDITIONAL GO for isolated backend tests; NO-GO for production/live commerce.
