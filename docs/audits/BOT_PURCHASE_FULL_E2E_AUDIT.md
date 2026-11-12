# Bot purchase E2E audit — 2026-11-12

## Disposition

**NO-GO for live rollout against either inspected persistent database.** Local `.env` stops at migration 0033; configured `.env.production` Supabase stops at 0031. Both real Admin orders/overview queries fail with SQLSTATE `42703`. The production target has no resolvable allocator function and lacks `payos_code_authority`. This proves the configured target is not ready; it does not prove the running VPS Bot uses that same target. Compare runtime fingerprints before deployment.

The corrected code passes isolated tests and a combined Telegram → signed payOS webhook → PostgreSQL → supplier → Telegram probe. Supplier purchase, format handling and delivery are **CONDITIONAL GO** for documented/observed text credentials, pending approved live smoke and format gaps. Payment and complete live purchase remain **NO-GO** until schema readiness. No persistent migration, production write, real payment, supplier POST, customer send, deployment, secret change or commit occurred in this audit.

## Audit-first findings and fixes

The initial working tree was clean. README/current docs, source, migrations 0001–0035 and historical incidents were inspected before fixes. Fail-before probes were retained in ignored root `audit-*-before.log` files. Final reproducible evidence is in [QA results](BOT_PURCHASE_QA_RESULTS.md).

| Priority       | Source                                                                        | Reproduction / root cause                                                                                               | Final result                                                                                                                                                                                                                                |
| -------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0             | `packages/fulfillment/src/index.ts:121`, `:1007`                              | Recovery fingerprinted only the current key. An entitlement claimed under a retained old key could pass after rotation. | Both purchase and recovery fingerprint all retained keys in global sorted order. Old-key collision refused; no new fulfillment/POST. Worker regression PASS.                                                                                |
| P1             | Same file `:446`, `:906`                                                      | Stored normalized CONFIRMED escrow was fed into the raw provider-envelope parser; packaging failure could not recover.  | Escrow transaction stores internal `CANONICAL_V1` marker and HTTP status. Strict canonical validator is separate; metadata merge preserves marker. Unmarked provider imitation rejected. ZIP rejection reaches correct packaging validator. |
| P1             | Same file `:957`                                                              | Current-version equality rejected authenticated evidence whose old key was retained. Fail-before regression recorded.   | Read with retained old key and original AAD; write with current key. Preview has no mutation; execution queues delivery only.                                                                                                               |
| P1             | `packages/sumistore/src/purchase.ts:90`, `packages/sumistore/src/index.ts:64` | Lone surrogate and malformed wire UTF-8 could turn into replacement bytes. Surrogate fail-before probe recorded.        | Reject unpaired surrogates; fatal UTF-8 decode in shared/direct purchase paths. Valid Unicode/CRLF preserved exactly; shared encoding failure has bounded code.                                                                             |
| P1             | `packages/sumistore/src/purchase.ts:317`                                      | Shared SupplierHttpError collapsed to timeout, losing status/circuit/size category.                                     | Preserve bounded category/status without leaking provider strings. Regression PASS.                                                                                                                                                         |
| P1             | `packages/payments/src/index.ts:292`                                          | Checkout transaction had no structured SQLSTATE diagnostic.                                                             | `payment.database.failed` logs safe SQLSTATE/correlation/numeric counters; no SQL/error body. Rollback cannot mask original failure. Injected allocator 42883 rolls back order and calls payOS zero times.                                  |
| P1             | `apps/api/src/admin-read-routes.ts:75`                                        | ADMIN_READ_FAILED discarded SQLSTATE; fail-before log probe failed.                                                     | Structured request/route/SQLSTATE diagnostic; generic client error retained. Actual pino-log regression PASS. Persistent DB drift remains unresolved operational gate.                                                                      |
| P1             | `supabase/migrations/0036_payos_crypto_schema_resolution.sql:1`               | 0034 unqualified gen_random_bytes reproduces 42883 when extension schema is absent from search_path.                    | Append-only 0036 resolves installed pgcrypto namespace, preserves invoker security/merchant binding/advisory lock/uniqueness and caps entropy attempts at 32. 1,000 codes PASS with application-only path. Not applied persistently.        |
| P1 operational | Configured DB drift                                                           | Read-only ledger/columns/function/repository probes establish missing migrations.                                       | Diagnosed, not migrated; no legacy-query or alternate-DB fallback introduced.                                                                                                                                                               |
| P2             | Catalog/Admin projection scaling                                              | Local benchmark: detail/snapshot return 528 DB rows for 527 products; Admin projection reads 461,844 bytes/action.      | Recorded follow-up, no verified live bottleneck or before/after speed claim; no speculative query/index rewrite.                                                                                                                            |

