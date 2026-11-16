# P02.1 CanBoSo contract matrix

Nguồn đối chiếu: snapshot OpenAPI công khai Buyer API 2.2.0 trong P02 và https://canboso.com/api/swagger/swagger-ui-init.js được đọc lại ngày 2026-11-16. Không có authenticated GET và không có POST purchase thật.

| Endpoint | Auth/request | Raw response contract | Normalized handling | Evidence |
|---|---|---|---|---|
| GET /api/v2/telegram-buyer/products | Required key query. Không gửi header auth thay thế. Không có page/cursor upstream. | Envelope success/lang/walletCurrency tùy chọn; products array; productId, name, productType, price, promotions required trong Product; availability and requirements optional. | (canboso, productId); source price amount/currency exact string; USD không đổi VND; missing/null availability -> UNKNOWN; unknown product type retained and purchaseSupported=false; unsafe ID/image fail closed. | DOCUMENTED_SCHEMA for Product fields and enum; unknown future variant is UNVERIFIED and safely retained. |
| GET /api/v2/telegram-buyer/orders | Prefer x-buyer-key; optional orderCode query. Client trims and validates exact code, sends one auth method only. | orders max 10; item fields required but nullable; empty array valid. | Supplier history only; separate VND/USD amount strings; null dates preserved; explicit status map, unknown stays unknown; no customer order or delivery. | DOCUMENTED_SCHEMA + DOCUMENTED_EXAMPLE; exact lookup behavior DOCUMENTED_SCHEMA; live ownership/404 not verified. |
| GET /api/v2/telegram-buyer/balance | Required key query. No botSource query. | balance and walletCurrency are required for a usable normalized wallet; optional balanceVnd, balanceUsd, usdtBalance, usdRate, requester and text metadata parsed where documented. | Keeps active wallet amount and component amounts separately; no conversion or aggregation; requester discarded; updatedAt remains source timestamp. | DOCUMENTED_SCHEMA for field types; USD/USDT shape is DOCUMENTED_EXAMPLE, not live verified. |
| POST /api/v2/telegram-buyer/purchase | Body key and required Idempotency-Key are documented. No runtime transport. | Raw purchase schema is mock-only; status, optional slot fields, payment and optional delivery are parsed; delivery credentials immediately discarded. | supplierPurchaseAccepted is distinct from delivery; paid/manual is pending; completed with delivery creates encrypted handoff metadata only. | DOCUMENTED_SCHEMA/DOCUMENTED_EXAMPLE; idempotency retention and delivery behavior UNVERIFIED. |

## Error confidence

HTTP 400/401/403/404/409/429/503 are mapped separately. Retry-After is read only from the response header in seconds and persisted through the quota store. Documented order codes (INVALID_FILTER, INVALID_ORDER_CODE, ORDER_NOT_FOUND, ORDER_HISTORY_UNAVAILABLE) are accepted only as bounded metadata; vendor messages never enter errors or logs. No POST error is retried.

VERIFIED_LIVE_GET is intentionally absent. DOCUMENTED_SCHEMA means the public OpenAPI snapshot; DOCUMENTED_EXAMPLE means an example value, not a required field invariant; UNVERIFIED means P03 must not depend on it.

## Field mapping and nullability

S = DOCUMENTED_SCHEMA. E = DOCUMENTED_EXAMPLE. L = local safety rule, not a vendor guarantee. Monetary raw numbers are parsed from their original JSON lexemes into decimal strings before arithmetic. There is no implicit VND/USD/USDT conversion.

