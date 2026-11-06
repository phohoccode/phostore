# P10 bảo mật và QA

## Cập nhật frontend origin

Chủ shop xác nhận tunnel PAYMENT_RETURN_URL là API và yêu cầu mặc định frontend local khi chưa có tunnel frontend. CUSTOMER_WEB_BASE_URL là cấu hình riêng mới, không fallback payment/API. Development (NODE_ENV và APP_ENV đều không production) mặc định http://localhost:3000; cho phép đúng localhost/127.0.0.1 cổng 3000 với cookie customer_dev_* HttpOnly/SameSite=Strict, Secure=false. Production vẫn chỉ HTTPS với __Host-* Secure cookies, không mặc định local. Origin equality và CSRF giữ nguyên cho cả hai. Link đã gửi trước thay đổi không tự cập nhật; restart Bot/Next rồi /donhang để tạo link mới. Các mô tả Secure/HTTPS bên dưới áp dụng production; ngoại lệ dev này được chủ shop yêu cầu riêng.

## Mô hình truy cập

Bot chỉ cấp link từ private ctx.from.id đã qua middleware, update dedupe/rate limit và query đơn thật. Query link kiểm tra cả customer Telegram ID và orders.owner_telegram_snapshot. Link có CSPRNG 32 bytes, TTL 10 phút; DB lưu SHA-256 và order/customer/owner binding, không lưu raw token. Cấp link mới thu hồi link chưa dùng của cùng order; unique index và advisory lock chống phát hành đua. Redemption khóa row trong transaction, chỉ một request thành công.

Token nằm trong fragment, không query/path. GET landing/GET session không redeem. Gemini UI phải xóa fragment trước tương tác, giữ memory, và chỉ POST khi bấm xác nhận. Không có thông tin đơn trước xác nhận. Cấp cookie __Host-customer_session HttpOnly/Secure/SameSite=Strict/Path=/, TTL 30 phút. Session lưu hash, grants từng order; reload/multiple tabs sau redeem dùng cùng session, không mở quyền toàn bộ lịch sử. Mọi detail/download recheck session expiry/revoke, grant, customer_id và owner snapshot. Nonexistent và order ngoài quyền cùng NOT_FOUND 404.

CSRF bootstrap cookie riêng HttpOnly/Secure; POST cần header token khớp và Origin bằng CUSTOMER_WEB_BASE_URL.origin cấu hình. Không tin Host/X-Forwarded-Host để dựng URL/authorize. Không bật CORS. Config origin từ URL existing của shop, bắt buộc public HTTPS, chặn localhost/IP/local domains và supplier domain. Chỉ redirect path do backend tạo; không nhận next/owner/recipient từ client. Bot dùng text_link entities + plain text, không HTML parse mode, title/code bounded và timezone Asia/Ho_Chi_Minh.

**Giới hạn quan trọng:** capability link không xác thực danh tính Telegram độc lập. Ai có link chuyển tiếp có thể redeem trước chủ mua. Sau redeem, session được ràng buộc dữ liệu owner trong DB, nhưng không chứng minh người cầm trình duyệt là chủ Telegram. Muốn mạnh hơn cần Telegram Login/Mini App initData trong một thay đổi riêng; repo chưa có flow đó. Một lần xác nhận “Mở đơn” trên landing bảo vệ khỏi GET/previews, không yêu cầu nhập mã đơn. Browser mở đồng thời hai link trước khi cookie đầu tiên được thiết lập có thể tạo hai session; nên mở lại danh sách Telegram lấy link mới nếu mất grant do cookie race.

## ZIP và privacy

Web endpoint chỉ read fulfillment P09; không import engine từ root package, không gọi supplier/payos/Telegram. Import subpath fulfillment/zip-delivery, decrypt AES-GCM với AAD order:owner và current key version. Download yêu cầu PAID + PURCHASED + DELIVERED + refund NONE + ZIP_V1 + encrypted fulfillment cùng owner/DELIVERED + ZIP SENT/message_id dương + mọi part SENT. P08 legacy luôn zipAvailable=false. Uncertain → DELIVERY_UNCERTAIN, chưa giao → NOT_DELIVERED. Key mismatch/invalid payload → ZIP_UNAVAILABLE, không tiết lộ exception.

ZIP chỉ RAM, dùng planner P09 và exact N files; không public URL/storage, không reset outbox hay mua lại. Response attachment, no-store/private, no-referrer, nosniff và same-origin resource policy. Detail DTO không ciphertext/raw supplier/keys/credential. Audit chỉ action/count/order UUID, không token/session/raw payload. Next request logs không chứa fragment; không log request body. Telegram send errors được giữ fixed codes, link issuance lỗi vẫn hiển thị danh sách không link để /orders không hỏng.

