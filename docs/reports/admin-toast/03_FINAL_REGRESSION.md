# Admin toast — final regression

Ngày: 06/11/2026 (Asia/Saigon).

## Kiểm tra tự động

- `pnpm --filter @sumistore/admin test` — PASS, 43/43.
- `pnpm --filter @sumistore/admin typecheck` — PASS.
- `pnpm --filter @sumistore/admin lint` — PASS, không warning/error.
- `ADMIN_BUILD_DIR=.next-qa pnpm --filter @sumistore/admin build` — PASS, 14 route.
- `git diff --check` — PASS.
- Browser action QA tổng hợp — PASS_ACTIONS_ONLY, 11/11 action PASS: `.qa-artifacts/sequential-route-qa/admin-toast-isolated/evidence.json`.
- Route sweep desktop/mobile, console/network, live region/keyboard — PASS: `.qa-artifacts/admin-toast/browser-qa.json`.

## Phạm vi hoàn tất

Provider/toaster duy nhất ở root; mapping lỗi tiếng Việt an toàn; pending → success/error cùng ID; dedupe, giới hạn, dismiss; lock mutation; clipboard await; lỗi field vẫn inline; không toast cho GET/navigation/polling bình thường; 2xx chứa `error` và response malformed đều bị reject; không có mock dashboard trong Admin runtime.

Không chạy thanh toán, tạo đơn mua hoặc purchase LIVE. Fixture chỉ nằm trong script QA và schema cô lập.

## Giới hạn QA

- `operational-routes-real.mjs` có FAIL cũ khi mở customer drawer và không chạy tới Settings; không dùng kết quả đó để tuyên bố PASS cho action chưa tới lượt.
- Route sweep kiểm tra live region bằng DOM, chưa kiểm tra với trình đọc màn hình thực tế.
- Không thay đổi business, auth, webhook, payment verification hoặc production ENV.

Trạng thái: **PASS cho phạm vi triển khai Admin feedback/toast**, với các giới hạn trên được ghi rõ.
