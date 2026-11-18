# P1 discount API contract

All responses use the existing `{ data, requestId }` envelope. Error responses use `{ error: { code }, requestId }` and `Cache-Control: no-store`.

## Customer

`POST /checkout/quote` accepts the existing `items` array plus optional `discountCode`. A quote with a coupon is limited to the current one-product checkout capability. The response adds:

```json
{
  "subtotalVnd": 10000,
  "discountVnd": 1000,
  "totalVnd": 9000,
  "appliedCode": { "code": "SAVE10", "type": "PERCENT", "value": 10, "subtotalVnd": 10000, "discountVnd": 1000, "totalVnd": 9000 }
}
```

`POST /checkout` accepts optional `discountCode` and the signed `quoteToken`. The server revalidates product, stock, customer identity, coupon rules, quota, margin and quote revision. `PaymentView` exposes the same subtotal/discount/applied code fields. Never send `discountVnd` or `totalVnd` as authority.

Errors: `DISCOUNT_INVALID`, `DISCOUNT_UNAVAILABLE`, `DISCOUNT_NOT_APPLICABLE`, `DISCOUNT_MIN_ORDER`, `DISCOUNT_LIMIT_REACHED`, `DISCOUNT_PAYMENT_MINIMUM`, `DISCOUNT_RATE_LIMITED`, `DISCOUNTS_UNAVAILABLE`, `INVALID_QUOTE`, `QUOTE_CHANGED`, `MULTI_ITEM_DISCOUNT_UNSUPPORTED`.

`GET /public/promotions` returns only active, in-window PUBLIC codes with remaining total quota. PRIVATE codes never appear here.

## Admin

Admin auth and existing Origin/CSRF/session protections apply. `GET /admin/discount-codes`, `GET /admin/discount-codes/:id`, `POST /admin/discount-codes`, `PUT /admin/discount-codes/:id`, and `PATCH /admin/discount-codes/:id` are available. `PUT` takes `{ revision, rules }`; PATCH takes `{ revision, isActive? | visibility? }`. Rule edits after a reservation return `DISCOUNT_RULES_LOCKED`; revision conflicts return `DISCOUNT_CONFLICT`.

Create rules use `code`, `discountType`, `discountValue`, `maxDiscountVnd`, `minOrderVnd`, `startsAt`, `expiresAt`, `isActive`, `visibility`, `scope`, `scopeIds`, `totalUsageLimit`, and `perCustomerLimit`. Codes are trimmed, ASCII-uppercase and restricted to 3-32 characters.

## Permissions and privacy

Admin API requires ADMIN or OWNER. Public responses contain only PUBLIC codes. Coupon validation accepts a customer-supplied code but does not provide a private-code search endpoint; all coupon errors are generic enough to avoid enumeration. Quote and checkout responses are private and uncached.
