# P10 source audit

Worktree sạch ở đầu P10. P09 đã tồn tại trong source/migration 0020. Không có AGENTS.md trong workspace (P09 cũng đã kiểm tra parent).

- Bot entrypoint `apps/bot/src/bot.ts:165` myOrders được gọi bởi /orders, /donhang và callback orders. Private-chat middleware kiểm tra ctx.from, bot test allowlist, update dedupe và rate limit trước handler.
- `packages/customer/src/index.ts:276` orders query lấy 10 đơn DESC theo customer Telegram ID; P10 bổ sung snapshot binding khi có, dùng cùng dữ liệu, không shadow schema. Trạng thái mapping hiện tại được chuyển vào contracts để share web/Bot.
- `apps/bot/src/presenters.ts:185` danh sách chỉ text; có entities support trong renderer và keyboard navigation, link preview đã disabled. P10 dùng text_link entities nên tên sản phẩm chứa HTML được hiển thị literal, không HTML injection.
- Next `apps/admin/src/app/orders/page.tsx` là Admin orders, không dành khách. Không có customer order API/login. Root layout bọc AdminAuthProvider; AdminShell mới enforce admin, nhưng provider vẫn request session. Customer route cần bypass provider ở root boundary, không thay Admin auth behavior.
- `apps/admin/src/app/api/admin/[...path]/route.ts` và `lib/server/session.ts` là Admin BFF/session, không tái dùng quyền admin cho buyer. Fastify apps/api có payment/admin routes nhưng không customer order datasource/API. P10 dùng Next route handlers làm customer BFF trực tiếp với shared PostgreSQL; không tạo duplicate Fastify API.
- Schema: orders.public_code, customer_id, owner_telegram_snapshot, quantity, sale_price_snapshot_vnd, total_snapshot_vnd, created_at, payment_expires_at, payment_state/purchase_state/fulfillment_state/refund_state. P09 delivery_format và immutable delivery_metadata_snapshot có description/instructions/warranty.
- P09 `packages/fulfillment/src/zip-delivery.ts` planZipDelivery tạo ZIP memory-only; encrypted fulfillment/AAD đã có. Web download tái dùng planner/decrypt, không gọi engine, provider hoặc sendPrivate. Yêu cầu DELIVERED + durable SENT parts.
- Đính chính sau xác nhận của chủ shop: PAYMENT_RETURN_URL hiện trỏ tunnel API, không phải frontend. Thêm CUSTOMER_WEB_BASE_URL riêng; không suy ra từ API/return URL. Development mặc định localhost:3000 theo yêu cầu cập nhật; production yêu cầu HTTPS frontend. ADMIN_API_ORIGIN/INTERNAL_API_BASE_URL và SUMISTORE_BASE_URL không dùng làm customer link.
- `pnpm dev` rebuild dist rồi chạy 4 app song song. Next và bot import workspace dist; source watch riêng không đảm bảo refresh package dist. QA build packages trước start isolated Next. Không chạy `pnpm dev` vì có thể kích hoạt live worker/Telegram; không chi tiền.

Thiếu trước P10: capability link issuance/redemption, customer session/grants, customer Next pages, ZIP auth endpoint, first-party link presenter. Bổ sung migration forward 0021; giữ nguyên payment/purchase/policy guards.