| Raw path | Normalized path | Type / nullability | Meaning and handling | Evidence |
|---|---|---|---|---|
| products.success / lang / walletCurrency | Not persisted | Optional boolean/string/string in schema; local success=false rejected | Envelope metadata; not proof of purchase or stock | S + L |
| products.products | Offer list | Optional in envelope schema; required by normalizer | Empty list valid; missing list fails; max 2000 is a local bound | S + L |
| product.productId | externalId / external_product_id | Required string, non-null | DB namespace allows bounded alphanumeric/underscore/hyphen; unsupported IDs fail before projection | S + L |
| product.name / description | title / description | Required string / optional non-null string | Source catalog only; missing description becomes null; never Admin text | S |
| product.image | metadata.image | Optional non-null string | Resolve supplier-host HTTPS only; unsafe image is omitted, no fetch | S + L |
| product.emoji | metadata.emoji | Optional string | Bounded metadata | S |
| product.productType | productType / metadata.purchaseSupported | Required enum account/slot/upgrade_account in current schema | Unknown future string retained, purchaseSupported=false; this flag means known contract type, never authorization to purchase live | S; future values UNVERIFIED |
| product.price.amount / currency / text | price.amount / price.currency; text discarded | Required number/string/string, non-null | Decimal amount preserved; currency is a string, no documented enum. Offer storage supports VND/USD; other currencies explicitly NOT_SUPPORTED. Formatted text never used in calculations | S + L |
| product.availability | Stock projection | Required object in Product schema | Tolerant missing-object handling is deliberate: local UNKNOWN, never IN_STOCK | S + L |
| availability.available | stockCount / stockStatus | Optional nullable number | 0 -> OUT_OF_STOCK; positive integer -> IN_STOCK; null/missing/noninteger -> UNKNOWN. No reserved-stock inference | S + L |
| availability.sold | metadata.sold | Optional number | Source counter only, never subtracted from available | S |
| promotions[].type/minQty/percent/bonusQty | metadata.promotions | Optional string/number fields | Preserve bounded documented metadata; do not calculate discounts | S |
| purchaseRequirements.customerEmail/customerAccounts/slotMonths | metadata.purchaseRequirements | Optional booleans | Preserve per-product flags; do not globally require all example flags | S |
| purchaseRequirements.quantityFixed/allowedMonths | metadata.purchaseRequirements | Optional integer / integer array | Positive values locally required for usable purchase input contracts | S + L |
| orders.success / orders | Supplier history | Required true / array max 10 | No customer order is created; pagination is local slicing only | S |
| orderCode / productName / status / quantity | supplierOrderId / productName / status / quantity | Required but nullable string/string/string/number | Explicit map: paid/completed/processing/failed; all other statuses -> unknown. Only paid/completed have current examples; full state machine unverified | S + E |
| payment.amountVnd / amountUsd | amountVnd / amountUsd | Required nullable numbers | Separate stored amounts, null remains null; neither is derived from the other | S |
| createdAt / paidAt / deliveredAt | Same fields | Required nullable date-time strings | Validate date-time; no delivery entitlement inferred from deliveredAt/status | S |
| balance.balance / walletCurrency | money.amount / money.currency | Optional number/string in schema; required locally | Active spendable wallet; missing fails; true zero remains zero; decimal VND accepted as observed source amount, legacy integer API rejects unsafe projection | S + L |
| balance.balanceVnd / balanceUsd | balanceVnd / balanceUsd | Optional nullable numbers | Separate source components, no addition/conversion | S |
| balance.usdtBalance / usdRate | usdtBalance / usdRate | Optional number / nullable number | Raw component and supplier rate retained as strings; rate is not applied | S; USD mode examples E |
| balance.requester.chatId / name | Discarded | Optional integer/string | Private buyer metadata never normalized or logged | S |
| balance.updatedAt | updatedAt | Optional nullable date-time | Supplier time; fetched_at is separately set by PhoStore at cache commit | S |
| balance.botSource / lang / balanceText | Discarded | Optional strings | No PhoStore sales/delivery channel inferred from botSource | S |
| purchase.success / lang / order / payment | Mock-only result | Required boolean/string/object/object | Local accepted response requires success=true; no POST transport exists | S + L |
| purchase.order.orderCode/status/productName/productType | supplierOrderId/status/rawProductType/productType | Required strings; current type enum | Unknown status -> unknown; unknown product type -> null normalized known type and purchaseSupported=false | S + L |
| purchase.order.productId / slotMonths | productId / slotMonths | Optional string / integer | Product ID may be absent; slot months preserved only where returned | S |
| purchase.order.customerEmail | Discarded | Optional string | Private input echoed by supplier, never normalized | S |
| purchase.order.fulfillmentStatus / autoCompleted | Same fields | Optional string / boolean, normalized missing -> null | Context metadata, not a complete fulfillment state machine | S |
| purchase.order.quantity/bonusQuantity/finalQuantity | Same fields | Required integers | Local check final=quantity+bonus; retain all quantities | S + L |
| purchase.payment.amount/currency/originalAmount/discountAmount/discountPercent/balance | payment summary and legacy amount/currency fields | Required numbers/string | Amount fields exact decimal strings; percent numeric; no arithmetic or conversion | S |
| purchase.payment.*Text | Discarded | Required strings | Never calculate from formatted text | S |
| purchase.delivery.accounts[].user/password | deliveryPresent; deliverableHandoff descriptor only | Optional delivery/object/array; account properties optional strings | Credentials discarded. P03 must ingest proven deliverables inside encryption boundary; descriptor is not ciphertext or entitlement | S + E |
| delivery.accounts[].verifyEmail/expiryText/otherInfo | Discarded | Optional nullable strings | Sensitive contents excluded from DTO/log/cache | S |

## Evidence limits

The saved user HTML was not found in the workspace; a path was requested. The public embedded OpenAPI was fetched directly rather than guessing JSON endpoints. The P02.1 snapshot is redacted. Its structural schemas matched P02; differences before redaction were only three key/email example paths. No oneOf/anyOf response unions are declared in these success schemas; optional delivery and example variants must not be promoted into a universal deliverable shape.

No documented idempotency retention duration or lookup by key exists. Orders return at most ten recent records and no credentials, costs or profits. PurchaseRequest/Response are fully available as documented schemas, but live behavior and delivery completeness remain NOT_LIVE_VERIFIED.
