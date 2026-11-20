# Báo cáo Phase 6 — Payment/webhook foundation, live OFF

Ngày: 2026-11-20. Phạm vi Phase6 là payment reservation, signed webhook evidence, state/review/inbox/outbox/reconciliation riêng của V2. Chưa phát hành link thu tiền thật và chưa chuyển merchant/consumer/stock ownership từ V1.

## Thay đổi

- Thêm additive SQL cho runtime control, V2 payments, inbox, review và outbox BLOCKED. Không sửa schema/migration/source/deploy V1.
- Pool/credential payment riêng, giới hạn2 connections/admission4, reject superuser/BYPASSRLS/CREATE/DELETE/TRUNCATE và grants ghi ngoài allowlist. Runtime không được phê duyệt control hoặc bind provider link.
- Reserve idempotent theo checkout intent, ownership customer và kiểm tra lại immutable price/version/source/stock snapshot; CREATE_LINK chỉ là durable operation bị khóa dispatch.
- Capture raw body trước parser, tối đa64KiB, SDK PayOS2.0.5 xác minh data gốc. Envelope success/code không phải bằng chứng. Chỉ lưu normalized evidence và hash; không lưu raw body, chữ ký, tài khoản ngân hàng hoặc reference thô.
- Receipt/event dedupe với row/advisory locks; amount/currency/link/merchant/description/late/reuse/additional receipt được review. PAID không downgrade hoặc tạo fulfillment.
- Inbox commit trước xử lý. Audit/state/outbox atomically rollback khi lỗi; OWNER reconcile chỉ drain verified inbox, không gọi provider GET/POST.
- DTO chỉ trả trạng thái và VND; no-store/auth/ownership/error/log policy giữ chung. V1 money/order/queue không bị ghi.

## Kiểm chứng

- Phase6 tests: **3/3 PASS** — disabled/config/live gate, SDK signature/raw bytes, PostgreSQL ownership/reservation/inbox/outbox/duplicates/review/rollback.
- Test fixture provider binding nằm trong automated test; runtime không sinh PENDING/link giả.
- Full V2 Phase1–6: **25/25 PASS**. Test PostgreSQL dùng role/RLS thật, raw chunked HTTP, concurrent first receipts, audit/outbox rollback và merchant collision với V1.
- V1 regression: **133/133 PASS**; smoke: **11/11 PASS**. Workspace typecheck, V2 lint/format và verifier17 protected paths + scripts/lock graph: PASS.
- Docker `phostore-api-v2:phase06-final`: build PASS. Smoke với UID100, rootfs read-only, cap-drop ALL, no-new-privileges: health200, payment customer/Admin không auth401, create flag OFF405, webhook flag OFF503.

## Giới hạn triển khai

Payment enabled và durable control mặc định OFF. LIVE=true bị config reject; SDK transport không cho HTTP provider. DDL chỉ được chạy ở schema test local trong lần này, chưa migrate/deploy production, chưa sửa nginx/Compose production/UI/BFF/Bot. Outbox không có consumer; không có supplier purchase, queue hoặc fulfillment mới.

Trước live cần kế hoạch merchant/webhook riêng, ownership product/stock/order, global provider-code/receipt conflict policy, dispatch leasing/idempotency/unknown outcome, reconciliation lookup đáng tin cậy, staging và approval riêng. Phase6 này hoàn thành foundation an toàn, chưa đồng nghĩa checkout payment end-to-end sẵn sàng production.
