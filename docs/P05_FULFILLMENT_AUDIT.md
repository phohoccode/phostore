# P05 Website Fulfillment Audit

Ngày 2026-11-14. Phạm vi audit là Fastify API V1 (`apps/api`), shared fulfillment package (`packages/fulfillment`), Worker (`apps/worker`), customer ownership (`packages/customer`, `packages/database`) và Next customer BFF (`apps/admin`). Audit không gọi supplier/payOS/Telegram thật và không đụng production.

## AS-IS có bằng chứng

### Luồng dữ liệu

Website checkout đi qua `POST /checkout/quote` → `POST /checkout` → payOS signed webhook `POST /webhooks/payos`. `apps/api/src/server.ts` chỉ tin bearer identity do `verifyCustomer`, còn payment engine (`packages/payments/src/index.ts`) đóng băng snapshot và dùng dedupe/idempotency của payment intent. Khi webhook đã xác minh là `PAID`, payment engine enqueue job `PURCHASE` duy nhất bằng `purchase:<order_id>`.

Worker không có engine mua hàng riêng cho Website. `packages/fulfillment/src/index.ts` dùng cùng `FulfillmentEngine` cho Telegram và Website; `canStartPurchase` kiểm tra `payment_state`, verified receipt, refund lock, immutable supplier snapshot, quantity/cost/product guards và owner snapshot. Website owner được ràng buộc bằng `web:<sha256(customer_id)>`; Telegram owner dùng numeric Telegram identity. `worker_jobs` claim bằng lease/lease token; supplier POST chỉ chạy một lần cho purchase intent. Timeout/5xx/socket hoặc lease loss chuyển `RECONCILING`, lưu evidence hash và không POST lại mù.

Khi supplier trả payload hợp lệ, Worker normalize/validate trước khi ghi payload. Payload được mã hóa AES-256-GCM (`packages/security`, AAD `order_id:owner_snapshot`) vào `fulfillments`; `supplier_order_code_private` không đi vào DTO. Telegram transport dùng artifact đã lưu, giữ riêng `PURCHASED`, `DELIVERING`, `DELIVERED`, `DELIVERY_FAILED`, `DELIVERY_UNCERTAIN` và từng `fulfillment_delivery_parts`/`delivery_attempts`.

Website API đọc cùng artifact. `GET /customer/orders/:id/delivery` chỉ trả khả năng access. P05 bổ sung `POST /customer/orders/:id/download`: truy vấn ownership bằng `customer_id` từ session, yêu cầu payment/purchase/artifact/parts đã đủ, giải mã server-side bằng keyring, tạo ZIP từ payload đã lưu và ghi `CUSTOMER_ZIP_GENERATED`. Download không gọi supplier, không dùng URL công khai và không trả ciphertext/secret.

### So sánh Telegram và Website

| Điểm         | Telegram                                                   | Website                                              |
| ------------ | ---------------------------------------------------------- | ---------------------------------------------------- |
| Payment gate | Stars/QR tùy channel, webhook/reconciliation có thẩm quyền | payOS signed webhook, `PAID` không tự là `DELIVERED` |
| Purchase     | shared `PURCHASE` job, partner ref duy nhất                | cùng job/purchase; không tách engine                 |
| Owner        | `owner_telegram_snapshot` numeric                          | `owner_telegram_snapshot = web:<hash(customer_id)>`  |
| Transport    | private Telegram, ACK `SENT`/`UNCERTAIN`                   | authenticated API, artifact `ZIP_V1`                 |
| Retry        | 429 có bounded retry; timeout/unknown không retry mù       | download chỉ đọc artifact; không purchase lại        |

### Trạng thái và ledger

Payment, purchase, fulfillment và transport là các cột/ledger riêng: `orders.payment_state`, `orders.purchase_state`, `orders.fulfillment_state`, `supplier_purchases`, `purchase_attempts`, `fulfillments`, `delivery_attempts`, `fulfillment_delivery_parts`, `worker_jobs`, `purchase_events`, `reconciliation_cases`. Migrations `0018_production_fulfillment.sql`, `0020_zip_delivery.sql`, `0038_customer_auth_identity.sql` đã có các guard append-only, immutable snapshot, RLS và encrypted storage. Không tạo migration mới trong P05 vì schema hiện hữu đủ cho access route.

