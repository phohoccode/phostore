# P02 Customer auth/dashboard audit — 2026-11-15

## Kết luận

**CONDITIONAL GO cho code local; chưa đủ bằng chứng để bật production OIDC.**

Các đường biên chính đã đúng: `customers.id` là owner duy nhất của đơn; Supabase UUID, Google subject, Telegram OIDC subject và Telegram Bot numeric ID nằm trong các namespace riêng; dashboard không nhận `customer_id` từ browser; không có merge theo username hoặc email chưa xác minh. Các test ownership, IDOR, pagination, identity conflict và Telegram link đều đạt.

Hai rủi ro cần xử lý trước khi gọi là hoàn tất P02 là refresh race và giả định provider Telegram OIDC. Browser/provider thật chưa được xác minh trong workspace này.

## Đã PASS

| Hạng mục | Bằng chứng |
|---|---|
| Phân biệt identity | `customer_identities` có unique `(provider, provider_subject)`; `0038` giữ `TELEGRAM_BOT` riêng, `0039` thêm `GOOGLE`. Xem [0038](../supabase/migrations/0038_customer_auth_identity.sql:6) và [0039](../supabase/migrations/0039_customer_google_identity.sql:5). |
| Không merge heuristic | `provisionSupabaseIdentityWithProvider`/`linkVerifiedSupabaseAndProvider` khóa theo subject và trả `ACCOUNT_MERGE_REVIEW_REQUIRED` khi owner khác; không truy vấn username/email để chọn owner. Xem [customer-auth.ts](../packages/database/src/customer-auth.ts:193) và [customer-auth.ts](../packages/database/src/customer-auth.ts:369). |
| Telegram Bot link xác minh hai phía | Challenge hash, expiry, consume một lần, HMAC proof từ Bot và `ctx.from.id`; conflict không re-parent customer/order. Xem [customer-auth.ts](../apps/admin/src/lib/server/customer-auth.ts:579), [customer-auth.ts](../apps/bot/src/index.ts:121), [customer-auth.ts](../packages/database/src/customer-auth.ts:611). |
| Dashboard authorization/IDOR | Fastify hook lấy identity từ bearer verifier; mọi query customer dùng `o.customer_id=$1::uuid`; detail/delivery/download của owner khác trả cùng not-found envelope. Xem [server.ts](../apps/api/src/server.ts:379), [customer-dashboard.ts](../apps/api/src/customer-dashboard.ts:244). |
| Pagination | `page` 1..100000, `limit` 1..100; thứ tự ổn định `created_at DESC, id DESC`; count/list cùng predicate và `LIMIT limit+1`. Xem [server.ts](../apps/api/src/server.ts:430), [customer-dashboard.ts](../apps/api/src/customer-dashboard.ts:284). |
| Session cookie/CSRF | Production dùng `__Host-customer_auth`, HttpOnly, Secure, SameSite=Lax; bearer/refresh token được mã hóa server-side; logout revoke hash và xóa cookie. Xem [customer-auth.ts](../apps/admin/src/lib/server/customer-auth.ts:336), [customer-auth.ts](../apps/admin/src/lib/server/customer-auth.ts:462). |
| Trạng thái paid/delivery | Paid + purchase succeeded + delivery pending được chiếu thành `PROCESSING`, không phải payment review; test đã đạt. Xem [customer-dashboard.ts](../apps/api/src/customer-dashboard.ts:317) và `customer-dashboard.test.ts`. |

## Findings còn lại

### F1 — Refresh session race (Medium, đã xác nhận từ code)

`readCustomerSession` đọc record rồi, khi còn dưới 60 giây, mọi request đồng thời đều gọi Supabase refresh và sau đó ghi đè bằng `touchSession`. Không có advisory lock, lease hoặc compare-and-swap ở [customer-auth.ts](../apps/admin/src/lib/server/customer-auth.ts:390) và [customer-auth.ts](../packages/database/src/customer-auth.ts:513).

Nếu Supabase bật refresh-token rotation, một request có thể refresh thành công còn request kia dùng refresh token cũ, nhận lỗi và gọi `revokeSession`, làm logout nhầm session vừa được refresh. Đây là lỗi availability/UX; race không cho phép đổi owner nhưng có thể làm mất phiên đúng lúc tải dashboard.

**Khuyến nghị:** serialize refresh theo `session_hash` (advisory lock hoặc bảng lease), hoặc CAS theo token/version; chỉ revoke khi xác định refresh thất bại sau khi kiểm tra session chưa được request khác cập nhật.

### F2 — Numeric Telegram OIDC `sub` auto-bridge phụ thuộc provider contract (High nếu contract sai; hiện chưa thể kết luận live)

Code giữ row `TELEGRAM_OIDC` riêng nhưng tự tìm `TELEGRAM_BOT`/`customers.telegram_user_id` khi OIDC `sub` là chuỗi số, rồi gắn cùng `customer_id` tại [customer-auth.ts](../packages/database/src/customer-auth.ts:236). Cách này chỉ an toàn khi Custom OIDC provider đã được xác minh rằng `sub` là immutable Telegram numeric ID do provider cấp, không phải claim có thể tự chọn.

