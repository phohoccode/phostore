# P02 — CanBoSo OpenAPI evidence

On 2026-11-16, GET https://canboso.com/api/swagger/ returned Swagger UI HTML. The UI embeds its document in swagger-ui-init.js; the checked snapshot is [P02_CANBOSO_OPENAPI_SNAPSHOT.json](./P02_CANBOSO_OPENAPI_SNAPSHOT.json). No authenticated request was made.

| Item | Evidence | Status |
|---|---|---|
| OpenAPI / Buyer API version | openapi 3.0.3, info.version 2.2.0 | VERIFIED from public Swagger |
| Base URL | https://canboso.com | VERIFIED from servers |
| Products | GET /api/v2/telegram-buyer/products, required query key | VERIFIED |
| Balance | GET /api/v2/telegram-buyer/balance, required query key | VERIFIED |
| Orders | GET /api/v2/telegram-buyer/orders, x-buyer-key or legacy query aliases, optional exact orderCode | VERIFIED |
| Orders pagination | No page/cursor parameter; up to 10 recent orders | VERIFIED |
| Purchase auth | JSON body key and required Idempotency-Key header | VERIFIED; P02 does not send it |
| Product types | account, slot, upgrade_account | VERIFIED |
| Purchase inputs | customer_email, slot_months, customer_accounts | VERIFIED |
| Money | Product price has amount + currency; balance has VND/USD fields | VERIFIED; P02 preserves currency |
| Pending/manual status | paid, completed and fulfillmentStatus are documented examples | Documented; live behavior NOT_VERIFIED |
| Rate limits | 60-second quotas, Retry-After, scope and penalty headers | Documented; server enforcement NOT live-tested |
| Idempotency retention | Same key + exact payload returns original response | Documented; not live-tested |
| Auth key rotation / operator consent | No P02 key used | NOT_VERIFIED |

The snapshot contains only public schema and synthetic example values. It contains no operator key, response secret, delivery credential or captured PII.
