# P04.1 Go-Live Blockers

The backend path is implemented and testable with fakes, but production live
purchase is still blocked until all of the following are verified separately:

1. **CanBoSo purchase contract:** obtain approved evidence for every supported
   product type, especially the Business Slot price for each allowed month.
   Until then `slot_chatgpt_business` and any `slotMonths` variant fail closed
   with `CANBOSO_VARIANT_PRICE_UNVERIFIED`.
2. **Supplier credentials:** rotate any previously exposed key, provision the
   server-side keyring, and verify that redaction is active. Do not put keys in
   browser code, commits, or logs.
3. **Staging migration:** apply and verify migration 0051 on an isolated
   staging PostgreSQL database, including trigger, native offer binding, stock
   reservation, encryption-key availability, and rollback rehearsal.
4. **Manual reconciliation and delivery:** prove an authenticated supplier
   handoff for orders that return `paid`/`processing` or lose the response.
   Supplier status alone must never mint a PhoStore entitlement or ZIP.
5. **Operational approval:** review rate limits, alerts, lease recovery,
   duplicate-purchase handling, payOS webhook reconciliation, and an approved
   canary plan with `CANBOSO_PURCHASE_ENABLED` and payment runtime controls
   changed only by the operator.
6. **Browser release QA:** run the checkout/product/order flows against a
   staging API and verify owner-only download behavior, CSRF/Origin checks,
   and no duplicate requests.

No blocker is bypassed in this change. No live POST, live payment, deployment,
or remote migration was performed.
