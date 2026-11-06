# Runbook vận hành

1. Chạy migration: `pnpm db:migrate` (production chạy migration job riêng, không chạy trong API start).
2. Truy cập Admin → Cài đặt → **Chu kỳ Đồng bộ Danh mục**, chọn Tắt hoặc 5/10/15/30/60 phút, bấm **Lưu cấu hình**. Chỉ owner được sửa.
3. Khởi động Worker: `pnpm --filter @sumistore/worker start` hoặc Compose service `worker`.
4. Cấu hình server-only: `LIVE_READ_ONLY_CONSENT=true`, `SUMISTORE_PARTNER_API_KEY`, origin mặc định `https://sumistore.me`. Đây là GET-only; không bật `PURCHASE_RUNTIME_MODE=live` cho QA.
5. Kiểm tra `GET /admin/settings`: `catalogScheduler.status`, heartbeat, lần thành công gần nhất và lần kế tiếp. `UNAVAILABLE`/heartbeat stale nghĩa là Worker hoặc credential chưa sẵn sàng.
6. Kiểm tra lịch sử `GET /admin/catalog/sync-runs`; run tự động có `trigger=scheduled` hoặc `startup`. Job PostgreSQL nằm trong `worker_jobs`.

Nếu Partner trả 401/403, kiểm tra consent/key/origin. 429/5xx/timeout dùng retry bounded của adapter; run lỗi giữ last-good snapshot. Nếu một instance chết, lease recovery requeue job. Không xóa dữ liệu catalog thủ công để “sửa” partial sync.

Production Compose phải truyền cùng `DATABASE_URL`, Supplier GET credentials và Worker lease settings. Không cần mở Admin tab; không dùng client timer làm scheduler.