Rate DB: phát hành 10 lần/phút/owner, redeem 20/phút ở bucket web toàn cục (bảo thủ; không tin IP từ proxy chưa xác thực), download 10/phút/session đã tồn tại. Quy mô cao cần cấu hình trusted proxy/rate strategy riêng; không tăng ENV trong P10. Dọn định kỳ link/session quá hạn và rate window cũ bằng vận hành; không xóa grant của session còn hiệu lực. Tables mới RLS/revoke PUBLIC/anon/authenticated, chỉ trusted backend DB role.

## Vận hành

Migration mới 0021_customer_order_access.sql sau 0020; chỉ áp dụng runtime theo quy trình deployment shop. Phiên làm việc này dùng schema isolated local, không migrate runtime. CUSTOMER_WEB_BASE_URL phải là origin HTTPS shop/tunnel được cấu hình; không dùng supplier/API backend URL. Next customer route không dùng AdminShell/RequireAdminAuth; RouteProviders bypass Admin provider chỉ /customer/. Admin route/auth không bị nới quyền.

`pnpm dev` rebuild dist rồi start 4 app. Không chạy để QA vì có thể bật worker/bot live. QA Next riêng trên 127.0.0.1:3317, browser proxy origin HTTPS test tới local server; PostgreSQL schema test riêng, network supplier/Telegram intercepted. Source code import dist cần build trước. Rollback: dừng cấp link, giữ tables, thu hồi sessions/links cần thiết; không drop hoặc đổi payment/fulfillment state. Không dùng rollback này để hồi sinh token đã tiêu thụ.

## QA evidence

Backend QA hoàn tất; browser QA đang chờ UI Gemini. Không coi test handler/DTO là bằng chứng browser E2E.

```powershell
$env:TEST_DATABASE_URL='postgresql://sumistore:sumistore_dev_only@127.0.0.1:54329/sumistore'
$env:NODE_ENV='test'
$env:PURCHASE_RUNTIME_MODE='disabled'
pnpm typecheck
pnpm lint
$env:ADMIN_BUILD_DIR='.next-p10'
pnpm build
pnpm -r --no-bail --if-present test
pnpm --filter @sumistore/admin exec tsx --tsconfig tsconfig.json --test __tests__/customer-orders.test.ts
# Chỉ sau khi Gemini hoàn tất hai page:
node tests/p10-browser.mjs
```

| Check | Kết quả hiện tại | Evidence |
|---|---|---|
| Typecheck | PASS | .qa-p10-typecheck.log |
| Lint root | PASS | .qa-p10-lint.log; root không lint toàn bộ Admin UI, Next build kiểm tra riêng |
| Build workspace | PASS | .qa-p10-build.log, ADMIN_BUILD_DIR=.next-p10 tránh cache .next đang dùng; thời điểm chưa có hai page UI |
| Full regression | PASS 286/286 | .qa-p10-all.log: security 3/config 9/admin-server 11/payos 10/database 8/supplier 24/catalog 13/customer 9/payments 18/fulfillment 20/Bot 36/API 36/Admin 52/worker 37 |
| Final access checks | PASS 9/9 | .qa-p10-access.log, sau guard body download và positive message IDs |
| Diff whitespace | PASS | git diff --check |
| Browser click/download | NOT_RUN | Chờ Gemini page; chưa có browser evidence |
| Live Telegram/public tunnel | NOT_RUN | Không live Telegram send/purchase; HTTPS configured deployment chưa kiểm chứng |

- Hiện đã chạy isolated customer/Bot/Admin suites: 97/97 (customer 9, Bot 36, Admin 52), gồm 9 test access/BFF P10 và 3 test Bot/presenter P10.
- Test mới: đúng owner/grants, 10 link, anonymous/foreign order, expired/revoked session, expired/revoked/used link, concurrent one-time redemption, GET bootstrap không consume, multiple-tab/reload API, CSRF/origin, HTTPS validation, rate limit, literal HTML, 4096 bound, VN time/price, pending/paid/expired/reconciling/uncertain/P08/download-key-failure.
- Browser harness `tests/p10-browser.mjs`: đang chờ UI, dùng /orders thực qua createBot + intercepted Telegram API → click entity trên browser fixture → real Next routes/session/DB → ZIP. Không gọi đó là thử nghiệm trên Telegram app live.
