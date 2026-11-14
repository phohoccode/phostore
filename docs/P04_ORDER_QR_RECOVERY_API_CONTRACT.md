# P04 – Customer order QR recovery API contract

## Scope

`GET /customer/orders/:id` remains the single V1 read endpoint for the authenticated
customer order page. The response is `Cache-Control: no-store` and is ownership
scoped by the verified customer identity plus `public_code` (or UUID reference).

The endpoint now returns a nullable `data.payment` projection for website orders.
It is produced from the existing PaymentEngine and never starts a checkout, calls
payOS create, or cancels a payment.

```json
{
  "payment": {
    "attemptId": "uuid",
    "attemptNo": 1,
    "amountVnd": 125000,
    "currency": "VND",
    "status": "PENDING",
    "expiresAt": "2026-11-14T04:00:00.000Z",
    "serverTime": "2026-11-14T03:45:00.000Z",
    "canPay": true,
    "canRefreshQr": true,
    "canCreateNewAttempt": false,
    "reason": "PAYMENT_AVAILABLE",
    "checkoutUrl": "https://payos.example/checkout/redacted",
    "qrPayload": "000201010212...synthetic..."
  }
}
```

`token`, provider response bodies, merchant credentials, bank data, and internal
reconciliation fields are intentionally absent. `qrPayload` and `checkoutUrl`
are present only for the owned current WEBSITE attempt while it is `PENDING`,
non-reconciling, and unexpired.

## State rules

| Provider/order state | `canPay` | `canRefreshQr` | `canCreateNewAttempt` | reason |
| --- | ---: | ---: | ---: | --- |
| `PENDING`, usable QR/link | true | true | false | `PAYMENT_AVAILABLE` |
| `PENDING`, no usable QR/link | false | true | false | `PAYMENT_QR_UNAVAILABLE` |
| `PAID` | false | false | false | `PAYMENT_ALREADY_COMPLETED` |
| `CREATE_UNKNOWN`/`PAYMENT_REVIEW` | false | false | false | `PAYMENT_RECONCILING` |
| `EXPIRED` | false | false | false | `ORDER_EXPIRED` |
| `CANCELED`/`CANCEL_PENDING` | false | false | false | `PAYMENT_CANCELED` |
| `FAILED` | false | false | false | `PAYMENT_FAILED` |

The current repository policy keeps an expired attempt/order terminal.
`canCreateNewAttempt` is false and the customer CTA is to create a new order.
A GET/refresh never renews an attempt.

## Error and security contract

- Unauthenticated: `401 CUSTOMER_AUTH_REQUIRED`.
- Authenticated but another customer's order: `404 CUSTOMER_ORDER_NOT_FOUND`.
- Database/payment dependency unavailable: `503 CUSTOMER_DATA_UNAVAILABLE`.
- All responses include `requestId`, `no-store`, and `nosniff` headers.
- Ownership is checked in SQL and again by PaymentEngine's customer-owned lookup.

