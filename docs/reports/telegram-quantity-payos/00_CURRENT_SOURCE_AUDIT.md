# Audit source hiện tại: payOS QR và Telegram quantity checkout

Ngày audit: 2026-11-06 (Asia/Saigon). Audit này đọc các tài liệu nền trong `docs/reports/telegram-bot-shopping-ux/` và đối chiếu trực tiếp với source hiện tại. Không coi báo cáo cũ là bằng chứng thay cho source.

## Kết luận nhanh

Quantity đã đi xuyên suốt từ Bot draft đến payment engine: draft có owner/chat/product/revision/TTL; checkout đọc lại catalog đang khóa, tính `unit_price * quantity` bằng `BigInt`, ghi snapshot vào `orders`, `payments` và gọi cùng `QrPayosPort` hiện hữu. Website `/checkout` dùng được với payOS live adapter khi runtime đủ điều kiện.

Telegram runtime production vẫn bị chặn có chủ ý: `createPaymentRuntime()` trả `DisabledQrPayosPort` cho `PAYMENT_RUNTIME_MODE=live` + `channel='TELEGRAM_QR'`, với reason `PLATFORM_COMPLIANCE_BLOCKED`. Vì vậy Bot không tạo live QR và màn hình xác nhận không hiện nút thanh toán khi engine bị disable. Đây là giới hạn kênh nền tảng, không phải bằng chứng payOS adapter không tồn tại.

## Call graph thực tế

### Bot quantity đến checkout

1. `/start`/`/menu` render home; `cats:*` → `catalog()`; `list:*` → `repository.products()`; `detail:p...` → `repository.product()` và `ui.detail()`.
2. Nút `Mua ngay` được tạo tại `apps/bot/src/presenters.ts:93-96`, callback `qty:<product-token>` vào `apps/bot/src/bot.ts:366-369` rồi `begin()` (`:208-212`). `ShoppingDraftRepository.start()` ghi `bot_quantity_drafts` với owner/chat/product, stage `QUANTITY` và TTL (`packages/customer/src/shopping.ts:31-45`).
3. Nút `q:<draft-token>:<revision>:1..5|custom|change|pay` được kiểm tra bởi regex callback (`apps/bot/src/bot.ts:56-57`). Preset/custom đi vào `action === 'q'` (`:280-295`). `drafts.change()` dùng compare-and-swap theo token + revision + owner/chat + TTL (`packages/customer/src/shopping.ts:69-106`), nên callback cũ hoặc click đồng thời không thể thắng hai lần.
4. `confirm()` gọi `createPreview()` để kiểm tra giá, stock, quantity và safe integer (`apps/bot/src/bot.ts:174-205`; `packages/customer/src/index.ts:299-320`), sau đó ghi snapshot draft stage `CONFIRM`. Nút `pay` re-read product, draft và revision; nếu giá/stock/version đổi thì yêu cầu xác nhận lại (`apps/bot/src/bot.ts:296-314`).
5. Khi payment engine enabled, `options.payments.checkout(product.id, owner, draft-token_revision, quantity, expected-draft)` được gọi (`apps/bot/src/bot.ts:315-333`). Handler tạo order/payment không nằm trong Bot: `PaymentEngine.checkout()` (`packages/payments/src/index.ts:191-395`).
6. Engine khóa advisory theo user/product (`:205-217`), kiểm tra draft dưới `FOR UPDATE` (`:220-232`), kiểm tra active intent và quantity (`:233-249`), gọi `CustomerRepository.checkoutSnapshot()` (`:250-262`), tính `BigInt(unitPrice) * quantity` và safe-integer (`:263-264`), rồi ghi order/payment/intent (`:276-326`).
7. Chỉ sau reservation thành công engine mới gọi `provider.create()` (`:328-347`). Kết quả provider được kiểm tra order code, amount, link ID, QR và URL; QR được lưu vào intent (`:355-379`). Timeout/ambiguous create giữ `CREATE_UNKNOWN`, không POST lần hai (`:380-393`).
8. Bot lấy QR qua `engine.qr()` và truyền đúng payload provider vào `qrPng()` rồi `replyWithPhoto()` (`apps/bot/src/payments.ts:32-64`). LIVE payload bị từ chối nếu chứa `TEST_ONLY`/`MOCK_NOT_A_PAYMENT`; TEST payload bắt buộc có tiền tố `TEST_ONLY`.

### Webhook và Worker

- API nhận `POST /webhooks/payos` tại `apps/api/src/server.ts:256-270`, sau rate limit per-IP (`:107-135`), rồi gọi `payments.webhook()`.
- `PaymentEngine.webhook()` gọi `provider.verify()` (`packages/payments/src/index.ts:472-480`), ghi inbox và chỉ cho `PAID` từ webhook đã xác minh (`:485-527`). `drain()` khóa intent/order/payment, kiểm tra mode, currency, link, amount, expiry, reference reuse và replay (`:542-667`). Chỉ nhánh hợp lệ mới cập nhật `PAID` và enqueue một `PURCHASE` job bằng dedupe key (`:623-638`).
- Worker production hiện chỉ đăng ký `CATALOG_SYNC` (`apps/worker/src/index.ts:19-23`), log `purchaseEnabled: false` (`:43-44`). Không có purchase/delivery handler LIVE trong entry này; P05 worker là fixture TEST riêng (`apps/worker/src/p05.ts`, `packages/fulfillment/src/index.ts`). Vì vậy chưa được tuyên bố là giao hàng production hoàn tất.