Historical JSON and missing-key fixes predate this audit: [JSON incident](../P08/06_JSON_DELIVERY_INCIDENT.md), [normalization](../P08/07_PRODUCT_FORMAT_NORMALIZATION.md). Their sends/recovery are historical evidence, not actions performed here.

## Happy path

```mermaid
sequenceDiagram
  participant U as Original private user
  participant B as grammY Bot
  participant E as PaymentEngine/API
  participant D as PostgreSQL
  participant P as payOS
  participant W as Worker
  participant S as Partner v1
  participant T as Telegram
  U->>B: detail → qty → q:token:revision:pay
  B->>E: product token, server owner, quantity, dedupe key
  E->>D: TX snapshot order, payment, intent, reserve code
  E->>P: POST create link outside TX
  E->>D: TX persist link and QR
  B->>T: sendPhoto persisted QR
  P->>E: POST /webhooks/payos signed receipt
  E->>D: durable inbox, TX verify bindings, PAID, one PURCHASE job
  W->>D: TX receipt/owner checks, lease, STARTED purchase
  W->>S: one POST, stable po_orderId partner_ref
  S-->>W: 200 data or 201 order, complete matching items
  W->>D: separate TX encrypted evidence escrow
  W->>D: TX planner, fingerprint claims, encrypted fulfillment and parts
  W->>D: TX claim part, STARTED delivery attempt
  W->>T: protected private message/document
  T-->>W: original private chat, positive message_id
  W->>D: TX mark SENT; repeat remaining parts
  W->>D: all parts SENT → DELIVERED
  U->>B: /orders / ordercheck
  B->>D: owner history, no purchase
```

## Failure and recovery

```mermaid
sequenceDiagram
  participant E as PaymentEngine
  participant W as Worker
  participant D as PostgreSQL
  participant X as External API
  participant O as Authorized operator
  E->>X: payOS create
  X-->>E: timeout / ambiguous 231
  E->>D: CREATE_UNKNOWN / PAYMENT_REVIEW, same intent/code
  Note over E,X: bounded signed lookup; replacement requires terminal collision proof
  W->>D: commit STARTED supplier attempt and lease
  W->>X: supplier POST once
  alt no response or crash before escrow commit
    W->>D: expired lease → RECONCILING, recovery notice
    Note over W,X: no verified Partner lookup guarantee; no second POST
  else evidence escrowed but packaging/save failed
    W->>D: encrypted evidence, RECONCILING
    O->>W: order-specific recovery preview
    W->>D: verify receipt, owner, AAD, format, count, fingerprints
    W-->>O: eligible plan, supplierPosts=0
    O->>W: approved execute
    W->>D: fulfillment and DELIVERY job, current key
  end
  W->>X: Telegram part
  alt explicit not-sent 429
    W->>D: bounded retry same pending part
  else timeout or crash after send
    W->>D: SEND_UNKNOWN / DELIVERY_UNCERTAIN
    O->>D: verify recipient/message before resend decision
  else positive private ACK
    W->>D: SENT; DELIVERED only when complete
  end
```

## Stage ledger

References are from the final audited working tree. All runtime DB selection uses `DATABASE_URL` only.

