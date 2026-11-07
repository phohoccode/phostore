# P17 Admin Order Resolution Contract

All routes are under authenticated `/admin` and return `{data,requestId}` or `{error:{code},requestId}`. Reads require an authenticated admin; mutations require `owner` and the existing BFF CSRF/session boundary.

- `GET /admin/order-resolutions?status=&page=&limit=&overdue=true`: PAID resolution list, zero-safe paging; `overdue=true` restricts to PAID, undelivered, non-refunded cases past the 24-hour review target.
- `GET /admin/order-resolutions/:id`: redacted resolution detail.
- `POST /admin/order-resolutions/:id/REVIEW` with `{revision}`: move request to review using optimistic concurrency.
- `POST /admin/order-resolutions/:id/PENDING_CONFIRMATION` with `{revision, reference, hash}`: only from REVIEW; both evidence fields are required and remain unverified metadata. Unknown purchase/delivery outcomes and active dispatch block this action.
- `POST /admin/order-resolutions/:id/REFUNDED` invokes the configured trusted provider/bank verifier outside the SQL transaction, then commits only after a fresh revision/row-lock check. The default wiring has no verifier and returns `REFUND_NOT_VERIFIED`.
- `POST /admin/order-resolutions/:id/REJECTED` with `{revision}`: reject a REQUESTED or REVIEW request. Pending external refunds cannot be rejected or reset by this endpoint.

DTO includes order/payment/purchase/fulfillment/refund/resolution states, captured VND amount, request status, `canRequestRefund`, `canReview`, `canRecordRefund`, and `needsAttention`, `revision`, and a redacted action timeline. Unknown supplier/provider data stays unknown; no UI may infer `REFUNDED` from a reference string.

`canVerifyRefund` is true only for a pending confirmation when a trusted verifier is wired; it remains false in the default deployment. REVIEW is permitted only from REQUESTED. Invalid transitions return 409 `REFUND_TRANSITION_CONFLICT`; missing pending evidence returns 422 `REFUND_EVIDENCE_REQUIRED`; supplying only one of reference/hash returns 422 `EVIDENCE_PAIR_REQUIRED`.

The existing P10 authenticated detail also returns `resolutionState`, `refundStatus` (null when absent), `refundConsiderationAmountVnd` (verified captured amount or null), and `canRequestRefund`. Session/grant and Telegram ownership checks remain mandatory. This projection does not add a website mutation or change its UI.

Telegram status screens expose only the owner-bound callbacks `ordercheck:SS...`, `refundrequest:SS...`, and `orderopen:SS...` (all within the 64-byte callback limit). `orderopen` obtains the short-lived P10 link through the authenticated repository and validates it before displaying a native URL/copy action; it never accepts an order UUID or client-supplied link.

When a verified captured amount exists, the Bot keeps showing `refundConsiderationAmountVnd` after a request is created and while it is under review/pending confirmation. This is explicitly an amount under consideration, not a refund promise.

Detail/list also expose `lastUpdatedAt`, `recoveryNotice` (latest-created notice with event/state and latest known created/dispatch/sent timestamp), `supplierEvidenceRedacted` (state and attempt count only, or null), `stockFreshness` (availability status/check time/source without supplier IDs), and `canRetryDelivery`. Retry capability mirrors the existing P08 safe retry prerequisites: PAID, purchased, DELIVERY_FAILED, no refund, failed P08_LIVE delivery job, pending parts, no sending/unknown parts or uncertain attempts. The existing retry endpoint must recheck eligibility when invoked; a read capability is not authorization.

`slaDueAt` is a bounded 24-hour review target from order creation for PAID-undelivered orders, and `slaOverdue` is a read-only attention signal. Owners can use `overdue=true` as the bounded review queue. No automatic refund, supplier call, reminder send, or state closure is triggered by the SLA fields.

`amountVnd` is the order server snapshot. `capturedAmountVnd`/`capturedCurrency` come from the latest payment record that also satisfies the signed webhook audit, exact amount/currency/link/order/reference checks; they may be null for malformed or unverified historical data. Customer refund eligibility and the Telegram "estimated amount under review" both require this verified capture projection. The request mutation repeats the same checks under the order lock before creating a refund request.

Example detail (redacted):

```json
{
  "data": {
    "publicCode": "SSABC123", "amountVnd": 25000, "capturedAmountVnd": 25000, "capturedCurrency": "VND",
    "paymentState": "PAID", "purchaseState": "RECONCILING", "fulfillmentState": "NOT_READY",
    "resolutionState": "REFUND_REQUESTED", "refundRequest": {"status": "REQUESTED", "amountVnd": 25000},
    "canRequestRefund": false, "canReview": true, "canRecordRefund": false, "canVerifyRefund": false,
    "canRetryDelivery": false, "stockFreshness": null, "timeline": [], "revision": 1
  }, "requestId": "req_example"
}
```

Loading uses the existing Admin BFF request boundary; empty list returns `items: []`, `total: 0`, and the requested page metadata. `401` means no valid session, `403` means insufficient role/CSRF, `404` means an unknown order, `409` means stale revision or an unsafe state transition, and `422` means malformed body/evidence or unverified refund. Responses never include raw SQL/provider errors, Telegram IDs, owner IDs, supplier IDs, credentials, or encrypted payloads.
