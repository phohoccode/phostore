# P04 backend audit — Website Cart & Checkout

Audit date: 2026-11-14. Scope: existing Fastify V1, shared payment/customer/catalog packages, PostgreSQL migrations and fulfillment queue. No production database, payOS account or supplier account was contacted.

## Dependency map

| Concern | Existing source reused | P04 result |
| --- | --- | --- |
| Public SKU and price | P03 public catalog and `CustomerRepository.checkoutSnapshot()` | Checkout re-evaluates sellable, approval, freshness, stock, margin and price gates from PostgreSQL. |
| Customer identity | `createCustomerVerifier()` → `customer_identities` → `customers.id` | Website routes use the verified server-side `customerId`; request bodies cannot select a customer. |
| Order/payment | `PaymentEngine.checkout()` and existing order/payment/payment-intent tables | Website creates `sales_channel='WEBSITE'`, `mode='LIVE'` intents with immutable VND totals. |
| payOS | Existing `PaymentEngine` provider adapter, allocator and `/webhooks/payos` | One webhook owner remains. Signed webhook evidence is the only PAID transition. |
| Worker handoff | Existing `payment webhook → worker_jobs(kind='PURCHASE')` path | `purchase:<order_id>` dedupe remains exactly once. No website-specific consumer was added. |
| Customer history | Existing `/customer/orders` and detail ownership queries | Website orders are visible to the owning customer with channel `WEBSITE`. |

## Audit decisions

The current order, payment intent, payment and fulfillment state machine stores one product snapshot plus `quantity`. It does not model atomic multi-line totals, line-level fulfillment, partial refunds or per-line recovery. P04 therefore chooses option B: the cart quote accepts and deduplicates up to 20 lines, but checkout is allowed only for one SKU. A multi-SKU quote returns `checkoutAllowed=false` and `MULTI_ITEM_CHECKOUT_UNSUPPORTED`; the create endpoint never silently splits it into multiple payments.

Cart state can remain client-side. Only canonical product IDs and bounded quantities are accepted. Client price, total, supplier metadata, stock claims and status are ignored. The server returns integer VND values and a 30-second quote expiry. A quote is advisory; checkout revalidates again under the existing product/order transaction.

## Schema and migration plan

No new migration is required. The existing ledger already contains the `WEBSITE` sales channel, customer ownership, payment snapshots, payment-event inbox/audit, payment-attempt evidence and payOS order-code allocator used by this change (including migrations 0010, 0021, 0032–0036 and customer auth migrations 0038–0039). The API does not auto-migrate and no production migration was run.

The database remains one canonical `DATABASE_URL` per runtime. Tests use `isolatedTestDatabase()` and the repository migration set.

## Security and failure boundaries

Authenticated production deployments must configure `verifyCustomer` with the Supabase bearer verifier. Without that option, legacy opaque-token routes remain available only for existing compatibility tests/older integrations. The website contract assumes the production verifier is configured.

`GET /checkout/:token` filters by both callback token and `orders.customer_id`. Return/cancel URLs are informational. A timeout or unknown payOS create outcome remains pending/reconciling according to the existing engine; no blind second payment is created. Duplicate signed webhooks are inbox/audit idempotent and cannot enqueue a second purchase job.

P05 still owns website delivery, encrypted escrow download authorization and non-Telegram delivery transport. The current worker can validate the website owner hash and enqueue the normal purchase job after PAID, but its recovery and delivery paths retain Telegram assumptions. This is a deliberate boundary and prevents a false production-ready claim.

## Test plan

- Unit/integration: authoritative price, quantity/stock bounds, dedupe, unpublished/sold-out rejection, overflow, quote multi-item rejection, idempotency and immutable totals.
- Auth/ownership: missing verifier identity, customer-bound checkout, cross-customer status lookup and no client customer selector.
- Payment: signed/invalid/duplicate webhook, redirect does not mark PAID, exact-once purchase job and existing payOS collision/reconciliation behavior.
- Regression: existing Telegram checkout, customer history, catalog and fulfillment suites.
- Browser/live provider/supplier purchase: not run; no live money or external purchase is authorized.

