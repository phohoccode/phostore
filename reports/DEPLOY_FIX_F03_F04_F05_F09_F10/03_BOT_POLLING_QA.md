# F04 — Bot polling

## Root cause và thay đổi

Compose trước ép polling false và chọn webhook trong khi webhook processing chưa hỗ trợ. Hiện chọn **polling V1**, opt-in qua profile + flag; default vẫn false. Webhook API giữ 503 rõ ràng, payOS webhook không bị thay đổi.

Đường thật: Compose → `apps/bot/dist/index.js` → parse ENV → runtime pool/schema → `createBot` → advisory session lock → getMe/getWebhookInfo read → getUpdates → persisted claimUpdate → CustomerRepository → command/callback → Telegram response. Không thêm fixture vào runtime. Startup không tự set menu/deleteWebhook; commands sync qua Admin explicit có audit.

## Bằng chứng cô lập

- `apps/bot/src/polling-runtime.test.ts`: chạy polling loop thật với grammY API boundary intercepted; /start, callback support và lặp cùng update ID. Chỉ hai update được ghi `telegram_updates`; response không lặp cho /start duplicate.
- Stop trong lúc callback response còn đang xử lý: process thứ hai chưa lấy được advisory lock. Sau drain mới release, restart/reacquire được. Dùng stop handler cùng đường `runBot` nối SIGTERM.
- `p03.test.ts`: token/mode/repository/lock thiếu, active webhook, consumer thứ hai, callback validation/private ownership và DB dedupe. Đã cập nhật assertion error code theo runtime contract.
- Docker production entrypoint được chạy với test token trên mạng internal và Telegram TLS adapter: `/start` + callback được thực sự handle, health chỉ ready sau getUpdates. [compose evidence](evidence/compose-acceptance.json) ghi update count và result từng bước.
- Bot disabled exit 0, Compose on-failure bounded không lặp normal exit. Enabled thiếu config fail-closed. Active webhook trả `TELEGRAM_WEBHOOK_CONFLICT`, counter deleteWebhook phải 0.
- 401/403/409 polling từ chối; lỗi tạm backoff và tối đa ba vòng retry; 429 tôn trọng retry_after giới hạn 300 giây. AbortSignal dừng long poll/backoff. Không log token hoặc raw Telegram exception.

Kiểm thử 429 presentation/retry vẫn nằm trong Bot regression hiện có; không tuyên bố đã load/soak production hoặc chứng minh mọi retry_after ngoài đời.

## Hành động Operator

Provision token + callback secret, chọn đúng DB có session lock (tránh transaction pooler), đúng một consumer/token, kiểm tra webhook hiện hữu, rồi mới opt-in polling sau khi các launch gate được duyệt. Real Telegram inbound/getMe với token LIVE không được chạy trong acceptance này. Menu commands và remote webhook change cần thao tác explicit riêng.

Kết luận phạm vi source/isolated/Docker xem [00](00_EXECUTIVE_RESULT.md). Đây không phải chứng nhận Bot LIVE online 24/7.
