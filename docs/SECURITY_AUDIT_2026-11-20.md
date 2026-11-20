# Báo cáo audit bảo mật PhoStore — 2026-11-20

> Các phát hiện dưới đây mô tả thời điểm audit. Bản sửa source/config và kết quả kiểm chứng được theo dõi tại [SECURITY_REMEDIATION_2026-11-20.md](SECURITY_REMEDIATION_2026-11-20.md); chưa áp dụng migration/deploy production.

## Phạm vi và cách kiểm tra

Audit này là **read-only** trên toàn workspace và một số GET không xác thực tới `https://phostore.shop`. Không thực hiện đăng nhập, gửi POST mua hàng/thanh toán/refund, fuzzing, exploit traffic, truy cập database production hay thay đổi VPS. Phạm vi gồm: dependency supply-chain, secrets/config, authentication/session/CSRF, Admin BFF/API authorization, customer auth, payment/fulfillment, upload/download, database/RLS/migrations, Docker/Nginx và browser caching.

Bằng chứng máy được lưu ở `.qa-artifacts/security-audit/` (ignored): `dependency-audit.json`, `public-probes.json`, `secret-pattern-hits.json` và log test. Không chứa token/cookie/secret thật.

## Kết luận điều hành

Chưa thấy đường truy cập Admin/customer khi chưa xác thực, lộ secret thật trong repository, CORS mở rộng, lộ `.env`/`.git`, hay lỗi IDOR rõ ràng trong các route đã kiểm thử. Các luồng payment signature, quote/customer binding, refund verification, artifact ownership, OAuth state+PKCE và RLS/revoke trong migration có nhiều lớp bảo vệ.

Tuy nhiên, chưa nên coi website đã đạt mức production security hoàn chỉnh. Có **4 finding cần xử lý trước hoặc ngay sau release**, trong đó dependency Next/sharp cần ưu tiên cao nhất. Có thêm các finding hardening và các điểm chưa thể xác minh vì không có quyền VPS/DB production.

## Findings cần ưu tiên

### SEC-01 — Dependency Next.js/sharp còn nhiều advisory nghiêm trọng (P1, confidence cao)

**Bằng chứng:** `pnpm audit --prod --json` ngày 2026-11-20 ghi nhận 34 advisory trên 333 dependency: 3 critical, 15 high, 14 moderate, 2 low. Runtime đang dùng Next `14.2.35` (khai báo `^14.2.24`) và sharp `0.34.5`.

Các nhóm đáng chú ý:

- Next Image Optimization: AVIF/SVG RCE và DoS, patched ranges yêu cầu Next `>=15.5.24` hoặc `>=15.5.28` tùy advisory.
- Next App Router/Server Actions và response handling: nhiều DoS/response-disclosure advisory; mức áp dụng phụ thuộc route thực tế và reverse proxy.
- sharp/libvips/libheif/librsvg: advisory high; bản sửa yêu cầu sharp `>=0.35.4`/`>=0.35.5` tùy thư viện. Đây là đường xử lý ảnh, không phải bản thân sharp tự mở network socket.
- zod advisory memory DoS: đường dẫn `apps__api>zod`, cần đánh giá schema có array không giới hạn và body limit.
- PostCSS advisory chủ yếu đi qua build path `apps__admin>next>postcss`; chưa có bằng chứng CSS không tin cậy được đưa vào runtime service.

**Đánh giá:** Đây là tồn đọng dependency thật, nhưng nhãn “critical” không tự chứng minh VPS Linux bị RCE. Advisory Windows-hosted không áp dụng trực tiếp nếu production chạy Linux; AVIF/SVG chỉ đáng khai thác nếu endpoint optimizer nhận được input phù hợp. Không chạy `audit fix --force` vì có thể nâng major gây thay đổi tương thích.

**Ưu tiên:** kiểm thử nâng Next lên bản đã vá và sharp lên bản đã vá trong branch riêng; kiểm tra lockfile, Image Optimizer remotePatterns, Docker image và regression trước deploy. Nếu chưa nâng được, hạn chế/disable optimizer AVIF/SVG và theo dõi egress/resource.