| Stage / handler and source                                                                                                        | Input → output; durable tables                                                                                                                        | External effects, state, retry and ownership                                                                                                                                                                                                                                                |
| --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Catalog: `packages/sumistore/src/schema.ts`, `packages/catalog/src/sync.ts`                                                       | Strict Partner SKU/VND/active/stock → `categories`, `supplier_products`, `store_products`                                                             | GET only. Visibility, margin, cost-review and stale/stock policies reject unsafe sale. Actual supplier product ID is the SKU; no unsupported variant fields invented.                                                                                                                       |
| Bot: `apps/bot/src/bot.ts:71`, `:520`, `:563`                                                                                     | Commands start/products/orders/support/help and aliases; cats/list/detail/qty/q/payqr/paycheck/paycancel/ordercheck/ordercancel → server repositories | Private user, grammar, update dedupe/rate limit; `telegram_updates`, quantity token/revision and navigation sessions reject replay/stale choice. Callback never supplies price or arbitrary recipient.                                                                                      |
| Checkout: `packages/payments/src/index.ts:402`                                                                                    | Token, quantity, owner, idempotency → immutable supplier/price/cost/title/owner snapshots; `orders`, `payments`, `payment_intents`                    | Stock preflight at :428 wired by runtime. TX locks state; VND math uses safe integer bounds. Allocator :547 binds merchant/mode. No provider network inside order TX.                                                                                                                       |
| payOS create/reconcile: same file :547, :852; `packages/payos/src/p04.ts:547`                                                     | Code/amount/description/expiry → persisted link ID, QR and URL                                                                                        | SDK signature/bindings; timeout configured 1–15s and create/cancel retries forced to zero. 231/timeout remains unknown and reconciles same intent. Proven historical terminal collision allows at most three attempts; unknown replacement never opens another. QR resend uses stored data. |
| Webhook: `apps/api/src/server.ts:314`, PaymentEngine :1454                                                                        | Signed SDK receipt → inbox/events/receipt/one PURCHASE job                                                                                            | Merchant, code, link, exact amount/currency/reference/expiry/current intent validated. Inbox survives downstream failure. Browser return or GET PAID alone cannot mark PAID.                                                                                                                |
| Purchase claim: `packages/fulfillment/src/index.ts:278`                                                                           | Job → `supplier_purchases`, `purchase_attempts`, stable partner_ref                                                                                   | Receipt/owner/refund eligibility rechecked under TX; lease/CAS and unique order fence concurrency. STARTED commits before I/O.                                                                                                                                                              |
| Supplier: `packages/sumistore/src/index.ts:247`, `purchase.ts:187`                                                                | Strict request → 200/201 envelope → canonical exact `string[]`                                                                                        | One POST, default 10s timeout, shared body ≤262,144 bytes, redirects refused. Identity/amount/count/duplicates checked. GET retry separate and bounded. Partner async polling unverified.                                                                                                   |
| Escrow/store: `packages/fulfillment/src/index.ts:446`                                                                             | Result → encrypted evidence, HMAC claims, `fulfillments`, delivery parts                                                                              | Separate escrow TX precedes packaging/final save. AES-GCM AAD orderId:owner, explicit key version. Unknown/partial/unsafe result stays RECONCILING; no delivered success.                                                                                                                   |
| Delivery: same file :626, :720; `packages/fulfillment/src/delivery.ts:167`                                                        | Owner-bound part → protected message/document, durable message ID                                                                                     | Per-part lease and STARTED before send; 10s deadline. P08 message/TXT/JSON per item; ZIP_V1 info+generated ZIP from snapshot. Original positive private chat and positive message ID required. Known-not-sent retry default max 3 (config 1–5); uncertain result stops.                     |
| Recovery: same file :906, :1114                                                                                                   | Expired lease/evidence → review, notice or eligible delivery-only work                                                                                | Never automatic supplier POST retry. Canonical requires internal marker or historical internal packaging-error reason. Retained key, original AAD, all-key fences and owner receipt required. Preview read-only; actor recorded on execute.                                                 |
| History/access/Admin: `apps/bot/src/bot.ts:430`, `packages/customer/src/order-access.ts`, `apps/api/src/admin-read-routes.ts:110` | Owner history/access and restricted Admin DTOs → status/support actions                                                                               | History does not buy again. Operator retryDelivery queues delivery only under eligibility guards; automatic customer resend is not inferred. Admin omits secrets, separates TEST/LIVE and diagnoses SQLSTATE.                                                                               |

## Correlation, storage and practical limits

Bot update trace joins checkout/Telegram phases; API request ID joins webhook/SQLSTATE; worker job ID joins DB/supplier counters. Durable order, intent, purchase attempt and job relations connect these asynchronous traces. There is no claim that one request ID spans the complete lifetime. Logs retain bounded reason/business codes and numeric timing, never product payload/QR/credentials/SQL.

Canonical bundle stays `string[]` because verified Partner goods are text credentials. JSON text remains unchanged; structured credentials become email/password/optional 2FA with redundant raw/key consistency checks. Native objects/arrays/file fields are not silently stringified. Telegram-generated TXT/JSON/ZIP is presentation, not proof that the supplier supports binary attachments. See [format matrix](SUPPLIER_FULFILLMENT_FORMAT_MATRIX.md).

There is no automatic TTL/purge policy for encrypted evidence/fulfillments; current retention is indefinite. Restrict DB/key access, retain keys while referenced, and approve retention/backfill separately. Timeout or invalid wire encoding cannot yield a complete recoverable payload; manual supplier reconciliation may be necessary.

A crash after supplier purchase but before escrow commit cannot be made exactly-once without supplier idempotency/lookup guarantees. The code stops for review instead of buying again. Telegram also has no idempotent send: uncertain ACK remains SEND_UNKNOWN. See [runbook](../runbooks/PURCHASE_FULFILLMENT_RECOVERY.md).
