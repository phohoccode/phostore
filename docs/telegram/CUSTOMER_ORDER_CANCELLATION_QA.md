# QA hủy đơn khách hàng

## Lệnh và kết quả

| Kiểm tra | Lệnh | Kết quả |
|---|---|---|
| TypeScript | `pnpm typecheck` | PASS |
| Payment suite | `pnpm --filter @sumistore/payments test` | PASS |
| Bot suite | `pnpm --filter @sumistore/bot test` | PASS (71 tests) |
| API cancellation | `pnpm --filter @sumistore/api exec tsx --test src/customer-cancellation.test.ts` | PASS |
| Migration/guards | `pnpm --filter @sumistore/database exec tsx --test src/customer-cancellation-migration.test.ts` | PASS |
| Diff whitespace | `git diff --check` | PASS |
| Full monorepo test | `pnpm test` | FAIL: existing polling-runtime test timed out while the bot suite ran concurrently; no cancellation assertion failed |

Payment tests cover policy matrix, owner/tamper, two pools/double click, timeout/HTTP errors/malformed/NOT_FOUND/UNKNOWN/binding/partial-paid, provider success + DB failure recovery, GET PAID, webhook race, late receipt, expiry, create 231 and recovery budget. Bot tests cover callback grammar, confirmation/keep/confirm/idempotency, owner isolation and protected messages. API tests cover unauthorized access and Admin Orders/Payments projections.

## Giới hạn và lỗi môi trường

Không tạo hoặc hủy payment live, không gọi Supabase production và không kiểm thử Telegram thật trong phiên này. Provider behavior được kiểm thử bằng test adapter/fake. `pnpm test` dừng vì kiểm thử polling-runtime hiện có vượt timeout khi chạy cùng toàn bộ workspace; kiểm thử đó chạy riêng đã pass 3/3. Đây là giới hạn timing của full-suite, không phải failure của các test cancellation.

## Manual QA đề xuất

Trên staging với payOS sandbox: tạo một pending order, mở từ `/orders`, xác nhận hủy một lần và double-click; kiểm tra remote link, DB state, không có worker job và QR cũ bị chặn. Gửi callback từ user khác và mã bị sửa; xác nhận không lộ detail. Gửi signed PAID race và webhook retry; xác nhận chỉ một purchase/delivery job. Kiểm tra expired/paid/delivered/refund/review không có nút hủy.

## Verdict

**CONDITIONAL GO**: code và kiểm thử cô lập đã pass; cần CI lint/build/full suite và manual staging payOS/Telegram trước deploy hoặc push production. Commit này không tạo payment live, không đổi dữ liệu production và không push remote.
