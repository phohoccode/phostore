# P17 Source Audit

## Scope and first-install finding
P17 V2 is being implemented from the current source. No `order_resolutions`, `refund_requests`, P17 callback, or P17 Admin route/migration existed before this change. Existing refund support is only the P03 cross-state `orders.refund_state` (`NONE`, `REFUND_PENDING`, `REFUNDED`) and a PayOS adapter stub that rejects writes with `PAYOS_WRITE_NOT_CONFIGURED`.

## Existing evidence path
- Telegram `/orders` is handled in `apps/bot/src/bot.ts:175` and callbacks at `apps/bot/src/bot.ts:298`; it reads owner-scoped orders through `packages/customer/src/index.ts:343`.
- Payment PAID is accepted only by the signed PayOS webhook in `packages/payments/src/index.ts`; the payment event creates a durable PURCHASE job.
- Purchase and delivery states are persisted on `orders`, `supplier_purchases`, `fulfillments`, `purchase_events`, and `reconciliation_cases` (`supabase/migrations/0007_purchase_fulfillment.sql`).
- P16B recovery notifications use `recovery_notifications` and the existing Worker consumer; P17 will enqueue only through that existing outbox, never a second sender.
- Admin authentication is the existing Fastify `/admin` hook with authenticated `admin`/`owner` identities; owner mutations use the existing CSRF-protected BFF path.
- Customer web order access uses one-time owner-bound hashes in `packages/customer/src/order-access.ts:100`, `:139`, and `:215`; no order UUID is accepted as customer authorization.

## Call graph (current source)

1. Telegram `/orders` and callbacks enter `apps/bot/src/bot.ts:175,298`, then call `CustomerRepository.orders/orderResolution` in `packages/customer/src/index.ts:343`.
2. P10 order links are issued/redeemed by `CustomerOrderAccess.issueLinks/redeem/detail` in `packages/customer/src/order-access.ts:100,139,215`; `orderopen` obtains and validates the owner-bound P10 hash URL.
3. Signed payment webhook processing in `packages/payments/src/index.ts:538,548` records PAID evidence and queues the existing purchase job; P17 status reads persisted states and does not enqueue work.
4. Worker purchase/delivery transitions are implemented in `packages/fulfillment/src/index.ts:264,612,705`; Telegram delivery uses `packages/fulfillment/src/delivery.ts`, including the order-code entity/copy action.
5. Recovery notices use `recovery_notifications` and `RecoveryNotificationConsumer` at `packages/fulfillment/src/recovery-notifications.ts:108`; P17 events reuse this lease/outbox consumer.
6. Admin BFF requests enter `apps/admin/src/app/api/admin/[...path]/route.ts:459` (plus P17 route branch), where session/origin/CSRF is checked before forwarding. Fastify routes/service are `apps/api/src/order-resolution-routes.ts` and `apps/api/src/order-resolution.ts:100`.

## Provider capability checks
- Supplier read-only status lookup: source has purchase POST providers and encrypted evidence, but no verified supplier GET/status adapter. P17 therefore reports the durable DB state and `SUPPLIER_LOOKUP_UNSUPPORTED`; it never invents an endpoint or retries purchase.
- PayOS refund: `packages/payos/src/index.ts` exposes a `refund` shape but both adapters intentionally throw `PAYOS_WRITE_NOT_CONFIGURED`. P17 implements manual refund request/review/evidence recording only; no automatic refund call.

Refund completion now has an explicit `TrustedRefundVerifier` dependency boundary in `apps/api/src/order-resolution.ts`. It is called outside the SQL transaction and the result is rechecked against the captured server amount, immutable evidence and revision under a fresh row lock. The default API wiring supplies no verifier, so `REFUNDED` remains fail-closed until an independently trusted provider/bank source is connected.

## Runtime migration inspection

`pnpm db:where` and the normal forward-only migration runner on 2026-11-07 reached the local Docker database `127.0.0.1:54329/sumistore` (`APP_ENV=development`). The persistent database now records `0027_p17_refund_guards.sql`. Migration `0026_p17_order_resolution.sql` retained its historical checksum; the runner accepts that one known checksum only after verifying the additive P17 tables/columns, then applies `0027`. Isolated QA applies both migrations and repeats them safely in a temporary schema. No production endpoint or migration was touched.

## Data and security constraints
Payment, purchase, delivery and refund remain independent. Customer operations require private Telegram ownership; Admin reads are authenticated and mutations are Owner-only with CSRF and audit. Secrets, encrypted fulfillment evidence and supplier identifiers remain redacted. P17 adds a forward-only resolution entity and active-request uniqueness without changing historical snapshots or P08-P16 transitions.