### Ownership và auth

Fastify customer hook (`apps/api/src/server.ts`) xác minh Supabase bearer qua `createCustomerVerifier`; browser không gửi `customerId` làm authority. `createCustomerDashboard` luôn thêm `o.customer_id=$1::uuid`; detail/delivery/download dùng cùng predicate và trả 404 khi không có quyền. Telegram legacy link vẫn dùng `CustomerOrderAccess` với hashed one-time token, session/grant và owner snapshot; Telegram username/display name không được dùng làm authority.

### Dữ liệu supplier đã hỗ trợ

Normalizer trong `@sumistore/sumistore` và ZIP planner có fixture cho text/multiline/Unicode, JSON, key, structured email/password/2FA, `accounts[]`/`account_items[]`, bundle và quantity. `apps/worker/src/fulfillment-runtime.test.ts`, `apps/worker/src/zip-delivery.test.ts` và `packages/fulfillment/src/index.test.ts` chứng minh duplicate, contradiction, missing/partial, invalid control/bidi, quantity mismatch, oversized ZIP và binary/URL unsupported đều fail-closed. Supplier URL/HTTP 202/binary/Base64/MIME ngoài contract chưa được nhận là artifact.

## TO-BE tối thiểu đã triển khai

1. Giữ shared Worker/purchase core và không thêm service mua hàng.
2. `GET /customer/orders/:id/delivery` map access thành `AVAILABLE | PROCESSING | REVIEW | UNAVAILABLE`.
3. `POST /customer/orders/:id/download` là bodyless, authenticated, owner-scoped, `application/zip`, `Content-Disposition: attachment`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`; audit chỉ ghi metadata.
4. Download chỉ hợp lệ khi `PAID + PURCHASED + DELIVERED + refund_state=NONE + ZIP_V1 + encrypted fulfillment đúng owner + mọi part SENT với message id hợp lệ`; `DELIVERY_UNCERTAIN` trả review 409.
5. Error ổn định: 401 auth hook, 404 không tiết lộ order khác, 409 artifact/review, 400 body sai, 503 dependency/config.

## Risk/dependency matrix

| Rủi ro/phụ thuộc                      | Bằng chứng                                                | Trạng thái                                                                   |
| ------------------------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------- |
| P04 verified payOS gate               | `apps/api/src/server.ts`, payment tests                   | Đã có; production payment policy vẫn là dependency                           |
| Supplier live contract/history lookup | `packages/sumistore/src/purchase.ts`, reconciliation docs | Chưa được phép live; UNKNOWN fail-closed                                     |
| Production schema drift               | migrations 0001–0039, database readiness                  | Chỉ soạn/test local; chưa áp production                                      |
| Key custody/retention/rotation        | `packages/security/src/fulfillment-keyring.ts`            | AES-GCM/keyring có; retention/backup operator policy còn thiếu               |
| Multi-item website cart               | P04 contract                                              | P04 checkout hiện one SKU × quantity; P05 không tự tách purchase             |
| Telegram old artifact                 | `CustomerOrderAccess`                                     | Chỉ xem được nếu owner link + artifact lưu đủ; thiếu payload trả unavailable |
| UI                                    | `apps/admin/**`                                           | Gemini sở hữu; Codex không chỉnh UI                                          |

## Cần owner phê duyệt trước production

- Supplier live POST/history reconciliation contract, debit semantics, timeout policy và allowlist.
- Key custody, backup, retention, rotation và access audit cho entitlement.
- Production migration/readiness evidence trên đúng target DB; không dùng `LOCAL_DATABASE_URL` hoặc reset để suy đoán.
- Payment/channel policy của Website và Telegram Stars.
- Browser E2E với DB cô lập sau khi Gemini nối contract; isolated PASS không phải LIVE GO.
