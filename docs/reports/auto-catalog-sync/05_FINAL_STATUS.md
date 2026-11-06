# Final status

| Acceptance criterion | Trạng thái | Ghi chú |
|---|---|---|
| Scheduler thật trong Worker/DB, không chỉ UI | PASS | durable queue + lease + advisory lock |
| Chu kỳ lưu DB, đổi không cần restart | PASS | API patch và Worker đọc mỗi tick |
| Auto run không click manual, `trigger=scheduled` | PASS | runtime local read-back, 500 sản phẩm |
| Partner GET, pagination, timeout/retry | PASS | adapter hiện có + Catalog tests |
| Idempotency/lock/multi-instance/restart path | PASS | tests và queue lease |
| Không ghi đè sale price/isPublished | PASS | Catalog suite 13 tests |
| Admin hiển thị cycle/status/heartbeat | PASS (code) | browser end-to-end BLOCKED bởi Supabase login |
| Bot/Dashboard đọc DB thật | PASS (code/tests) | không dùng mock runtime |
| Disabled/missing credential không crash API/Admin | PASS | fail-closed runtime factory |
| Browser Settings save/reload | BLOCKED | Supabase credential hiện tại không đăng nhập được |
| Payment/purchase không bị gọi | PASS | runtime QA chỉ GET; purchase disabled trong QA |

Các thay đổi hiện **chưa commit và chưa push**. Runtime production với credential thật và browser login cần operator chạy lại sau khi cung cấp phiên Supabase hợp lệ; không dùng fixture để nâng trạng thái này thành PASS.
