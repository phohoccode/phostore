# P05 admin fulfillment contract — Codex to Gemini

Backend is TEST-only; commercial sales remain NO_GO / PLATFORM_COMPLIANCE_BLOCKED. `apps/admin/**` belongs to Gemini. No admin UI was changed or built by Codex. Use `@sumistore/contracts` fulfillment types. There is no native provider sandbox or live-delivery claim.

## Authentication and routes

All routes inherit P02 verified Supabase bearer access token plus active local `admin_users` OWNER/ADMIN membership. Missing/invalid/member-denied tokens return 401 `{error:'admin_auth_required',requestId}`. Spoofed role/subject headers are ignored. No service-role key may reach the browser. Successful GETs return `{data:DTO,requestId}` and Cache-Control:no-store. No CORS relaxation.

| Method | Path | Inputs | Data |
|---|---|---|---|
| GET | `/admin/fulfillment` | page=1, limit=25 (1–100), optional status | `FulfillmentPage` |
| GET | `/admin/fulfillment/:id` | internal order UUID, not supplier purchase UUID | `FulfillmentDetail` |
| GET | `/admin/fulfillment/reconciliation` | page, limit | attention-only page |
| GET | `/admin/fulfillment/health` | none | `FulfillmentHealth` |
| GET | `/admin/fulfillment/metrics` | none | `FulfillmentMetrics` |

These routes exist when the backend has an explicit loopback database. No remote schema is auto-migrated. No force-paid, retry-purchase, refund, decrypt, acknowledge or delivery retry mutation exists. POST/PATCH/DELETE return 404, including requests with stale versions; there is no optimistic mutation to fake in the UI.

## DTOs

`FulfillmentStatus`: NOT_STARTED, QUEUED, PURCHASING, RECONCILING, PURCHASE_FAILED, READY_TO_DELIVER, DELIVERING, DELIVERED, DELIVERY_FAILED, DELIVERY_UNCERTAIN.

`FulfillmentView` contains orderId, publicCode, productTitle, quantity, paymentStatus, purchaseStatus, safeReasonCode, supplierOrderRefRedacted, createdAt, updatedAt, purchaseAttemptCount, deliveryAttemptCount, needsAttention, mode. mode is always TEST. The redacted supplier reference is a 16-character SHA-256 prefix, never the raw supplier order code; null means no confirmed purchase. safeReasonCode is null without a recorded exception. IDs are admin-only internal order UUIDs; they are not authorization.

`FulfillmentPage`: `{items:FulfillmentView[],page,limit,total}`; list sorted by createdAt DESC/id, page 1–100000. Unknown filters or statuses return 400. Empty data returns zero/empty, no demo fallback.

`FulfillmentDetail` adds `secretsRedacted:true` and at most 100 timeline events. `FulfillmentEvent`: id, kind, previousState, nextState, reasonCode, referenceHash, createdAt. States/reason/hash can be null. Timeline combines safe payment, purchase and delivery events. No credentials, ciphertext, IV, auth tag, crypto key version, source IDs/cost/balance, raw provider error, Telegram ID, request body, partner_ref, raw response, or transport payload appears in any DTO.

`FulfillmentHealth`: mode DISABLED/TEST, livePurchaseEnabled:false, purchaseQueued, purchaseReconciling, deliveryQueued, deliveryUncertain, lastEventAt (ISO or null). API read mode is DISABLED: no worker liveness is invented. Counts describe persisted work, not an observed process heartbeat. `FulfillmentMetrics`: mode TEST, purchasedCount, deliveredCount, reviewCount, deliveryFailureCount; no revenue/cost totals.

`purchaseQueued`/`deliveryQueued` count durable `worker_jobs` in QUEUED state for TEST orders, including delayed retries, excluding RUNNING/completed/permanently failed jobs. `purchaseReconciling` counts supplier purchases in RECONCILING; `deliveryUncertain` counts uncertain order deliveries. A failed delivery is not queued unless there is an actual queued retry. Existing PAID jobs without explicit synthetic authorization remain blocked even when counted as waiting work.

Exceptions include ineligible/unverified payment, product guards changed, ambiguous purchase, missing/partial/mismatched response, cost mismatch, lease loss, blocked user, rate limit exhaustion and uncertain send. Invalid payment signatures are rejected by P04 rather than creating a fulfillment case. The reconciliation page includes RECONCILING, PURCHASE_FAILED, DELIVERY_FAILED and DELIVERY_UNCERTAIN. No button may blindly repeat a supplier purchase or uncertain secret delivery.

Domain errors: 400 INVALID_QUERY/INVALID_ID, 404 FULFILLMENT_NOT_FOUND, 500 FULFILLMENT_INTERNAL_ERROR, envelope `{error:{code},requestId}`. Auth retains its existing P02 envelope.

## Mapping from P04

| P04 payment | P05 mapping |
|---|---|
| PaymentView.publicCode/title/quantity | publicCode/productTitle/quantity |
| payment list id | payment intent UUID; do not use as P05 orderId |
| PAID | only paymentStatus; does not imply PURCHASED or DELIVERED |
| purchaseBlocked | live purchase still blocked; isolated synthetic workflow can be tested |
| policy PLATFORM_COMPLIANCE_BLOCKED | keep channel commercial blocker visible |
| TEST paidAmountVnd | TEST payment aggregate; never real revenue |
| PAYMENT_REVIEW | blocks eligibility; P05 stays NOT_STARTED with safe case reason |

Deterministic QA/demo will seed an isolated fake paid order through the SDK-signed P04 webhook, run a fake purchase, inspect encrypted storage and intercept private delivery. No real credentials or vendor funds are consumed. Frontend transport wiring and visual QA remain Gemini-owned.
