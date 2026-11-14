# P04 audit handoff

## Findings before the fix

1. `apps/admin/src/app/customer/orders/[publicCode]/page.tsx` fetched only the
   order DTO. It had no payment/QR view and its refresh only reloaded order data.
2. `packages/contracts/src/customer.ts` had no payment-attempt contract.
3. `apps/api/src/customer-dashboard.ts` selected only `intent_status`, so the
   customer route could not render an attempt, expiry, or safe QR payload.
4. The existing PaymentEngine already had the authoritative expiry and safe
   `PaymentView` projection, but only callback-token lookups were exposed.

Impact: an owned customer could see a pending order but had no recovery path to
the current payOS QR. Severity was P1 for payment conversion; IDOR baseline was
already protected by `customer_id` ownership predicates.

## Implemented handoff

- Added `PaymentEngine.websiteStatusForCustomerOrder(publicCode, customerId)`.
  It is read-only, invokes existing expiry reconciliation, and cannot create or
  replace a payment attempt.
- Added `CustomerOrderPayment` with redacted fields and explicit capability and
  reason flags.
- Enriched `GET /customer/orders/:id` for WEBSITE orders while preserving the
  existing V1 route, auth, no-store, and error envelopes.
- Added the customer payment card with QR rendering, pending/reconciling/paid/
  expired states, and five-second read polling.
- Legacy one-time-link detail explicitly returns `payment: null`; it does not
  expose a WEBSITE callback token.

## Review checklist

- [ ] Run the test report in `docs/qa/ORDER_QR_RECOVERY_TEST_REPORT.md`.
- [ ] Verify a synthetic pending response contains QR but no `token`.
- [ ] Verify a second customer's code returns 404.
- [ ] Confirm no live payOS create/cancel or production migration was performed.
- [ ] Treat expired-attempt renewal (E4) as policy N/A until a separately
  audited POST renewal flow is approved; GET remains strictly read-only.

