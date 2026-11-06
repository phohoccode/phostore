# Source call graph và blocker matrix

Ngày kiểm tra: 2026-11-06 (Asia/Saigon). Báo cáo này đối chiếu source hiện tại sau changeset; các báo cáo `telegram-quantity-payos` cũ là baseline.

## Call graph thực tế

```text
Mua ngay
  → apps/bot/src/bot.ts:207 (qty:<product> → begin)
  → ShoppingDraftRepository.start()
  → apps/bot/src/bot.ts:280-295 (preset/custom) → drafts.change(..., CONFIRM)
  → apps/bot/src/bot.ts:296-334 (pay callback + re-read product/draft/revision)
  → apps/bot/src/index.ts:78 → createPaymentRuntime(..., channel=TELEGRAM_QR)
  → PaymentEngine.checkout()
  → CustomerRepository.checkoutSnapshot() + BigInt(unit_price * quantity)
  → orders/payments/payment_intents reservation + advisory/idempotency lock
  → LiveQrPayosAdapter.create()
  → signed provider response checks → persisted qr_payload/checkout_url
  → PaymentEngine.qr() → qrPng(payload, LIVE) → grammY replyWithPhoto()
  → POST /webhooks/payos → adapter.verify() → inbox/dedupe → drain()
  → PAID + worker_jobs PURCHASE + payment_notifications
  → Bot polling notifications() → sendMessage trạng thái PAID
```

## Blocker và guard matrix

| Vị trí | Điều kiện/giá trị thực tế | Tác động | Phân loại | Cách xử lý |
|---|---|---|---|---|
| `apps/bot/src/bot.ts:198-206`, `apps/bot/src/presenters.ts:129-145` | `payments.enabled` quyết định nút Thanh toán | Runtime disabled thì không có nút | CONFIG_INVALID / vận hành | Giữ fail-closed; live factory dùng adapter khi đủ config |
| `apps/bot/src/bot.ts:296-334` | Draft phải `CONFIRM`, đúng owner/chat/revision; product còn bán, giá/stock/version không đổi | Callback cũ/foreign/stale quay lại xác nhận | SECURITY / BUSINESS | Giữ nguyên; backend kiểm tra lại |
| `packages/customer/src/shopping.ts:31-45,69-106` | owner=chat, token 24 ký tự, revision CAS, TTL 10 phút | Không dùng nhầm draft/click | SECURITY | Giữ nguyên `0015_bot_quantity_drafts.sql` |
| `packages/payments/src/index.ts:205-232` | Advisory lock + draft `FOR UPDATE` + idempotency | Spam click một intent | SECURITY / BUSINESS | Giữ nguyên |
| `packages/payments/src/index.ts:248-254` | DB `sales_maintenance=true`, ENV `false`, effective `true` | Chặn trước provider POST, lỗi `SALES_MAINTENANCE` | SALES_MAINTENANCE | Không bypass; đổi qua owner settings có audit |
| `packages/payments/src/index.ts:263-273` | Catalog lock, `BigInt(unitPrice)*quantity`, safe integer/stock/max | Client không đặt total | BUSINESS / SECURITY | Giữ invariant |
| `packages/payments/src/index.ts:332-360` | amount/orderCode/description khớp; LIVE cấm `TEST_ONLY`/`MOCK_NOT_A_PAYMENT`; URL HTTPS | Không lưu QR giả/lệch intent | SECURITY / BUG | Đã tăng checks |
| `packages/payments/src/index.ts:840-851` | disabled tắt; test+website unsupported; test+Telegram synthetic; live dùng LiveQrPayosAdapter cả hai channel | Không trộn TEST/LIVE | CONFIG_INVALID / POLICY_CHANNEL | Đã wiring live Telegram; metadata vẫn `PLATFORM_COMPLIANCE_BLOCKED` |
| `packages/payos/src/p04.ts:237-349` | Live credentials, HTTPS, SDK signature, description/order/amount/link/QR | Không fallback synthetic | SECURITY / CONFIG_INVALID | Giữ và tăng checks |
| `apps/bot/src/payments.ts:33-46` | TEST bắt đầu `TEST_ONLY\|`; LIVE cấm marker giả; PNG từ payload persisted | Test không bị hiểu là VietQR thật | SECURITY | Giữ |
| `apps/bot/src/payments.ts:49-65`, `apps/bot/src/bot.ts:264-272` | `payqr:<token>` đọc lại QR; send-photo lỗi chỉ fallback | Retry không tạo payment mới | BUG / SECURITY | Đã thêm Gửi lại QR |
| `apps/api/src/server.ts:270` | `/webhooks/payos` verify body nguyên bản; signature sai 400 | Chỉ signed webhook ingest | SECURITY | Giữ |
| `deploy/nginx.production.conf:6` | Exact path proxy thẳng API | Không rơi vào Admin | CONFIG_INVALID | Public tunnel đã sửa, health 200 / invalid signature 400; Nginx config test PASS |
| `packages/payments/src/index.ts:477-667` | Signature → inbox → link/amount/currency/reference/expiry/dedupe → PAID | Replay/wrong/late vào review | SECURITY / BUSINESS | Giữ |
| `apps/worker/src/index.ts:25-45` | Chỉ `CATALOG_SYNC`, `purchaseEnabled:false` | PAID chưa tự động giao | FULFILLMENT_NOT_READY | Không tuyên bố hoàn tất; không supplier POST |
| `supabase/migrations/0010_runtime_capabilities.sql`, `0012_telegram_live_qr.sql` | DB cho phép `LIVE + TELEGRAM_QR` sau 0012 | Snapshot lưu được channel | BUSINESS / POLICY_CHANNEL | Không sửa lịch sử migration |

## Runtime read-only facts

- `PAYMENT_RUNTIME_MODE=live`, `PURCHASE_RUNTIME_MODE=live`, `BOT_POLLING_ENABLED=true`, `TELEGRAM_UPDATE_MODE=polling`.
- ENV `SALES_MAINTENANCE=false`, DB `sales_maintenance=true`, có `updated_by`; effective vẫn `true`.
- `bot_quantity_drafts` tồn tại; migration đến `0015_bot_quantity_drafts.sql`.
- Factory read-only: WEBSITE và TELEGRAM_QR enabled, reason null; Telegram health/view vẫn mang `PLATFORM_COMPLIANCE_BLOCKED`. Đây không phải tuyên bố tuân thủ Telegram.
- Không có live payment-link POST, supplier POST hoặc chuyển tiền. Có một payOS `confirm-webhook` configuration POST sau khi sửa tunnel, được xác nhận thành công.

Baseline đầu phiên đúng như báo cáo cũ: Telegram factory disabled; ENV và DB maintenance đều true. ENV chuyển false trong lúc IDE được chỉnh đồng thời, DB vẫn true. Test phát hiện một lần guard bị comment trong lúc chỉnh đồng thời; guard đã được khôi phục và workspace regression cuối PASS. Không thay gate bằng logic bypass.

DB row có actor, updated_at `2026-11-06T09:23:16.174Z`, không có trường reason; không suy đoán lý do nghiệp vụ. Công thức effective là `DB.enabled ?? ENV`. Owner có thể đổi bằng `PATCH /admin/settings` qua session/role/CSRF boundary hiện có, có audit. Chỉ đổi ENV không ghi đè DB row.
