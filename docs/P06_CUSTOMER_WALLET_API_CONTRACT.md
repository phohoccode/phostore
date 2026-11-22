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

### `GET /customer/wallet/topups/:id`

Chỉ đọc top-up thuộc customer hiện tại.

### `GET /customer/wallet/payments?limit=25`

Danh sách đơn có `payment_provider='WALLET'`, không trả về dữ liệu fulfillment bí mật.

## Checkout

`POST /checkout` nhận thêm `paymentMethod` là `PAYOS_QR` hoặc `WALLET`. Khi bỏ trường này, hành vi cũ là `PAYOS_QR`. Backend luôn tính lại quote, discount, stock và total.

Lỗi chính gồm `WALLET_DISABLED`, `INSUFFICIENT_BALANCE`, `QUOTE_CHANGED`, `PAYMENT_RECONCILIATION_REQUIRED`, `PAYMENT_ALREADY_COMPLETED` nếu route/domain hiện hành phát sinh.

## Admin routes

Các route dưới `/admin` giữ RBAC hiện tại. `GET /admin/wallets`, `GET /admin/wallet-transactions`, `GET /admin/wallet-reconciliation` là read-only. `POST /admin/wallet/orders/:id/refund` yêu cầu role `owner`, body `{ "reason": "..." }`, và chỉ refund đơn WALLET đủ điều kiện fulfillment/purchase.

Không có endpoint set balance trực tiếp, P2P transfer, withdrawal hoặc top-up cho customer khác.
