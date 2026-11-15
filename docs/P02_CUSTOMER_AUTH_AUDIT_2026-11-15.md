# P02 Customer auth/dashboard audit — 2026-11-15

## Kết luận

**CONDITIONAL GO cho code local; chưa đủ bằng chứng để bật production OIDC.**

Các ranh giới chính của P02 đã được xử lý: `customers.id` là owner duy nhất của đơn; Supabase UUID, Google subject, Telegram OIDC subject và Telegram Bot numeric ID thuộc các namespace riêng; dashboard không nhận `customer_id` từ browser; không merge theo username hoặc email chưa xác minh. Callback, session refresh/logout, linking, ownership, pagination và dashboard filter đã có kiểm thử hồi quy.

## Các lỗi đã sửa

| Hạng mục | Kết quả |
|---|---|
| Session/cache race | Refresh được serialize theo session row lock; access-token expiry tách khỏi absolute web-session TTL; response cũ sau logout hoặc đổi identity không được ghi lại cache; logout dọn snapshot và các query cache. |
| Callback và PKCE | Google/Telegram dùng app-side one-time transaction, provider marker, verifier được mã hóa và cookie PKCE riêng cho từng tab; callback consume một lần, ràng buộc session khi linking và xóa đúng cookie transaction. |
| Email callback | Register, recovery và resend confirmation đều tạo callback URL từ request hợp lệ và đi qua `/auth/callback`. |
| Telegram identity | OIDC `sub` luôn opaque, kể cả chuỗi số; không còn tự nối OIDC với Bot numeric ID. Nối lịch sử Bot chỉ qua challenge hai phía với bằng chứng `ctx.from.id`. |
| Ownership/IDOR | Query dashboard/order dùng customer identity đã verify ở server; detail, delivery và download của owner khác trả not-found envelope; không nhận owner selector từ client. |
| Dashboard | Count và page dùng cùng predicate trong một statement; thứ tự ổn định `created_at DESC, id DESC`; filter public state có đủ ma trận trạng thái; `PAID` phản ánh payment đã trả trong khi fulfillment có thể còn đang xử lý. |
| Checkout verifier | Website checkout/status fail closed khi thiếu verifier, thay vì rơi về nhánh public; verifier timeout và phân biệt outage với token không hợp lệ. |
| Cleanup/rate limit | Session/state/challenge/rate bucket hết hạn được cleanup bounded trong worker; rate limit lưu DB theo cửa sổ thời gian. |

## Quy tắc identity và session hiện hành

- `customer_id` là business owner ổn định. Supabase UUID, Telegram OIDC `sub`, Telegram Bot ID và Google subject chỉ là provider identities.
- Unique key `(provider, provider_subject)` chặn một identity thuộc nhiều owner. Conflict trả `ACCOUNT_MERGE_REVIEW_REQUIRED`; không tự re-parent order/payment.
- Web session có **absolute TTL** (`CUSTOMER_SESSION_TTL_SECONDS`). Access-token expiry được lưu riêng và refresh không gia hạn absolute deadline.
- Cookie auth là opaque, HttpOnly; token provider được mã hóa server-side; CSRF là double-submit token. Logout revoke session hash và xóa cookie.
- OAuth transaction lưu `app_state` one-time trong DB. Cookie verifier gắn với transaction nên nhiều tab không ghi đè nhau.

## Bằng chứng kiểm thử

- Admin focused: **47/47 PASS** — auth client/context/races/lifecycle, callback replay/cookie forwarding, trusted proxy rate key, link ownership và dashboard client.
- API focused: **11/11 PASS** — dashboard ownership/filter/pagination, checkout verifier và quantity checkout.
- Database focused: **9/9 PASS** — migration, identity conflict/Bot link và session lifecycle/refresh concurrency.
- Typecheck: Admin, API, Worker, Database **PASS**.
- Migration `0042_customer_auth_lifecycle.sql` đã apply và xác nhận trên PostgreSQL local (`pnpm db:migrate`, `pnpm db:where`).

## Giới hạn trước production

- Chưa chạy browser flow với tài khoản Google/Telegram/Supabase thật; cần xác minh redirect allowlist, custom OIDC claims, BotFather configuration và callback trên domain production.
- Migration 0042 chưa apply production và chưa deploy code production.
- Các identity numeric Telegram đã link từ trước không bị tự động tách vì không đủ bằng chứng để quyết định dữ liệu nào hợp lệ; cần migration có kiểm duyệt nếu muốn phân loại lại.
- Rate key mặc định không tin IP header; chỉ đọc từ bên phải của `X-Forwarded-For` khi cấu hình `CUSTOMER_AUTH_TRUSTED_PROXY_HOPS` (bao gồm ingress trực tiếp). Production cần cấu hình đúng số hop, ingress overwrite/append header và chặn truy cập trực tiếp; chưa cấu hình thì các client dùng chung bucket `unknown`.

## Quyết định release

Có thể review và deploy sau khi migration 0042 được apply trước code và hoàn tất live provider QA. Không tạo order/payment thật chỉ để chứng minh audit.
