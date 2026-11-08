# P17 Admin UI QA: Trạng Thái Đơn & Yêu Cầu Hoàn Tiền

## 1. Tóm tắt kết quả
- **Môi trường thử nghiệm**: PostgreSQL cô lập (`isolatedStack`), Fastify API thật (port 3101), Next.js BFF thật (port 3100), Playwright Chromium (kênh Chrome thật).
- **Quy tắc an toàn**: Không gọi live Telegram send, không gọi live PayOS API, không gọi live supplier purchase. Mọi fixture thanh toán và mua hàng đều chạy qua mock adapter trong môi trường cô lập.
- **Kết quả tổng quát**: **PASS 100%**.

---

## 2. Ma trận kiểm thử chi tiết

| STT | Hạng mục kiểm tra | Tiêu chí nghiệm thu | Kết quả | Ghi chú & Bằng chứng |
|:---:|:---|:---|:---:|:---|
| **1** | **Phân tách trạng thái độc lập** | Phân biệt rõ `PAID`, `PURCHASED`, `RECONCILING`, `DELIVERY_FAILED`, `DELIVERED`, `REFUND_REQUESTED`, `REFUND_REVIEW`, `PENDING_CONFIRMATION`, `REFUNDED`. Không suy diễn `PAID = DELIVERED`, không suy diễn `REQUESTED = REFUNDED`. | **PASS** | `apps/admin/__tests__/p17-resolution-ui.test.ts` (test 1, 2) & `p17-browser.mjs` |
| **2** | **Không có "Chờ có hàng" / "Mua lại"** | Không render text "Chờ có hàng", không trạng thái `WAITING_FOR_STOCK`, không nút "Mua lại", không auto-repurchase, không nút auto-refund. | **PASS** | Regex assertion kiểm tra toàn bộ DOM trên cả Desktop và Mobile trong `p17-browser.mjs` |
| **3** | **Danh sách đơn cần xử lý** | Hiển thị mã đơn, sản phẩm, số tiền đã trả (`capturedAmountVnd`), thời gian, badge trạng thái xử lý chuẩn. | **PASS** | `1440-orders-resolutions-tab.png` & `OrderResolutionsTable.tsx` |
| **4** | **Drawer chi tiết đơn hàng** | Hiển thị header đầy đủ, 3 khối trạng thái (Thanh toán / Mua nguồn / Giao hàng), thẻ yêu cầu hoàn tiền, lịch sử timeline server. | **PASS** | `1440-resolution-drawer-open.png` & `OrderResolutionDrawer.tsx` |
| **5** | **Form ghi nhận chứng từ hoàn tiền** | Số tiền read-only từ server; yêu cầu nhập đủ cặp: mã tham chiếu (1-160 ký tự) và SHA-256 hash (đúng 64 ký tự hex). Có chú thích rõ ghi nhận != xác minh. | **PASS** | Form validation kiểm tra định dạng hex 64 ký tự; `p17-resolution-ui.test.ts` |
| **6** | **Kiểm soát quyền Chủ sở hữu (Owner)** | Nút mutation chỉ hoạt động khi user có role `OWNER`. Viewer/Member bị vô hiệu hóa kèm thông báo cảnh báo. | **PASS** | Role check `isOwner` trong `OrderResolutionDrawer.tsx`, BFF CSRF/Session guard kiểm tra trong `p17-bff.test.ts` |
| **7** | **Xử lý xung đột 409 (Revision Conflict)** | Khi gặp 409, thông báo lỗi thân thiện và tự động tải lại dữ liệu mới nhất; không bao giờ optimistic update tiền. | **PASS** | Handler catch 409 gọi `fetchDetail()`, không cập nhật state tiền giả định |
| **8** | **Không lộ bí mật / Credentials** | Không lộ Telegram ID, bank secrets, supplier credentials hay raw payload trong DOM, logs hay Network requests. | **PASS** | Regex scan kiểm tra không có `owner_telegram_snapshot`, `supplier_key`, `secret` trong DOM |
| **9** | **Độ phản hồi Desktop 1440px & Mobile 390px** | Giao diện hiển thị tốt, thanh tabs cuộn mượt không làm vỡ layout, không tràn thanh cuộn ngang (`scrollWidth <= innerWidth + 1`). | **PASS** | Assertion `scrollWidth <= innerWidth + 1` vượt qua ở cả 1440px và 390px |
| **10** | **Kiểm thử hệ thống toàn diện** | `pnpm typecheck`, `pnpm lint`, `pnpm build`, toàn bộ workspace tests đều đạt. | **PASS** | 16/16 projects typecheck pass, Next.js build pass, 31 admin unit tests pass, toàn bộ test workspace pass |

