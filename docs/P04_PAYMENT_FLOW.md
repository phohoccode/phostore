# P04 payment flow

P04 implements the selected Telegram QR experience as a **TEST-only technical flow**. The commercial use of a third-party payOS QR for Telegram digital goods is `PLATFORM_COMPLIANCE_BLOCKED` by the Telegram Stars policy. No live payment or fulfillment is enabled.

## Customer path

`/start` → catalog → approved product preview → **Mua ngay · TEST QR** → immutable order and payment intent → TEST QR PNG in the same private chat. The caption shows the public order code, approved title snapshot, VND amount, expiry and translated state. It explicitly says not to transfer money. The callback carries an opaque HMAC product token and a short nonce; it never carries an internal order UUID or provider secret.

The **Kiểm tra thanh toán** callback performs a bounded provider GET and accepts a state only after the backend verifies the provider response and commits its inbox event. A callback cannot mark an order paid. **Hủy** first reconciles remote state and only then requests cancellation. A paid state wins races with cancellation. Expiry does not overwrite `PAID`.

After a verified matching `PAID` event, one durable `PURCHASE` job is inserted with `P05_BLOCKED` and `livePurchaseEnabled:false`. The worker does not call the supplier in P04. Notifications are an outbox and are scoped to the allowlisted Telegram owner.

## Provider and failure behavior

`@payos/node` 2.0.5 is used behind `SdkQrTestAdapter`, whose transport is explicitly injected and pointed at `https://example.invalid`. `SyntheticQrProvider` is a separate explicit bot test provider; it is never selected as a fallback after an integration error. A create timeout remains `CREATE_UNKNOWN`; another click does not POST a second link. Reconciliation GET can repair a missed webhook.

The durable inbox projection stores only the verified order code, link ID, transaction reference, amount, currency and status, with a hashed event key. The append-only audit and admin DTO contain a reference hash. Unknown order codes are audited without creating an order. Wrong currency, link, amount, reused reference, late payment, or provider review enters `PAYMENT_REVIEW`.

## Operational boundaries

`PAYMENT_RUNTIME_MODE` and `PURCHASE_RUNTIME_MODE` default to `disabled`. TEST QR is accepted only in a private chat, for the numeric allowlist, with a loopback database. Production rejects synthetic QR configuration. Website LIVE checkout requires a configured payOS merchant and HTTPS return/webhook endpoints. No webhook registration, refund, supplier POST, deployment, or real Telegram send was run for P04.
