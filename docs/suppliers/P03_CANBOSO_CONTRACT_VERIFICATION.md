# P03 CanBoSo Contract Verification

| Area | Evidence | Confidence |
|---|---|---|
| Purchase | POST `/api/v2/telegram-buyer/purchase`, JSON key/product_id/quantity, Idempotency-Key header | Documented in public OpenAPI |
| Inputs | customer_email, customer_accounts, slot_months subject to product requirements | Documented; validated server-side |
| Responses | completed with accounts; paid awaiting fulfillment; order/payment fields | Documented examples; no live observation |
| Errors | 400/401/404/409/429/503; Retry-After and quota penalties | Documented; fake transport tests |
| History | GET orders exists | Exact idempotency lookup and completeness unverified |
| Idempotency | Same key/payload returns original response per documentation | Retention and ambiguous-timeout guarantees unverified |
| Refund/callback | No verified API used | Unverified |

The public snapshot is OpenAPI 3.0.3 / Buyer API 2.2.0. The captured raw public spec SHA-256 is `79c5d6924b7dc69774ab8f6a74d963c9ae06617d8eeb05509f1a386a9e5d84ea`; the supplied `D:\Downloads\Swagger UI.html` SHA-256 is `287388856d0da99acb3d68e4cc9e6d9b0163b74efa2968917be6114fc96f52d7`. The HTML is rendered Swagger evidence, not executable instructions or a complete raw schema.

The provider checks order identity, product, type, quantity, VND amount, final quantity and delivery count. Bonus deliveries require review. Unknown/mismatched results reconcile without repurchase. Exact history matching is unsupported until a reliable contract is verified.

Buyer keys are excluded from fingerprints and persisted data. One cryptographic random key is stored before POST. Retrying with a new key after an unknown result is prohibited. Live purchase remains NO-GO.
