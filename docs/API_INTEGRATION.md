# API integration - verified and unverified

Sources were fetched over HTTPS on 2026-11-02. No POST, payment creation, supplier purchase, refund, or production webhook was called.

## SumiStore Partner API v1

The [official tele-guide](https://sumistore.me/api/tele-guide) lists base `https://sumistore.me`, these endpoints: `GET /api/partner/v1/products`, `GET /api/partner/v1/products/{id}`, `GET /api/partner/v1/categories`, `GET /api/partner/v1/balance`, `POST /api/partner/v1/orders`, and `GET /api/partner/v1/orders`. It shows `X-Partner-API-Key`, a POST body with `product_id`, `quantity`, `partner_ref`, and a sample response containing `order_code`, `partner_ref`, `status`, product, quantity, amount and accounts. The page describes product query parameters `page`, `limit`, `search`, `category_id`, and `in_stock_only=1`, and says Partner v1 does not require HMAC.

The same page documents a different Tele API with `X-Tele-API-ID` and HMAC. Those headers and rules must not be mixed into Partner v1. `partner_ref` idempotency is not proven by the page.

UNVERIFIED: full response schema, pagination envelope and limits, currency/decimal rules, rate limits, 429/5xx and stock/balance classification, order lookup by partner_ref, order retention, refund, resale rights, and the exact white-label sanitization guarantee. P02 must use tolerant Zod parsing and capture redacted response contracts from live GET calls.

## payOS

The [payOS documentation](https://payos.vn/docs/) is reachable and links to [Node SDKs](https://payos.vn/docs/sdks/intro), [payment webhook schema](https://payos.vn/docs/du-lieu-tra-ve/webhook), [signature verification](https://payos.vn/docs/tich-hop-webhook/kiem-tra-du-lieu-voi-signature), the API reference and test environment. The SDK page currently documents `npm install @payos/node`; the npm registry returned version `2.0.5` on 2026-11-02, and the package README requires Node 20+.

The webhook page documents a JSON body with `code`, `desc`, `success`, `data`, and `signature`; sample `data` includes `orderCode`, `amount`, `currency`, `paymentLinkId`, transaction reference and timestamps. The signature page documents HMAC-SHA256 over alphabetically sorted `key=value` fields using the checksum key.

The current SDK README documents `paymentRequests.create()`, `webhooks.confirm(url)`, `webhooks.verify(data)`, `paymentLinkId`, `checkoutUrl`, `qrCode`, `orderCode`, `amount`, `status`, and `expiredAt`; the API reference documents POST `/v2/payment-requests`, GET `/v2/payment-requests/{id}`, POST `/v2/payment-requests/{id}/cancel`, and POST `/confirm-webhook`. Signature creation is HMAC-SHA256 over alphabetically sorted fields with the checksum key. P01 must pin the SDK version and implement fixtures. payOS states it has no separate sandbox: testing runs on its production API, so P00 has no payment runtime; once credentials are supplied, the integration runner may perform live read-only checks. Any live create-payment, purchase, cancel or refund call requires its phase gate. Retry/idempotency guarantees, practical limits, cancellation/refund policy, and account setup remain UNVERIFIED for this project. Never accept a return URL or client button as payment proof.

## Telegram and grammY

[Telegram Bot API](https://core.telegram.org/bots/api) and [digital-goods Stars policy](https://core.telegram.org/bots/payments-stars) are official sources. P00 uses Stars for any direct in-bot digital-goods checkout and marks payOS QR in that channel `COMPLIANCE_BLOCKED`. [grammY](https://grammy.dev/guide/deployment-types) documents both long polling and HTTPS webhooks; version, middleware retry behavior and deployment secret path are P01 decisions.

All API credentials are server-only. GET sync may retry classified transient errors. Supplier POST is once per intent; timeout after POST goes to reconciliation, not blind retry. Logs redact credentials and fulfillment.
