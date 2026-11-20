# Security remediation — 2026-11-20

Đã xử lý các finding trong [báo cáo audit](SECURITY_AUDIT_2026-11-20.md). Thay đổi chỉ nằm trong source, migration và cấu hình phát hành; chưa chạy migration production hoặc deploy VPS.

## Đã sửa

- **SEC-01:** nâng Next.js lên `15.5.29`, sharp lên `0.35.5`, Zod lên `4.6.7`, PostCSS runtime của Next lên `8.5.23`; cập nhật Vitest/Vite và các override dev để `pnpm audit` không còn advisory.
- **SEC-02:** truyền `CUSTOMER_AUTH_TRUSTED_PROXY_HOPS` qua Compose production, mặc định `1` theo Nginx host hiện tại; bucket `unknown` bị fail-closed ở production. Admin login cũng có rate limit.
- **SEC-03:** mọi customer auth JSON POST kiểm tra Origin, `Sec-Fetch-Site`, Content-Type và giới hạn body khi streaming. Login CSRF đã có test Playwright cục bộ.
- **SEC-04:** đổi mật khẩu thu hồi các session khác, xoay session cookie hiện tại và giữ nguyên thời hạn tuyệt đối.
- **SEC-05:** thêm CSP, frame protection, nosniff, Referrer-Policy, Permissions-Policy, HSTS production và tắt `X-Powered-By`. Nginx host chặn public readiness và cho phép upload ảnh đúng 5 MB.
- **SEC-06:** readiness bị chặn ở Nginx public boundary; response chỉ giữ `status`, không công khai capabilities.
- **SEC-07:** migration `0067_navigation_security.sql` bật RLS và revoke `PUBLIC`, `anon`, `authenticated` cho ba bảng Telegram navigation.
- **Hardening:** image BFF đọc body theo stream và hủy reader ngay khi vượt giới hạn; Compose production bật read-only rootfs, tmpfs giới hạn, `cap_drop: ALL` và `no-new-privileges`.

## Kiểm chứng

- `pnpm audit --prod`: **0 advisory**.
- `pnpm audit` toàn workspace: **0 advisory** sau khi nâng Vite dev tool lên `6.4.5`.
- Admin tests: **267 passed**.
- API: **133 passed**; worker **62**; bot **88**; fulfillment **53**; payments **87**; catalog **72**; database **43**; security/auth targeted **5**.
- Admin production build với Next `15.5.29` và Docker admin image đã thành công.
- Migration RLS test: **1 passed**.
- Nginx config test: `nginx -t` thành công.
- Lint toàn repo còn 29 lỗi có sẵn trong các script browser ngoài phạm vi sửa; không được coi là pass toàn repo.

CSP hiện enforce baseline và giữ inline script phục vụ Next hydration; chính sách script chặt hơn chạy report-only. Chưa chuyển toàn website sang nonce CSP vì việc đó cần kiểm tra riêng ảnh hưởng đến render/cache và hydration.

## Còn cần làm trên production

- Chạy migration `0067_navigation_security.sql` theo runbook sau backup và đối chiếu checksum.
- Xác nhận Nginx thật đang ghi đè `X-Forwarded-For`, app ports chỉ bind loopback và `CUSTOMER_AUTH_TRUSTED_PROXY_HOPS=1` đúng topology.
- Deploy image mới, kiểm tra health, headers public, `/api/ready` và rollback plan.
- Kiểm tra grants Supabase production, TLS certificate, firewall/security group và secret rotation; các mục này không thể xác minh từ workspace.