### SEC-02 — Rate limit customer auth dùng chung bucket khi Compose production giữ hops=0 (P1, confidence cao)

**Bằng chứng mã nguồn:** `apps/admin/src/lib/server/customer-auth.ts:130-167` dùng `CUSTOMER_AUTH_TRUSTED_PROXY_HOPS`; mặc định `0` biến mọi request thành `login:unknown`/`register:unknown`/`forgot-password:unknown`. Counter durable trong DB giới hạn 12 lần/phút/action.

**Bằng chứng triển khai:** `.env.production.example:117` đặt `CUSTOMER_AUTH_TRUSTED_PROXY_HOPS=0`, nhưng `compose.production.yml` phần `admin.environment` không truyền biến này. Nginx hiện ghi đè `X-Forwarded-For` bằng `$remote_addr` (`deploy/nginx.production.conf:23`), nên cấu hình production có thể dùng đúng IP proxy nếu topology được xác nhận.

**Tác động:** một client có thể tiêu hết 12 lượt của bucket chung, làm login/register/forgot-password của người dùng khác bị từ chối trong cửa sổ một phút. Đây là availability/authentication DoS, không phải bypass đăng nhập.

**Khắc phục:** đưa biến vào Compose và đặt giá trị theo số proxy thực sự tin cậy; chỉ tin suffix do proxy kiểm soát, không tin X-Forwarded-For tùy ý từ Internet. Thêm test integration hai IP khác nhau qua proxy thật, và alert khi bucket `unknown` tăng bất thường.

### SEC-03 — Customer login/register/recovery nhận JSON nhưng không ràng buộc Origin/Content-Type (P1, confidence trung bình-cao)

**Bằng chứng:**

- `apps/admin/src/app/api/customer/auth/login/route.ts:11-16`
- `.../register/route.ts:11-16`
- `.../forgot-password/route.ts:10-14`

Các route gọi `request.json()` nhưng không kiểm tra `Origin`, `Sec-Fetch-Site` hoặc bắt buộc `Content-Type: application/json`. Cookie session được set `SameSite=Lax` (`customer-auth.ts:386-394`). Một HTML form cross-site có thể gửi `text/plain` với nội dung được định dạng thành JSON và khiến trình duyệt nạp session của tài khoản do attacker chọn. Đây là login CSRF nếu browser form PoC được xác nhận; route-level acceptance là bằng chứng trực tiếp, còn khả năng cookie được lưu trong mọi browser policy cần xác minh bằng test browser cục bộ.

**Tác động:** nạn nhân có thể bị đăng nhập nhầm vào tài khoản attacker, sau đó nhập dữ liệu/đặt hàng vào tài khoản đó. Register/forgot-password còn có nguy cơ bị lạm dụng email/side effect cross-site.

**Khắc phục:** dùng helper chung yêu cầu `Content-Type` chính xác cho JSON và kiểm tra exact public Origin hoặc `Sec-Fetch-Site` an toàn cho mọi customer auth POST; giữ thông báo lỗi generic. Thêm Playwright test cross-site form và same-origin positive case. Không áp dụng nhầm cơ chế này cho OAuth callback GET.

### SEC-04 — Đổi mật khẩu không thu hồi các customer session cũ (P1, confidence cao)

**Bằng chứng:** `apps/admin/src/lib/server/customer-auth.ts:859-875` xác thực session hiện tại, gọi Supabase `PUT /auth/v1/user`, rồi chỉ `setPasswordCredential(...)`. Không có `revokeSession` theo customer, revoke-all token, hoặc invalidation provider session.

**Tác động:** nếu session cookie/bearer đã bị đánh cắp, đổi mật khẩu không cắt ngay phiên đó; phiên còn dùng được tới khi TTL/access expiry và các kiểm tra local còn hợp lệ. Đây là containment gap sau sự cố, không phải tự thân account takeover; attacker vẫn cần session hợp lệ trước đó.

