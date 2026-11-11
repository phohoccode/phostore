# payOS 231 root cause audit

Audit date: 2026-11-11 (Asia/Saigon). Initial branch `main`, HEAD `6e8bc1bad5eef5bbbb4369ea3f88f089aed3125c`, initial working tree clean. Later concurrent Admin UI edits were left untouched. No commit, push, VPS deployment, container restart, production DB write, live create/cancel, supplier purchase, refund, or delivery was performed. Migration 0032 was applied only to the existing local Docker PostgreSQL; regression tests use disposable schemas on that local server.

## Root cause: proven versus inferred

**Proven:** code 231 is a provider business error even when HTTP is 200. The locked SDK throws for envelope `code !== '00'`. Before this change the engine classified it as a definitive rejection and marked the intent FAILED, without a bounded GET or a link-ownership recovery policy. Separately, a missing local link could be associated by code/amount alone during webhook handling; that was unsafe against historical merchant collisions. Both paths are fixed.

**Proven:** new codes already came from a shared PostgreSQL sequence, not time, timezone, random numbers, `MAX()+1`, a process counter, or a Local/VPS prefix. One shared DB sequence cannot hand two callers the same next value. Unique indexes additionally reject duplicate persisted codes. Thus the incident does **not** prove a race in the allocator between Local and VPS.

**Proven read-only:** the merchant has a historical remote link for `1000000001`. The inspected local intent has the same code/amount but no persisted remote link ID or QR. A lost create response is consistent with that evidence; ownership and the exact VPS request timeline remain **unverified**. Other possibilities are an earlier database/reset/import or another system using the merchant. None is asserted as the definitive deployment-specific cause.

The user-confirmed shared Supabase setup remains the deployment premise. Different local `.env` files are not evidence that the actual Local and VPS runtime databases differ. No evidence justifies blaming old Docker images, DNS/TLS, or environment configuration for the provider's 231 response.

## Actual data flow and source map

```text
Telegram quantity-confirm callback
  -> bot.paymentCall('checkout') -> PaymentEngine.checkout
  -> owner/product advisory transaction lock + idempotency/snapshot checks
  -> reserve_payos_order_code -> existing payos_order_code_seq
  -> orders + payments + payment_intents committed before remote POST
  -> LiveQrPayosAdapter.create -> @payos/node paymentRequests.create
  -> signed response/binding validation -> persist link ID + QR + checkout metadata
  -> showPayment -> owner-scoped engine.qr -> PNG -> Telegram photo

231 / ambiguous POST -> CREATE_UNKNOWN -> durable bounded GET claim
  -> exact persisted binding + usable material: reuse
  -> missing proof/material/closed link: manual reconciliation, no new code

Signed webhook -> verify -> durable inbox -> locked drain
  -> merchant/link/order/amount/currency/reference guards
  -> PAID + one deduplicated PURCHASE job -> existing Worker guards
```

| Location | Function / evidence |
|---|---|
| `apps/bot/src/bot.ts:367` | `claimUpdate` deduplicates Telegram update IDs; quantity draft ownership/revision checked before checkout |
| `apps/bot/src/bot.ts:274`, `:699`, `:714` | `paymentCall`, checkout call, and `bot.checkout.completed` stage logs |
| `apps/bot/src/polling-lock.ts` | PostgreSQL session advisory lock permits one active polling consumer per token |
| `apps/bot/src/payments.ts:203` (function `showPayment`) | Fetches QR only through owner-scoped engine method and sends PNG in Telegram; no external payment bypass |
| `packages/payments/src/index.ts:363`, `:402`, `:507` | `checkout`, advisory transaction lock, sole allocator call |
| `packages/payments/src/index.ts:565` | Only the newly reserved intent issues `provider.create`; reused intent never repeats POST |
| `packages/payments/src/index.ts:720`, `:771`, `:958` | `checkoutResult`, `reconcileCreate`, `check` |
| `packages/payments/src/index.ts:1105`, `:1185` | `webhook` and `drain`; only verified LIVE receipt can capture PAID |
| `packages/payos/src/p04.ts:558`, `:610`, `:687`, `:728` | `LiveQrPayosAdapter.create/get/cancel`, `liveSdk` signed transport |
| `apps/api/src/server.ts:317`, `:348`, `:372` | Webhook, website checkout (same engine), website status; no second allocator |
| `apps/api/src/admin-read-model.ts:324` | Admin code projection only; cannot create payment links |
| `apps/worker/src/runner.ts:92`, `apps/worker/src/fulfillment-runtime.ts:115` | Existing purchase/delivery consumers; no payOS create allocator |
| `supabase/migrations/0006_payment_foundation.sql:26` | Existing sequence: start/min 1000000000, max 9007199254740991, no cycle |
| `supabase/migrations/0006_payment_foundation.sql:29`, `:64` | Unique order/payment/idempotency/callback/code and immutable intent identity/state guards |
| `supabase/migrations/0001_foundation.sql:32` | Unique non-null payOS order code and link ID; provider event/reference dedupe |
| `supabase/migrations/0032_payos_order_code_authority.sql:53` | New merchant-binding wrapper around the same sequence; no second allocator |

Search covered `orderCode`, `order_code`, `payos_order_code`, `payosOrderCode`, sequence/nextval/setval/restart, create/get/cancel, all runtime apps, packages, migrations, seed, scripts, tests, and manual tools. `packages/payos/src/index.ts` contains a gated mock-only older port; active checkout uses `p04.ts`. Fixture/testing files and browser seed scripts contain explicit test codes only. Seed does not reset this production allocator. Worker and Admin do not create payOS links.

## SDK/spec verification