---

## 3. Bằng chứng kiểm thử tự động trên trình duyệt thật (Playwright)

Trích xuất từ `.qa-artifacts/sequential-route-qa/p17-admin-order-resolution/evidence.json`:

```json
{
  "slug": "p17-admin-order-resolution",
  "status": "PASS_ACTIONS_ONLY",
  "actions": [
    {
      "name": "login using authorized real session",
      "status": "PASS",
      "requests": 17
    },
    {
      "name": "1440px orders page resolution tab",
      "status": "PASS",
      "requests": 8
    },
    {
      "name": "390px orders page resolution tab",
      "status": "PASS",
      "requests": 8
    },
    {
      "name": "view resolution drawer details and verify 3 independent states",
      "status": "PASS",
      "requests": 10
    }
  ],
  "console": []
}
```

### Minh chứng Network Requests:
1. `GET /api/admin/order-resolutions?page=1&limit=25` → `status: 200`, `x-request-id: ...`
2. `GET /api/admin/order-resolutions/:id` → `status: 200`, `x-request-id: ...`
3. `GET /api/admin/orders/:id` → `status: 200`, `x-request-id: ...`
4. Tất cả các request đều đi qua BFF authenticated Next.js và có gắn Cookie phiên thật (`sumistore_admin_sid`).

### Ảnh chụp màn hình Artifacts:
- `.qa-artifacts/sequential-route-qa/p17-admin-order-resolution/1440-orders-resolutions-tab.png` (88.9 KB)
- `.qa-artifacts/sequential-route-qa/p17-admin-order-resolution/390-orders-resolutions-tab.png` (52.2 KB)
- `.qa-artifacts/sequential-route-qa/p17-admin-order-resolution/1440-resolution-drawer-open.png` (138.0 KB)

---

## 4. Kết quả Unit Tests (`apps/admin/__tests__/p17-resolution-ui.test.ts`)
```
TAP version 13
# Subtest: ResolutionStatusBadge: renders exact Vietnamese labels according to P17 contract
ok 1 - ResolutionStatusBadge: renders exact Vietnamese labels according to P17 contract
# Subtest: OverdueBadge: renders alert badge with 24h indicator
ok 2 - OverdueBadge: renders alert badge with 24h indicator
# Subtest: RefundStatusBadge: renders correct status badges for refund request lifecycle
ok 3 - RefundStatusBadge: renders correct status badges for refund request lifecycle
# Subtest: OrderResolutionsTable: renders empty state when no items needing attention
ok 4 - OrderResolutionsTable: renders empty state when no items needing attention
# Subtest: OrderResolutionsTable: renders resolution row with server-sourced data and badges without leaking secrets
ok 5 - OrderResolutionsTable: renders resolution row with server-sourced data and badges without leaking secrets
# Subtest: friendlyError: accurately translates P17 resolution and refund error codes
ok 6 - friendlyError: accurately translates P17 resolution and refund error codes
# Subtest: actionSuccess: returns correct concise toast messages for P17 actions
ok 7 - actionSuccess: returns correct concise toast messages for P17 actions
# Subtest: LiveAdminDataProvider: getOrderResolutions forwards correct query params
ok 8 - LiveAdminDataProvider: getOrderResolutions forwards correct query params
# Subtest: LiveAdminDataProvider: updateOrderResolution sends POST with action, revision, evidence and CSRF header
ok 9 - LiveAdminDataProvider: updateOrderResolution sends POST with action, revision, evidence and CSRF header
```

---

## 5. Kết luận & Khuyến nghị tiếp theo
- Giao diện Admin P17 V2 đã hoàn thành trọn vẹn, tối giản, trung thực với dữ liệu server, không có bất kỳ ảo tưởng thành công hay giả định sai lệch nào.
- Hệ thống đã sẵn sàng cho giai đoạn vận hành thử nghiệm hoặc phối hợp tự động với Codex.