**Khắc phục:** sau đổi mật khẩu, revoke mọi `customer_auth_sessions` của customer rồi tạo lại phiên hiện tại, hoặc dùng generation/version để buộc phiên cũ hết hiệu lực; đồng bộ sign-out provider nếu chính sách cần. Thêm test hai phiên, đổi mật khẩu, xác nhận phiên cũ bị từ chối.

### SEC-05 — Thiếu security headers trên public site và API (P2, confidence cao; đã thấy live)

**Bằng chứng live:** `.qa-artifacts/security-audit/public-probes.json` cho `/` 200 nhưng không có CSP, HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy hay Permissions-Policy. `/api/ready` cũng không có HSTS/frame/nosniff. Nginx `deploy/nginx.production.conf` không thêm các header này. Admin/customer paths có một phần headers trong `apps/admin/next.config.mjs`, nhưng không áp dụng sitewide.

**Tác động:** giảm lớp phòng thủ XSS/clickjacking/MIME sniffing/referrer leakage; không phải bằng chứng có XSS exploitable. HSTS cần bật sau khi chắc chắn toàn bộ hostname chạy HTTPS.

**Khắc phục:** thêm CSP theo inventory script/asset thực tế (report-only trước), `Strict-Transport-Security` trên HTTPS, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, và frame protection cho public pages/API phù hợp. Kiểm thử checkout/OAuth/Next image sau khi bật CSP.

### SEC-06 — Public readiness endpoint tiết lộ trạng thái cấu hình tối thiểu (P3, confidence cao)

**Bằng chứng live:** `/api/ready` trả `{"status":"ready","service":"admin","capabilities":{"p10Zip":"CONFIGURED"}}` không cần auth.

**Tác động:** thông tin thấp, không thấy secret. Có thể giúp fingerprint deployment; nên giới hạn internal/loopback hoặc trả response tối thiểu nếu không cần health check public.

## Hardening / rủi ro cần theo dõi

- `apps/admin/src/lib/server/admin-bff-policy.ts:84-88` cho phép Origin vắng mặt trong helper; mutation sau đó đi qua `protectMutation` và CSRF, nên chưa chứng minh bypass. Giữ test regression cho từng mutation.
- `apps/admin/src/lib/server/admin-bff-policy.ts:30-38` đọc `request.arrayBuffer()` trước khi kiểm tra 5 MB. Nginx đang giới hạn 64 KB (`deploy/nginx.production.conf:11`), nên production hiện được proxy bảo vệ nhưng giới hạn không đồng nhất với contract upload 5 MB và app vẫn có thể cấp phát full body ở boundary khác. Cần streaming/byte cap trước khi buffer.
- Compose có non-root, loopback ports, immutable image tag và secret env runtime; chưa có `cap_drop`, `no-new-privileges`, `read_only`/tmpfs. Đây là hardening thấp, không phải exploit đã chứng minh.
- Public Next Image remotePatterns gồm Supabase product-images theo hostname exact và `https://sumistore.me` rộng hơn. `dangerouslyAllowSVG` không bật; upload app chỉ nhận JPEG/PNG/WebP rồi reencode WebP. Cần quyết định có còn cần hostname legacy rộng không.
- `.env`/`.env.production` local không tracked và secret scan không thấy key thật/private key/Telegram token; điều này không chứng minh secret store/VPS không bị lộ. Không thấy default session key trong production code path.
- RLS/revoke được áp dụng rộng trong migrations và `PUBLIC/anon/authenticated` bị revoke; runtime dùng privileged app role nên vẫn cần kiểm tra grants/role thật trên production DB. Chưa truy cập DB production.

### SEC-07 — Ba bảng Telegram navigation được tạo sau foundation nhưng không bật RLS/revoke (P2, confidence cao về code; tác động production cần xác minh grants)