`pnpm-lock.yaml` and installed package lock `@payos/node` to **2.0.5**. Installed `lib/resources/v2/payment-requests/payment-requests.js:20` posts create, gets by code or link ID, and posts cancel. `lib/client.js:315` checks the business envelope independently of HTTP; its following signature branch verifies a signature only when one is present. The live wrapper now requires a valid successful signature; SDK logs are off. Request overrides force **maxRetries=0** for create/get/cancel even when the SDK/global configuration allows retries. Timeout is 1–15000 ms, below the 60-second durable lease. Existing default 10000 ms remains valid.

Official sources inspected on the audit date: [API](https://payos.vn/docs/api/), [Node SDK](https://payos.vn/docs/sdks/back-end/node/), [SDK repository](https://github.com/payOSHQ/payos-lib-node). API credentials are per payment channel; the implementation conservatively shares one authority for all runtimes of the same merchant/channel. The API page specifies integer order codes but exposes no numeric maximum or cross-channel/global uniqueness guarantee. **9007199254740991 is the existing database/JavaScript safe-number ceiling, not an invented payOS guarantee.** Provider-specific lower limits remain subject to provider rejection; no namespace/prefix is guessed. The 231 description is evidenced by the incident and SDK fixture, not inferred from HTTP 200.

GET documents ID/code, amounts, status, creation time, transactions, and signature. It does not promise QR/checkout URL, order/intent ID, or our idempotency key. Therefore same code + amount cannot prove ownership, and the implementation never synthesizes a checkout URL. Signed exact public-order description can bind an early webhook to a precommitted new intent; a GET without that evidence cannot.

## Incident read-only findings

The audit script inspected only code `1000000001`, its related events, sequence/maxima, and aggregate safety metadata:

| Field | Observed value |
|---|---|
| Local intent | `28af5a80-ac9f-48c0-adfb-30beca820e92` |
| Local order | `22b375db-58dd-4c69-9131-8017e752df4c` |
| Local amount / mode / status | 25000 VND / LIVE / EXPIRED |
| Persisted link / QR / checkout URL | absent / absent / absent |
| Events | CREATE_RESERVED → CREATE_UNKNOWN → RECONCILE_PENDING → EXPIRED |
| Both local code maxima / sequence next at audit | 1000000029 / 1000000030 |
| Official signed GET | code 00, orderCode 1000000001, amount 25000, amountPaid 0, EXPIRED |
| Remote link / createdAt | `17740f79afc247528b90eba0b0e8b498` / `2026-11-06T22:20:52+07:00` |

Only safe hashes were emitted for metadata. Local-file database fingerprints started `6ead748642a7` (`.env`) and `80d6e033f52b` (`.env.production`); both merchant hashes started `2fa57db116b4` and credential hashes `cb652fd44e8d`. Hash inputs include target hostname/port/database/user, so aliases/pooler endpoints can differ for the same logical database. The production-target SELECT probe was unavailable; this workstation's files do not independently verify actual VPS runtime configuration.

## SELECT-only preflight

Use a dedicated read-only session, intended schema/search_path, and `$1 = 1000000001`. Never call `nextval`, `setval`, reserve, create, or cancel in an audit. The script is [payos-231-read-only.mts](../../scripts/payos-231-read-only.mts).

```sql
BEGIN READ ONLY;
SET LOCAL statement_timeout = '5000ms';
SELECT version, checksum FROM schema_migrations ORDER BY version;
SELECT last_value::text, is_called,
       (last_value::numeric + CASE WHEN is_called THEN 1 ELSE 0 END)::text AS next_code
FROM payos_order_code_seq;
SELECT (SELECT max(order_code)::text FROM payment_intents) AS intent_max,
       (SELECT max(payos_order_code)::text FROM payments) AS payment_max;
SELECT i.id AS intent_id,i.order_id,i.status,i.mode,i.order_code::text,
       p.payos_order_code::text,p.payos_payment_link_id,p.amount_vnd::text,
       p.status AS payment_status,o.payment_state,
       i.qr_payload IS NOT NULL AS has_qr,i.checkout_url IS NOT NULL AS has_checkout,
       i.created_at
FROM payment_intents i JOIN payments p ON p.id=i.payment_id
JOIN orders o ON o.id=i.order_id
WHERE i.order_code=$1 OR p.payos_order_code=$1;
SELECT e.kind,e.previous_status,e.next_status,e.created_at
FROM payment_events e JOIN payment_intents i ON i.id=e.intent_id
WHERE i.order_code=$1 ORDER BY e.created_at LIMIT 30;
SELECT p.id,p.order_id,p.payos_order_code::text,p.status FROM payments p
WHERE p.payos_order_code=$1
AND NOT EXISTS(SELECT 1 FROM payment_intents i WHERE i.payment_id=p.id);
SELECT count(*) AS crossed_bindings FROM payment_intents i JOIN payments p ON p.id=i.payment_id
WHERE i.order_id<>p.order_id OR i.order_code IS DISTINCT FROM p.payos_order_code;
SELECT count(*) AS unsafe_codes FROM payment_intents
WHERE order_code<=0 OR order_code>9007199254740991;
COMMIT;
```

## Log semantics and remaining uncertainty

Previously `payment.checkout: succeeded` meant the bot wrapper returned a PaymentView, even if that view was FAILED/UNKNOWN. `bot.checkout.completed` separately inspected payment status and reported failure. Neither meant money was captured. Logs now report the completed stage: local reservation, remote link created/reused, unknown, reconciliation required, verified receipt, or failed. QR sending has separate timing and can fail after a link was created without inviting another POST.

The historical collision is not repaired by allocating code+1. It remains an operator-reviewed case; remote history absent from this DB may still collide. Shared-DB concurrency is proven by 100 simultaneous LIVE-mode offline checkouts across independent pools. Production runtime history and rollout remain separate, unexecuted gates.
