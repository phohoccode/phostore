# API V2 contract — Phase 1

Đây là contract mới của Nest V2, không áp dụng ngược lên V1.

## Routes đã triển khai trong Phase 1

| Method             | URL              | Auth                    | Success                                         | Failure                                               |
| ------------------ | ---------------- | ----------------------- | ----------------------------------------------- | ----------------------------------------------------- |
| GET (HEAD tự động) | `/api/v2/health` | public, nội bộ/loopback | 200 `data.status=ok`                            | không truy vấn DB                                     |
| GET (HEAD tự động) | `/api/v2/ready`  | public, nội bộ/loopback | 200 `data.status=ready` khi DB probe thành công | 503 `DEPENDENCY_UNAVAILABLE` nếu thiếu/lỗi/timeout DB |

Success: `{ "data": { "status": "ok" }, "requestId": "<uuid>" }` (ready thay bằng `ready`).

Error: `{ "error": { "code": "INVALID_REQUEST", "message": "Invalid request." }, "requestId": "<uuid>" }`.

Mọi response có `x-request-id`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`. Không chứa connection string, host DB, credentials, role hay capabilities.

- Health/ready không nhận query parameter. Unknown/malformed query ->400.
- GET/HEAD không nhận body: Content-Length >64KiB trả413; body không rỗng hoặc Transfer-Encoding trả400 trước parser. Non-GET/HEAD dưới prefix bị405 trước parser vì Phase1 read-only. Body limit framework cũng giữ64KiB;415 nằm trong error envelope cho tương lai, chưa có route nhận body.
- Unknown route ->404, không fallback sang V1. Route V1 như `/health`, `/admin/*`, `/webhooks/*`, `/checkout*` không được mount trong V2.
- Rate limit ->429 + Retry-After; peer IP từ socket, forwarded headers không tạo identity.
- 500/503 trả thông báo generic, không error stack/DB response/raw request.

## Quy ước cho phase sau — chưa có endpoint

Pagination dự kiến `page>=1`, `limit1..100`, response `items/page/limit/total`; phải được duyệt và ghi contract thật khi triển khai. Chưa có `/api/v2/catalog`, `/suppliers`, `/wallet`, `/orders`, `/checkout`, `/payments` hay `/fulfillment`.

Tiền VND là số nguyên an toàn, giá/discount tính server-side; client không được cung cấp amount có thẩm quyền. Admin/customer ownership và role được xác minh server-side trước khi đọc DTO nhạy cảm.
