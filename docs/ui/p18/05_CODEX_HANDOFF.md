# P18 Backend / Codex Handoff Report

## Cam kết Ranh giới Trách nhiệm (Boundaries & Constraints)
Theo đúng chỉ đạo nghiêm ngặt của `P4 — Giới hạn bắt buộc`:
- Gemini **chỉ thực hiện chỉnh sửa trong phạm vi `apps/admin/**`** và tài liệu `docs/ui/p18/`.
- **Tuyệt đối không sửa** `apps/api/**`, `apps/bot/**`, `apps/worker/**`, `packages/payments/**`, `packages/fulfillment/**`, hay bất kỳ database migration nào.
- Giữ nguyên toàn bộ hợp đồng API BFF, phiên bảo mật HttpOnly, quyền Owner role, cơ chế CSRF, và nghiệp vụ P08–P17 (thanh toán, tồn kho, đối soát ví, bằng chứng SHA-256 hoàn tiền, giao ZIP).

---

## Các điểm lưu ý cho Backend / Codex

### 1. Tính đầy đủ của các trường số liệu trong `FulfillmentMetrics`
- **Quan sát từ Frontend**: Trong quá trình QA, `FulfillmentMetrics` đôi khi có thể trả về `undefined` cho trường `purchasedCount` nếu backend chưa tính toán xong hoặc dữ liệu lịch sử chưa tổng hợp.
- **Phía Frontend đã xử lý**: Đã thêm defensive fallback `totalProcessedCount: metricsRes?.purchasedCount ?? 0` và `String(summary?.totalProcessedCount ?? 0)`.
- **Khuyến nghị cho Codex**: Trên API Fastify `apps/api/src/routes/admin/fulfillment.ts` (hoặc packages tương ứng), đảm bảo schema phản hồi luôn gán mặc định `0` cho `purchasedCount`, `deliveredCount`, `reviewCount`, `queuedCount` thay vì trả `undefined` hoặc bỏ sót key.

### 2. Khởi tạo trường mặc định cho `BotContentDto`
- **Quan sát từ Frontend**: Khi gọi `dataProvider.getBotContent()`, nếu hệ thống vừa được triển khai mới hoặc chưa nạp nội dung mặc định, mảng `fields` có thể rỗng.
- **Phía Frontend đã xử lý**: Đã bổ sung `(botContent?.fields || [])` và `(fields || [])` an toàn trên toàn bộ các components quản lý nội dung bot.
- **Khuyến nghị cho Codex**: Đảm bảo migration hoặc seeder của Bot Content luôn tự động nạp sẵn 9 lệnh Telegram (`botCommandRegistry`) và các mẫu tin nhắn chuẩn khi khởi tạo database.

### 3. Quy ước biến môi trường cho BFF Proxy (`INTERNAL_API_BASE_URL`)
- Trong route BFF `apps/admin/src/app/api/admin/[...path]/route.ts`, kết nối tới Fastify API phụ thuộc vào `INTERNAL_API_BASE_URL` (hoặc `API_HOST` / `API_PORT`).
- Hãy duy trì cấu hình này nhất quán trong Dockerfile/Compose và môi trường production để BFF proxy luôn kết nối thông suốt tới Fastify daemon nội bộ.

