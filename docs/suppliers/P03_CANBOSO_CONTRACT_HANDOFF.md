# P03 CanBoSo contract handoff

P02.1 makes the read and mock contract explicit. P03 development may start against these types, but live purchase remains disabled.

## Normalized contract

- Products: SupplierOfferSnapshot keeps source productType, decimal price.amount/currency, safe stock state and purchase requirement metadata. Unknown type means unsupported purchase.
- Balance: SupplierWallet.money is the active wallet amount; balanceVnd, balanceUsd, usdtBalance and usdRate remain separate strings. No conversion or aggregation.
- Orders: SupplierOrderMetadata is supplier history only. Exact lookup is by orderCode; absence of history is not evidence that a timed-out purchase did not happen.
- Purchase fixture outcome: supplierPurchaseAccepted, status, fulfillmentStatus, payment summary and deliverableHandoff. delivery is always null in the normalized result.

## P03 blockers

1. No live evidence for idempotency retention, same-key conflict behavior, or lookup by Idempotency-Key.
2. Orders return no credentials. paid/manual fulfillment and later completed cannot authorize a PhoStore ZIP/account delivery without a separately authenticated handoff.
3. Full product type/status list, USD/USDT semantics and delivery variants remain documented-only. Unknown values must remain unsupported.
4. A timeout or 409/503 is an unknown purchase outcome; P03 must reconcile using a proven supplier order lookup or operator workflow and must not mint a new key or retry blindly.

Before enabling any POST, add a dedicated purchase provider, durable supplier/key/fingerprint orchestration, encrypted credential ingestion, kill switch, alerting and a separately approved live test plan.
