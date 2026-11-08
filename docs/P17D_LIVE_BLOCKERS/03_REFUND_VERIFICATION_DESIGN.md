# Refund verification design

The authoritative payment path is the signed payOS webhook projection in `packages/customer/src/refund-request.ts` (`verifiedCapturedPaymentSql`). It binds order, intent, payment, signed inbox event, event hash, amount, currency, link and provider reference. A customer request creates a `refund_requests` row and notification only.

The default API wiring is intentionally fail closed:

```text
apps/api/src/index.ts -> new OrderResolutionService(catalog.pool)
                         (no TrustedRefundVerifier)
POST /admin/order-resolutions/:id/REFUNDED -> REFUND_NOT_VERIFIED (422)
```

Owner text, evidence reference, SHA-256-shaped hash, screenshot, or `verified:true` is not independent proof. `TrustedRefundVerifier` is test-injected only and must return matching VND amount, reference, hash, bounded actor and valid timestamp. The service performs external verification outside SQL, then locks the order and now re-reads the signed capture and evidence fields before the CAS update. A concurrent capture change, revision conflict, delivery, active dispatch, mismatch or verifier error fails closed.

payOS documents payment-link GET/cancel and a separate payout API (`GET /v1/payouts`, `GET /v1/payouts/{payoutId}`) with payout transaction/approval states. See [payOS API](https://payos.vn/docs/api/) and [signature documentation](https://payos.vn/docs/tich-hop-webhook/kiem-tra-du-lieu-voi-signature/). Documentation does not establish this merchant's payout entitlement, original-payment binding, refund transaction, or bank-side settlement record. No payout mutation was called.

Safe manual procedure: keep `REFUND_PENDING_CONFIRMATION`, attach only a redacted operator reference/hash, obtain an independent merchant/bank record, configure a reviewed verifier adapter, re-run the pending revision with final lock checks, and retain the audit event. Until then, never announce `REFUNDED`.

## Limits that block adapter activation

Actual config inspection emitted key names only: `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY`, webhook/base URL and timeout/retry settings. There is no payout/refund verifier factory or payout channel configuration in the source schema, and no authenticated merchant payout permission check was performed. Existing payment credentials do not establish payout entitlement.

The internal verifier seam currently carries order ID, amount/currency and operator reference/hash. Its returned timestamp is checked for validity, not a settlement freshness SLA. It does not itself store a provider refund transaction ID, recipient-account binding or a global consumed-evidence uniqueness record. Those are **UNVERIFIED/BLOCKED acceptance requirements before any real adapter may be wired**, not properties proven by the happy fixture test. Future adapter design must add reviewed immutable correlation, a terminal-settlement policy, freshness limit and a DB uniqueness guard for provider/transaction identity. No speculative financial schema or weak manual attestation was introduced here.

Isolated security proof includes: null/amount/currency/reference/hash/actor/timestamp mismatches; corrupt signed capture after preflight; two Owners finalizing the same revision (one audit event); replay rejection; refund-first preventing supplier POST; active delivery blocking pending refund while ZIP ACK is held; delivered order denial; overdue projection excluding delivered/refunded. Wrong bank account, cross-order reuse of an actual payout, and stale provider settlement remain BLOCKED until a reviewed adapter can independently observe them. Default runtime rejects finalization regardless of supplied text.
