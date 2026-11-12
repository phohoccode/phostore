# Refund Admin Action Contract

All endpoints require an authenticated Admin session. Reads are available to admin/owner; mutations require `owner`, same-origin Origin and the existing session-bound CSRF header. Every response is `{data,requestId}` and every mutation uses the integer `revision` for optimistic concurrency.

## Official routes

- `GET /admin/order-resolutions/:orderId` returns the redacted resolution DTO. `refundActions` is server calculated; clients must not infer eligibility from labels.
- `POST /admin/order-resolutions/:orderId/REVIEW` `{revision}` claims a `REQUESTED` case.
- Legacy `POST /admin/order-resolutions/:orderId/PENDING_CONFIRMATION` `{revision,reference,hash}` preserves the existing pending-external-refund semantics. It freezes the refund reference/hash and sets `orders.refund_state=REFUND_PENDING`, fencing subsequent worker dispatch. It is not an approval-to-pay API or an instruction to initiate a bank transfer.
- `POST /admin/order-resolutions/:orderId/RECONCILE` `{revision,reason,reference,hash}` records a read-only reconciliation observation. `reference` is an operator reference and `hash` is a SHA-256 fingerprint; neither proves a supplier refund or status. The repository has no verified supplier lookup adapter, so this action never calls the supplier or re-posts a purchase.
- `POST /admin/order-resolutions/:orderId/RECORD_MANUAL_REFUND` `{revision,amountVnd,method:'BANK_TRANSFER',transferredAt,reference,hash,reason,confirmedTransferred:true}` records a manual transfer as `PENDING_CONFIRMATION`. The amount must exactly equal the verified capture. It does not set `REFUNDED`.
- `POST /admin/order-resolutions/:orderId/REFUNDED` `{revision}` only succeeds when an independently trusted verifier is configured and confirms the exact order, VND amount, reference, hash and timestamp. The default runtime intentionally returns `REFUND_NOT_VERIFIED`.
- `POST /admin/order-resolutions/:orderId/REJECTED` `{revision,reason}` requires a concrete reason and writes it to the immutable audit history.

`PENDING_CONFIRMATION` is a pending external outcome, not a customer-facing success claim. The terminal `REFUNDED` transition is guarded by provider evidence and a fresh row lock. Payment remains `PAID` as historical capture evidence. Supplier ambiguity (`PURCHASING`, `RECONCILING`, a non-failed purchase or escrow evidence) blocks refund recording with `REFUND_SUPPLIER_UNCERTAIN`; delivery sent/uncertain and active worker jobs block with a delivery conflict.

The DTO includes `nextStep`, redacted supplier/payment/delivery state, `refundEvidence.providerVerificationAvailable`, and an action matrix containing `enabled`, `reason`, `requiredFields`, and `requiresConfirmation`. Error responses include `REFUND_REASON_REQUIRED`, `REFUND_MANUAL_EVIDENCE_REQUIRED`, `REFUND_REFERENCE_ALREADY_USED`, `REFUND_SUPPLIER_UNCERTAIN`, `REFUND_PROVIDER_UNVERIFIED`, `REFUND_TRANSITION_CONFLICT`, `REVISION_CONFLICT`, and `REFUND_DELIVERY_CONFLICT`.

Status notifications use the existing deduplicated recovery outbox and target the owner snapshot only. `REQUESTED`, `REVIEW`, `PENDING_CONFIRMATION`, `REJECTED`, and verified `REFUNDED` each have a distinct event; uncertain Telegram sends remain `UNKNOWN` and are not looped indefinitely.

## Per-role and state matrix

| State and evidence | Owner actions | Admin/read-only role |
| --- | --- | --- |
| REQUESTED, paid/undelivered | REVIEW, REJECTED with reason | All refund mutations disabled, `OWNER_REQUIRED` |
| REVIEW, supplier outcome ambiguous or goods/escrow exist | RECONCILE, REJECTED with supported reason; refund record blocked | Same read-only behavior |
| REVIEW, verified capture/no goods/no active or uncertain delivery | RECONCILE, RECORD_MANUAL_REFUND, legacy PENDING_CONFIRMATION, REJECTED | Same read-only behavior |
| PENDING_CONFIRMATION, no full manual record yet | RECORD_MANUAL_REFUND once, with the **same** frozen reference/hash; REFUNDED only if trusted verifier is available | Same read-only behavior |
| PENDING_CONFIRMATION, full manual record already exists | Trusted verification only; no evidence replacement or rejection | Same read-only behavior |
| REFUNDED, REJECTED, delivered or not PAID | History only | History only |

`refundActions` is separate from the existing fulfillment `allowedActions`; no existing fulfillment DTO is redefined. Each action includes `revision` in `requiredFields`. A revision is a single-use compare-and-swap token: a replay returns 409 and does not generate a second event/transfer record. The server client never automatically retries these mutations. There is no arbitrary money-moving request or client-supplied owner/recipient field.

`reason` for REJECTED is customer-facing plain text (3–500 characters) and is sent in the owner notification; do not place internal notes or credentials there. RECONCILE/manual notes appear only in the Admin timeline. Only redacted references and SHA-256 fingerprints should be entered. `transferredAt` is an ISO UTC timestamp; future timestamps, partial/over-capture amounts, unknown methods and missing explicit confirmation are rejected. Partial refunds are unsupported.

For an already pending legacy case, manual details can be appended once, without replacing its reference/hash. The unique reference index compares trimmed, lowercase references globally. A duplicate across two orders returns 409 `REFUND_REFERENCE_ALREADY_USED` and rolls back both the attempted request update and its order/outbox writes.

The public route is exposed through `POST /api/admin/order-resolutions/:id/:action` by the existing Next BFF. The BFF validates the session, Origin, CSRF, JSON content type and allowlisted fields, then the API validates fields per action. Read and mutation responses remain `no-store`; no bearer token reaches browser storage. The canonical errors are `REFUND_NOT_VERIFIED` on a finalization request without a verifier and `REFUND_PROVIDER_UNVERIFIED` in the disabled capability's `reason`.

## Current capability limits

RECONCILE appends an observation, frozen DB-state snapshot and actor/timestamp; it never certifies supplier settlement or changes purchase/delivery state. Inspect the existing authenticated `GET /admin/fulfillment/:orderId` timeline and payment detail, obtain redacted supplier/bank records, and escalate an unresolved transaction to the operator. No provider lookup or status override is fabricated. There is no automatic approval/payout endpoint, and the manual recorder is bookkeeping, not an independent bank verifier. Production closure remains blocked until a reviewed provider/bank evidence adapter proves recipient binding, terminal settlement, freshness and transaction non-reuse. Existing payment credentials do not prove payout capability.
