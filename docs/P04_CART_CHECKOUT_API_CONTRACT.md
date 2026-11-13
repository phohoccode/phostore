# P04 Cart & Checkout API contract

Status: implemented in Fastify API V1. Responses use `{ data, requestId }`; errors use `{ error: { code }, requestId }` where the route has a stable business error. Prices are integer VND.

Production website calls require a verified Supabase bearer session configured through `verifyCustomer`. The verifier resolves the bearer subject to `customer_identities` and `customers.id`. The browser never supplies `customerId`. Existing test/legacy deployments without a verifier retain opaque-token compatibility for `/checkout`.

## Routes

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| POST | `/checkout/quote` | verified customer | Revalidate one or more cart lines and return a server quote. |
| POST | `/checkout` | verified customer in production | Create/reuse one Website payment intent and payOS link. |
| GET | `/checkout/:token` | verified customer in production | Read the payment view for the owning customer only. |
| POST | `/webhooks/payos` | payOS signed webhook | Existing single webhook owner; not a second Website webhook. |
| GET | `/customer/orders` | verified customer | Existing P02 unified history, including `WEBSITE`. |
| GET | `/customer/orders/:id` | verified customer | Existing ownership-scoped detail. |

`/checkout` accepts either the new canonical form or the compatibility form:

    {
      "productId": "product-00000000-0000-4000-8000-000000000001",
      "idempotencyKey": "cart-submit-01",
      "quantity": 2
    }

`productId` may omit the `product-` prefix. The compatibility form uses `productToken` plus `checkoutKey`. Exactly one product reference and one key are required. Unknown fields, strings for quantity, fractional/negative quantities and quantities above the configured maximum return `400`.

Quote request:

    {
      "items": [
        {"productId": "00000000-0000-4000-8000-000000000001", "quantity": 2}
      ]
    }

The server deduplicates repeated product IDs, rechecks publication/business gates, stock and quantity limits, and returns:

    {
      "data": {
        "currency": "VND",
        "lines": [{
          "productId": "00000000-0000-4000-8000-000000000001",
          "title": "Public title",
          "quantity": 2,
          "unitPriceVnd": 25000,
          "lineTotalVnd": 50000,
          "availableStock": 4,
          "version": 7
        }],
        "totalVnd": 50000,
        "quotedAt": "2026-11-14T00:00:00.000Z",
        "expiresAt": "2026-11-14T00:00:30.000Z",
        "checkoutAllowed": true,
        "checkoutBlockReason": null
      },
      "requestId": "request-id"
    }

A valid multi-line quote is returned for cart display, but `checkoutAllowed=false` and `checkoutBlockReason=MULTI_ITEM_CHECKOUT_UNSUPPORTED`. The create endpoint supports one SKU × quantity only. No client total, unit price, supplier ID/cost, order status or payment amount is accepted.

## Checkout response and payment states

The create response is the existing `PaymentView`: `token`, `publicCode`, `title`, `unitPriceVnd`, `quantity`, `amountVnd`, `expiresAt`, `status`, `mode`, `policy`, optional provider `checkoutUrl`, optional provider `qrPayload`, and `checkoutOutcome`. The API does not manufacture QR data. Provider link/QR values are not logged or exposed in error telemetry.

`idempotencyKey` is scoped to the authenticated Website owner and persisted payment intent. A retry with the same key returns the original logical checkout and does not create another order/payment link. The server freezes `amountVnd` and the order snapshot at creation; later catalog changes do not mutate it.

The browser may poll `GET /checkout/:token` with a modest interval/backoff and stop on `PAID`, `EXPIRED`, `CANCELED`, `PAYMENT_REVIEW` or `FAILED`. A payOS redirect is informational and never confirms payment. Only a verified webhook or existing reconciliation evidence changes the payment state. After `PAID`, the existing idempotent worker job is scheduled once with dedupe key `purchase:<order_id>`.

## Error dictionary

| Code | HTTP | Meaning |
| --- | ---: | --- |
| `CUSTOMER_AUTH_REQUIRED` | 401 | No verified customer session. |
| `CUSTOMER_PERMISSION_DENIED` | 403 | Verifier denied the request. |
| `CUSTOMER_AUTH_UNAVAILABLE` | 503 | Auth provider/configuration unavailable. |
| `INVALID_CART` / `invalid_checkout_request` | 400 | Shape, unknown field or cart-size error. |
| `INVALID_QUANTITY` | 400 | Non-integer or out-of-range quantity. |
| `INVALID_IDEMPOTENCY_KEY` | 400 | Checkout key is outside the bounded format. |
| `PRODUCT_UNAVAILABLE` | 422 | Product is unpublished, stale, deleted or fails a business gate. |
| `QUANTITY_UNAVAILABLE` | 422 | Current stock cannot satisfy the request. |
| `AMOUNT_OUT_OF_RANGE` | 422 | Safe integer VND bound exceeded. |
| `MULTI_ITEM_CHECKOUT_UNSUPPORTED` | 422/business quote flag | Quote contains more than one SKU; do not split payments. |
| `PAYMENT_NOT_FOUND` | 404 | Token is unknown or belongs to another customer. |
| `WEBSITE_CHECKOUT_UNAVAILABLE` | 503 | Website payment runtime is disabled. |

P05 will add website delivery/download eligibility and transport. Until then, UI must distinguish `PAID` from fulfillment/delivery completion and must not show a download action based on payment alone.