**Bằng chứng:** `supabase/migrations/0030_telegram_navigation_sessions.sql` tạo `telegram_navigation_sessions` không có `ENABLE ROW LEVEL SECURITY`; `supabase/migrations/0059_telegram_navigation_lifecycle.sql` tạo `telegram_navigation_messages` và `telegram_navigation_updates` cũng không bật RLS/revoke. Kiểm tra migration trên schema PostgreSQL cô lập cho thấy cả ba bảng có `relrowsecurity=false`; chúng chứa `chat_id`, `owner_telegram_id`, message/update identifiers.

**Tác động:** nếu role `anon`/`authenticated` hoặc Data API của Supabase có grant kế thừa, dữ liệu định danh Telegram có thể bị đọc hoặc sửa trực tiếp, vượt qua các route app. Chưa kết luận đã public vì grants/schema exposure production chưa được truy vấn.

**Khắc phục:** thêm migration bật RLS và revoke explicit cho cả ba bảng, kiểm tra `aclexplode`/PostgREST exposure trên production, và chỉ cho app role cần thiết quyền truy cập. Bổ sung test migration để ngăn bảng mới thiếu RLS/revoke.

## Các kiểm tra đạt

- GET không xác thực tới website: Admin catalog và customer orders trả 401; `.env` và `.git/config` trả 404; không thấy ACAO mở rộng.
- Public catalog không trả `supplierCostVnd`, `costPriceVnd` hay ciphertext; `purchaseRequirements` là DTO yêu cầu nhập liệu, không phải secret.
- Admin BFF cấm browser Authorization, chặn path traversal/body bound, kiểm tra session/CSRF/Origin; backend tiếp tục kiểm tra role/Owner.
- Customer redirect local-only; OAuth state one-time + provider/PKCE/session binding; bot-link HMAC/challenge và identity merge có lock.
- Payment payOS signature/webhook, quote/customer binding, ownership của order/download, refund verification, fulfillment evidence/idempotency/reconciliation có test bảo vệ.
- Service worker bypass API/auth/account/checkout/payment và không cache SSR/private responses.
- Migration tests và targeted tests đã chạy: security 5 pass, payOS 18 pass, catalog image/catalog 32 pass, Admin/customer auth/BFF/link 14 pass, database auth/session migration 12 pass. API security selection có 12 pass; 7 test refund atomicity bị test guard `ISOLATED_TEST_REQUIRED` chặn vì chưa bật fixture isolation, không được tính là pass. PoC cục bộ đã xác nhận route login nhận hostile `text/plain` và set session cookie, shared bucket khác IP, session thứ hai còn hợp lệ sau đổi mật khẩu, và image reader đọc hết body trước khi reject. Đây là test local/fake provider, không phải chứng nhận production.

## Việc chưa thể kết luận từ workspace

Chưa có quyền xác minh firewall/security group VPS, TLS certificate chain và HSTS thực tế ở mọi hostname, Docker runtime flags đang chạy, reverse-proxy topology thật, Supabase policies/roles production, backup/restore, secret manager/rotation, authenticated IDOR matrix bằng tài khoản thật, hay performance/DoS dưới tải. Không nên đánh dấu các mục này “đạt” chỉ vì file cấu hình mẫu đúng.

## Kế hoạch xử lý đề xuất

1. **Ngay:** chốt topology proxy và sửa rate-limit bucket; kiểm thử login CSRF bằng browser cục bộ; triển khai revoke-all sau đổi mật khẩu.
2. **Trước release kế tiếp:** nâng Next/sharp/zod theo branch riêng có regression, rà soát image optimizer và PostCSS build path.
3. **Sau đó:** triển khai headers sitewide theo report-only CSP, streaming body limit, readiness internal-only, container hardening.
4. **Trước production sign-off:** chạy authenticated IDOR/RLS matrix, kiểm tra grants/TLS/firewall/rotation trên VPS và lưu log kiểm chứng trong release checklist.

Audit kết thúc ở mức read-only; chưa sửa application, chưa chạy migration production và chưa commit/push thay đổi runtime.