Workspace chưa có browser/provider verification; tài liệu [CUSTOMER_TELEGRAM_OIDC_QA_RESULTS.md](CUSTOMER_TELEGRAM_OIDC_QA_RESULTS.md:10) vẫn ghi **BLOCKED / NO-GO**. Nếu provider không cam kết mapping này, attacker có thể đăng nhập OIDC với numeric subject trùng owner Bot và chiếm quyền xem dashboard/order.

**Khuyến nghị:** trước production, xác minh claim mapping bằng test account thật. Nếu không có bảo đảm bằng văn bản, bỏ auto-bridge numeric `sub` và bắt buộc two-sided Bot challenge cho liên kết OIDC ↔ Bot.

### F3 — Google/Telegram callback không có app-side one-time state/nonce (Low–Medium, defense-in-depth)

Signup/recovery có `customer_auth_states` và consume atomically, nhưng `beginGoogleLogin`/`beginTelegramLogin` chỉ lưu PKCE verifier cookie; callback chọn flow từ query `provider` và không consume state/nonce app-side ([customer-auth.ts](../apps/admin/src/lib/server/customer-auth.ts:534), [route.ts](../apps/admin/src/app/auth/callback/route.ts:26)). Luồng hiện dựa vào Supabase broker state/nonce và PKCE, nên chưa chứng minh được exploit trực tiếp; tuy nhiên callback contract không tự kiểm tra browser transaction và không có replay audit ở app layer.

**Khuyến nghị:** tạo state ngẫu nhiên hash trong DB/cookie, bind provider + mode + customer session, consume một lần trước exchange; kiểm tra nonce/issuer/audience từ trusted token response.

### F4 — Auth provider calls không có timeout (Medium availability)

`createCustomerVerifier` gọi Supabase `/auth/v1/user` bằng `fetch` không có `AbortSignal.timeout` tại [customer-auth.ts](../apps/api/src/customer-auth.ts:13); helper Supabase của Next cũng không đặt timeout tại [customer-auth.ts](../apps/admin/src/lib/server/customer-auth.ts:170). Khi Supabase treo, request dashboard có thể giữ connection đến khi upstream/runtime timeout thay vì trả `503` có giới hạn.

**Khuyến nghị:** timeout ngắn cho verify (ví dụ 3–5 giây), timeout riêng cho token exchange/refresh, và metric phân biệt timeout với token bị từ chối.

### F5 — Checkout legacy fail-open nếu verifier không được cấu hình (Medium theo deployment)

`requireWebsiteCustomer` trả `null` khi `options.verifyCustomer` không tồn tại tại [server.ts](../apps/api/src/server.ts:352), sau đó `/checkout` và `/checkout/:token` tiếp tục nhánh public legacy tại [server.ts](../apps/api/src/server.ts:635). Dashboard `/customer/*` vẫn fail closed, nhưng deployment quên gắn verifier sẽ không có customer ownership cho checkout/status.

**Khuyến nghị:** production readiness phải fail startup nếu Customer API/website checkout bật mà thiếu verifier; chỉ cho phép public legacy mode qua cờ cấu hình được kiểm tra rõ ràng.

### F6 — Rate limit phụ thuộc ingress làm sạch `X-Forwarded-For` (Low–Medium)

`customerRateLimitKey` ưu tiên `x-forwarded-for` đầu tiên tại [customer-auth.ts](../apps/admin/src/lib/server/customer-auth.ts:142). Nếu app nhận request trực tiếp hoặc proxy không overwrite header, client có thể đổi header để né per-IP limiter.

**Khuyến nghị:** chỉ dùng IP do trusted proxy truyền qua hoặc rate-limit bổ sung theo email/provider action; kiểm tra header tại ingress.

## Bất nhất tài liệu cần sửa

[CUSTOMER_AUTH_CONTRACT.md](customer-auth/CUSTOMER_AUTH_CONTRACT.md:39) nói OIDC `sub` “never cast to a numeric Bot ID”, trong khi repository hiện cố ý auto-bridge numeric subject. Hai tài liệu phải thống nhất trước release để tránh triển khai sai policy.

## Test evidence

- `pnpm --filter @sumistore/api exec tsx --test src/customer-dashboard.test.ts` — **5/5 PASS**: ownership, pagination/filter, IDOR, paid-awaiting-delivery, auth gate, download.
- `pnpm --filter @sumistore/database exec tsx --test src/customer-auth-migration.test.ts` — **4/4 PASS**: identity uniqueness/conflict, Bot challenge, numeric/opaque Telegram OIDC mapping.
- `pnpm --filter @sumistore/customer exec tsx --test src/index.test.ts` — **14/14 PASS**: Telegram ownership/order lookup, canonical download, pagination and profile retention.
- Customer auth/admin focused tests — **31/31 PASS**.
- Typecheck/lint: API, Admin, Database **PASS**.
- Full package suites were not treated as a clean P02 gate in this shell: direct unisolated runs hit intentional environment guards (`P05_FIXTURE_PRODUCTION_FORBIDDEN`, `ISOLATED_TEST_REQUIRED`) and one unrelated admin polling test failure. The isolated P02 tests above are the relevant evidence.

## Release decision

Giữ Google/Telegram production flags tắt cho đến khi có browser test với tài khoản test thật, xác minh Supabase redirect/provider claim mapping, và sửa/triage F1. Không cần sửa dữ liệu production hoặc tạo payment/order thật để hoàn thành audit này.
