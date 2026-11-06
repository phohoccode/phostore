# Audit lỗi apply webhook payOS — 2026-11-06

## Kết luận

Tại thời điểm audit, đăng ký URL trong ảnh qua API payOS thành công với credentials đang có trong `.env`. Chưa tái hiện được lỗi của thao tác Lưu trên dashboard; không có request/payload hoặc log tương ứng với lần lỗi trong ảnh để kết luận nguyên nhân lịch sử.

URL đã xác nhận: `https://occurs-collected-fought-bread.trycloudflare.com/webhooks/payos`.

## Bằng chứng hiện tại

| Kiểm tra                                          | Kết quả                                                                                                                                                                                                |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Local `/health`, `/ready`                         | HTTP 200/200; database available                                                                                                                                                                       |
| Public `/health`, `/ready` qua hostname trong ảnh | HTTP 200/200; Cloudflare và request ID của API                                                                                                                                                         |
| POST `{}` local/public tới `/webhooks/payos`      | HTTP 400, `payment_webhook_rejected`; đây là probe cố ý thiếu chữ ký, không phải request xác nhận của payOS                                                                                            |
| `sdk.webhooks.confirm(PAYOS_WEBHOOK_URL)`         | Chạy hai lần, cả hai thành công; lần đầu ghi nhận HTTP 200 từ `/confirm-webhook`; URL response khớp URL cấu hình                                                                                       |
| Regression `LIVE webhook confirmation`            | 1 test PASS: payload ký hợp lệ/replay trả 200; thiếu/sai chữ ký và sửa amount trả 400; không tạo order/payment/job từ mẫu xác nhận                                                                     |
| Inbox runtime, read-only                          | Có mẫu `order_code=123`, `signature_verified=true`, `result=UNKNOWN_ORDER`, nhận lúc `2026-11-06T01:37:41.773Z`; là bằng chứng cũ, không chứng minh một giao dịch thật hay thời điểm request trong ảnh |

Lệnh regression trong child process:

```powershell
$env:PAYMENT_RUNTIME_MODE = 'disabled'
$env:PURCHASE_RUNTIME_MODE = 'disabled'
$env:NODE_ENV = 'test'
pnpm --filter @sumistore/api exec tsx --test --test-name-pattern='LIVE webhook confirmation' src/payment.test.ts
```

## Nguồn HTTP 400 trong code

1. `packages/payos/src/p04.ts:90`: schema yêu cầu cấu trúc webhook, chữ ký hex 64 ký tự và các trường giao dịch.
2. `packages/payos/src/p04.ts:346`: `LiveQrPayosAdapter.verify()` chạy `webhook.parse(body)`, rồi SDK `webhooks.verify(parsed)` dùng checksum key của runtime.
3. `packages/payments/src/index.ts:478`: `PaymentEngine.webhook()` bắt **mọi** lỗi của adapter verify và chuyển thành `PaymentError('INVALID_WEBHOOK_SIGNATURE', 400)`. Vì vậy mã này có thể là lỗi schema hoặc chữ ký, không chỉ riêng checksum sai.
4. `apps/api/src/server.ts:270`: route chuyển lỗi trên thành HTTP 400 với body chung `payment_webhook_rejected`. Các lỗi xử lý khác tại đây trả 503. JSON không hợp lệ có thể bị Fastify từ chối trước handler và trả `invalid_request`/400.

Mẫu xác nhận có chữ ký đúng nhưng không thuộc order nào được xử lý thành `UNKNOWN_ORDER` và vẫn ACK 200; không có yêu cầu phải tạo order trước khi apply webhook. Maintenance checkout và Bot handler không nằm trong đường xử lý xác nhận này.

Điểm thiếu quan sát: lỗi schema và chữ ký bị gộp; không có diagnostic an toàn chỉ ra stage thất bại hoặc mã schema. Chưa sửa code xử lý thanh toán trong audit này và không bỏ kiểm tra chữ ký.

## Hai tunnel đang chạy

Đã đọc endpoint `/quicktunnel` của cloudflared trên loopback:

| PID   | Metrics port | Hostname                                          | Origin                  |
| ----- | ------------ | ------------------------------------------------- | ----------------------- |
| 19004 | 20241        | `silk-conditions-noted-dinner.trycloudflare.com`  | `http://127.0.0.1:3001` |
| 12160 | 20242        | `occurs-collected-fought-bread.trycloudflare.com` | `http://localhost:3001` |

Hostname trong ảnh, `.env` và response xác nhận payOS đều là tunnel PID 12160. Không thấy lệch hostname ở trạng thái hiện tại. Không dừng tiến trình nào.

## Nếu dashboard vẫn báo 400

Cần đối chiếu request mới từ đúng thao tác Lưu với log API theo thời điểm/request ID; kiểm tra bộ Client ID/API key/Checksum key trong `.env` thuộc đúng kênh đang sửa trên dashboard. Chưa xác minh danh tính kênh trên dashboard với Client ID của `.env`, nên lệch kênh/khóa chỉ là giả thuyết, không phải kết luận.

Audit đã gọi `/confirm-webhook` để xác nhận lại URL cấu hình; không gọi API tạo link thanh toán, chuyển tiền, hủy/refund hoặc supplier purchase. Confirmation có thể gửi lại mẫu webhook và đi qua inbox/dedupe. Test dùng schema database cô lập. Không sửa credentials, mode, maintenance hoặc source runtime.

Nguồn payOS: [Webhook](https://payos.vn/docs/du-lieu-tra-ve/webhook/), [API confirm-webhook](https://payos.vn/docs/api/), [Kiểm tra signature](https://payos.vn/docs/tich-hop-webhook/kiem-tra-du-lieu-voi-signature/), SDK cài tại `@payos/node@2.0.5`.
