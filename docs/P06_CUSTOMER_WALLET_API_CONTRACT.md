# P06 Customer Wallet API V1

Phạm vi là Fastify API V1. Các route dùng Supabase customer identity hiện có và dữ liệu PostgreSQL thật. `WALLET_TOPUP_ENABLED=false` và `WALLET_CHECKOUT_ENABLED=false` là mặc định an toàn.

## Customer routes

Các route nằm dưới `/customer` theo convention V1 và đều yêu cầu customer đã đăng nhập. Response dùng envelope `{ data, requestId }` và `Cache-Control: no-store, private`.

### `GET /customer/wallet`

```json
{
  "data": {
    "customerId": "uuid",
    "currency": "VND",
    "availableBalanceVnd": 250000,
    "updatedAt": "2026-11-22T10:00:00.000Z"
  },
  "requestId": "..."
}
```

### `GET /customer/wallet/transactions?limit=25&cursor=...`

Trả về `items` gồm `CREDIT` hoặc `DEBIT`, `TOPUP_CREDIT`, `WALLET_PAYMENT`, `WALLET_REFUND`, cùng `nextCursor`.

### `GET /customer/wallet/topups?limit=25`

Trả về các trạng thái `CREATED`, `PENDING`, `PAID_CREDITED`, `EXPIRED`, `FAILED`, `RECONCILIATION_REQUIRED`.

### `POST /customer/wallet/topups`

Request:

```json
{ "amountVnd": 250000, "idempotencyKey": "wallet-topup-20261122-01" }
```

Số tiền hợp lệ hiện là `10_000..10_000_000` VND. Response top-up `PENDING` chứa `checkoutUrl`, `qrPayload`, `payosOrderCode` và `expiresAt`. QR/redirect không phải bằng chứng cộng tiền.

Request lặp với cùng `idempotencyKey` và số tiền trả về intent hiện tại. Tái sử dụng key với số tiền khác trả `CHECKOUT_CONFLICT` (`409`). Vượt năm intent mới trong một phút trả `WALLET_TOPUP_RATE_LIMITED` (`429`). Khi flag top-up tắt, tạo intent trả `WALLET_DISABLED` (`503`).

### `GET /customer/wallet/topups/:id`

Chỉ đọc top-up thuộc customer hiện tại.

### `GET /customer/wallet/payments?limit=25`

Danh sách đơn có `payment_provider='WALLET'`, không trả về dữ liệu fulfillment bí mật.

## Checkout

`POST /checkout` nhận thêm `paymentMethod` là `PAYOS_QR` hoặc `WALLET`. Khi bỏ trường này, hành vi cũ là `PAYOS_QR`. Backend luôn tính lại quote, discount, stock và total.

```json
{
  "productId": "8ba5d700-97a6-4a62-90ec-f4c633b8dac8",
  "quantity": 1,
  "idempotencyKey": "wallet-checkout-20261122-01",
  "paymentMethod": "WALLET"
}
```

Checkout WALLET thành công trả `data.status = "PAID"`, `data.paymentMethod = "WALLET"` và mã đơn trong `data.publicCode`. Nếu dùng coupon, gửi `discountCode` cùng `quoteToken` từ `/checkout/quote`.

Lỗi chính gồm `WALLET_DISABLED`, `INSUFFICIENT_BALANCE`, `QUOTE_CHANGED`, `PAYMENT_RECONCILIATION_REQUIRED`, `PAYMENT_ALREADY_COMPLETED` nếu route/domain hiện hành phát sinh.

## Admin routes

Các route dưới `/admin` giữ RBAC hiện tại và là read-only trừ refund. `GET /admin/wallet-accounts?limit=25` và `GET /admin/wallet-accounts/:customerId` đọc số dư theo customer. `GET /admin/wallets` hỗ trợ `status`, `customerId`, `from`, `to`. `GET /admin/wallet-transactions` hỗ trợ `operationType`, `customerId`, `from`, `to`. `GET /admin/wallet-reconciliation` trả các bộ đếm mismatch. `POST /admin/wallet/orders/:id/refund` yêu cầu role `owner`, body `{ "reason": "..." }`, và chỉ refund đơn WALLET đủ điều kiện fulfillment/purchase.

Không có endpoint set balance trực tiếp, P2P transfer, withdrawal hoặc top-up cho customer khác.