### Website payOS route

- `POST /checkout` parse `productToken`, `checkoutKey`, `quantity` tại `apps/api/src/server.ts:63-69`, rồi gọi cùng `PaymentEngine.checkout()` (`:272-292`).
- `GET /checkout/:token` gọi `websiteStatus()` (`:294-312`). `PaymentEngine.view()` trả title, đơn giá snapshot, quantity, tổng tiền, status, expiry và chỉ đưa QR/checkout URL cho `WEBSITE` (`packages/payments/src/index.ts:136-152`).

## Guard inventory

| Guard | Vị trí/điều kiện | Tác động | Phân loại |
|---|---|---|---|
| Telegram live QR policy | `packages/payments/src/index.ts:846-856`, mode `live` + channel `TELEGRAM_QR` | Dùng `DisabledQrPayosPort`, engine `enabled=false`, reason `PLATFORM_COMPLIANCE_BLOCKED` | `EXTERNAL_PLATFORM_RESTRICTION` |
| Payment mặc định tắt | `packages/config/src/index.ts:74`, default `PAYMENT_RUNTIME_MODE=disabled` | Không tạo order/payment từ Bot/API | `LEGACY_PHASE_GUARD`/vận hành an toàn |
| Sales maintenance | `packages/payments/src/index.ts:245-249`, setting/env bật | Chặn live create trước khi provider POST | `BUSINESS_INVARIANT` |
| HTTPS return/cancel | `packages/payments/src/index.ts:65-80` | Live engine không khởi tạo nếu URL thiếu/sai | `SECURITY_INVARIANT` |
| Test allowlist | `packages/payments/src/index.ts:82-87`, `:110-119` và Bot `:110-115` | TEST chỉ cho user allowlist, QR luôn synthetic | `SECURITY_INVARIANT` |
| Owner/session/draft binding | Bot `:250-252`, engine `:220-232`, `owned()` `:154-169` | Không dùng callback của user khác hoặc draft cũ | `SECURITY_INVARIANT` |
| Amount/stock/catalog | `checkoutSnapshot()` và engine `:250-264` | Revalidate giá/tồn kho, không tin client quantity/unit price | `BUSINESS_INVARIANT` |
| Snapshot immutability | migrations `0002_invariants.sql`, `0006_payment_foundation.sql`, `0012_telegram_live_qr.sql` | Không sửa amount/identity sau phát hành | `SECURITY_INVARIANT` |
| Webhook verification/replay | payOS adapter `packages/payos/src/p04.ts:335-339`; engine `:472-667` | Chỉ signed + đúng amount/link/reference mới thành PAID | `SECURITY_INVARIANT` |
| Fulfillment gate | `packages/fulfillment/src/index.ts:150-208` | Chỉ paid/đủ snapshot/fixture authorization mới được P05 purchase | `SECURITY_INVARIANT`/`BUSINESS_INVARIANT` |

`0010_runtime_capabilities.sql` ban đầu chỉ cho `LIVE + WEBSITE`; `0012_telegram_live_qr.sql` mở rộng constraint DB cho `LIVE + TELEGRAM_QR`, nhưng không xóa policy guard trong runtime factory. Đây là khác biệt cần giữ rõ: DB contract có thể lưu channel, còn production Bot vẫn bị policy chặn.

## Nút thanh toán bị ẩn ở đâu

`ui.confirmation()` chỉ thêm nút `Thanh toán` khi `paymentEnabled=true` (`apps/bot/src/presenters.ts:129-145`). Bot truyền `Boolean(options.payments?.enabled)` tại `apps/bot/src/bot.ts:201-205`. Với live Telegram production, factory trả engine disabled ở `packages/payments/src/index.ts:847-856`, nên nút bị ẩn. Không có code nào tự đánh dấu paid từ ảnh QR.

## Các từ khóa đã truy vết

- `TELEGRAM_QR`: migrations, PaymentEngine channel/policy, Bot factory; không có `PAYOS_LIVE_ENABLED`, `SALES_ENABLED` hoặc `LIVE_PURCHASE_ENABLED` trong source runtime.
- `PAYMENT_RUNTIME_MODE`: config và factory explicit `disabled|test|live`.
- `TEST_ONLY`: chỉ synthetic QR/test fixtures; live adapter từ chối payload này.
- `PLATFORM_COMPLIANCE_BLOCKED`: payOS package, payment contract, health/admin report và guard nêu trên.
- `XTR`/`Stars`: chỉ xuất hiện ở UI/docs giải thích policy; chưa có invoice, pre-checkout, successful-payment hay refund adapter.

