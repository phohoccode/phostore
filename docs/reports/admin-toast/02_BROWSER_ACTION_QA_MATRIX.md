# Admin toast — browser action QA

Ngày kiểm tra: 06/11/2026 (Asia/Saigon). Các mutation QA dùng schema PostgreSQL cô lập; `PAYMENT_RUNTIME_MODE` và `PURCHASE_RUNTIME_MODE` đều `disabled`. Không tạo thanh toán, đơn mua hoặc giao dịch LIVE.

| Phạm vi | Chế độ | Kết quả | Evidence |
|---|---|---:|---|
| Login/redirect, product validation/save/publish, Settings save + lỗi 403/409/422/429/503/network | backend thật + controlled TEST_ONLY interception | PASS | `.qa-artifacts/sequential-route-qa/admin-toast-isolated/evidence.json` |
| Clipboard đơn hàng/khách hàng/payment/fulfillment, Promise success và denied | browser thật | PASS | cùng evidence |
| Catalog sync pending → polling → success, POST 409, rời route | schema cô lập + interception | PASS | cùng evidence |
| 401 đồng thời, dedupe, redirect, mobile bounds, keyboard close | interception | PASS | cùng evidence |
| Overview, Orders, Payments, Fulfillment, Customers, Wallet, Settings, Products desktop/mobile | backend thật, route sweep | PASS | `.qa-artifacts/admin-toast/browser-qa.json` |
| Console/network, live region và keyboard cơ bản | backend thật, route sweep | PASS — không có console/network failure | `browser-qa.json` |

`operational-routes-real.mjs` có FAIL cũ tại bước mở customer drawer (`operational-routes-real.mjs:39`) nên không chạy tới Settings; không dùng script này để tuyên bố PASS cho action chưa tới lượt. Script isolated chỉ kiểm tra tìm kiếm/làm mới và trạng thái Settings. QA kiểm tra screen-reader bằng DOM `aria-live`, chưa có trình đọc màn hình thực tế.

Luồng tổng hợp cuối cùng có 11/11 bước PASS.
