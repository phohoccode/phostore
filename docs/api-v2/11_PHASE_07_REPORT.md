# Báo cáo Phase 7 — Purchase/fulfillment foundation, live POST OFF

Ngày: 2026-11-20. Phase 7 tách purchase/fulfillment intent, supplier capability registry và delivery evidence khỏi V1. Không POST nhà cung cấp, không dispatch worker, không cập nhật `orders`, `supplier_purchases`, `fulfillments`, `worker_jobs` V1.

## Đã triển khai

- Migration additive tạo runtime/supplier controls, V2 purchase snapshot, dispatch fence, evidence inbox/reviews/outbox và delivery record encrypted.
- Pool fulfillment riêng, admission4, permission gate reject superuser/BYPASSRLS/CREATE/DELETE/TRUNCATE và mọi grants ngoài allowlist. Runtime không được INSERT dispatch fence/token.
- Reserve chỉ nhận payment PAID đã có payment evidence, payment/outbox confirmation, VND, customer ownership và source binding khớp catalog. Cost VND được lưu riêng, không dùng sale amount làm giá vốn.
- Registry explicit cho `sumistore`, `canboso`, `vuavia`; không fallback nguồn lạ. Supplier capability trả `livePost=false`, `automaticPostRetry=false`, `providerIdempotency=UNVERIFIED`.
- Evidence relay HMAC raw body + timestamp; event/payload/raw hashes, dispatch-token fence và supplier binding chống evidence giả/replay. Kết quả unknown/conflict/mismatch/reused reference vào review.
- Delivery items được AES-256-GCM seal bằng AAD chứa purchase/customer/operation/dispatch token; DTO/log không trả plaintext, ciphertext, nonce, tag, key version, supplier reference hoặc dispatch token.
- Purchase state guards chống downgrade/illegal transition. Outbox luôn BLOCKED; không có queue consumer hoặc supplier POST. Reconcile OWNER-only chỉ drain evidence đã lưu.

## Kiểm chứng

- Phase 7 tests: **3/3 PASS** — capability registry/no fallback, default-off/config, PostgreSQL paid gate/reservation/dispatch fence/evidence encryption/dedupe/review/rollback.
- Full V2 Phase1–7: **28/28 PASS**; V1 regression **133/133 PASS**, smoke **11/11 PASS**. Workspace typecheck, V2 lint/format và verifier17 protected paths/scripts/dependency graph: PASS.
- Cả SumiStore, CanBoSo, Vuavia đã kiểm tra reserve/evidence và supplier gate. AES-GCM được giải mã kiểm chứng với đúng AAD; AAD customer khác bị từ chối. Hai request reserve/confirmation đồng thời chỉ tạo một intent/delivery record. Audit lỗi rollback state/delivery nhưng giữ inbox encrypted để OWNER đối soát.
- Lượt chạy V1/V2 song song gây503 tại các test DB dùng timeout1500ms. Lệnh test V2 hiện chạy tuần tự giữa file bằng `--test-concurrency=1`; các test request concurrency vẫn chạy đồng thời bên trong file. Không nới timeout, không bỏ test. Lượt V2 độc lập sau cùng đạt28/28.
- Docker image `phostore-api-v2:phase07-final` build và smoke PASS: UID100, rootfs read-only, cap-drop ALL, no-new-privileges; health200, purchase customer/Admin chưa auth401, reserve/reconcile OFF405, evidence OFF503 và webhook payment OFF503.

## Giới hạn

`API_V2_FULFILLMENT_ENABLED` và supplier controls mặc định OFF; migration chưa chạy production. Live supplier POST cần kế hoạch adapter/ownership/idempotency nhà cung cấp, unknown outcome, lease/reconciliation, inventory reservation, delivery channel và phê duyệt riêng. Phase7 chưa phải fulfillment production.

Chỉ hỗ trợ snapshot sản phẩm `account` không có purchase inputs trong foundation; slot/upgrade hoặc requirements chưa được cung cấp phải vào review. Internal relay HMAC xác thực relay được tin cậy, không phải chữ ký do supplier cung cấp. Không có triển khai relay hoặc dispatcher trong phase này; dispatch token/fence ở test do fixture DBA tạo. Chưa có download/Telegram, decrypt API, refund hoặc thao tác giải quyết review thủ công.

Runtime chỉ có một encryption key/version. Trước rotate cần giữ bản sao an toàn các key theo version để phục hồi evidence cũ; chưa có keyring reader/automatic re-encryption. Không thay cùng version bằng key khác hoặc xoá key cũ khi còn ciphertext.
