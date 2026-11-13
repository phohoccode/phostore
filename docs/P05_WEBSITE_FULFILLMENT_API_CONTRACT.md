# P05 Website Fulfillment API V1 Contract

Fastify API V1, responses mặc định có `x-request-id`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`. Customer auth là verified Supabase bearer do `verifyCustomer`; `customerId` lấy từ server identity, không nhận từ query/body. Order không thuộc customer trả cùng 404 `CUSTOMER_ORDER_NOT_FOUND`.

## Routes

| Method | Path                                                          | Auth              | Kết quả                                |
| ------ | ------------------------------------------------------------- | ----------------- | -------------------------------------- |
| GET    | `/customer/orders?page=1&limit=20&channel=&status=&from=&to=` | bearer            | `{data:CustomerOrderPage,requestId}`   |
| GET    | `/customer/orders/:id`                                        | bearer            | `{data:CustomerOrderDetail,requestId}` |
| GET    | `/customer/orders/:id/delivery`                               | bearer            | `{data:ArtifactAccess,requestId}`      |
| POST   | `/customer/orders/:id/download`                               | bearer, body rỗng | ZIP stream (`application/zip`)         |

`/checkout` và `/webhooks/payos` là P04 routes; P05 chỉ đọc kết quả payment đã xác minh. Next BFF có thể proxy các route bằng `apps/admin/src/lib/server/customer-dashboard-api.ts`; route download không được chuyển thành public URL.

## Types

```ts
type CustomerOrder = {
  publicCode: string;
  productTitle: string;
  quantity: number;
  amountVnd: number;
  state:
    | 'PENDING_PAYMENT'
    | 'CANCELING'
    | 'CANCELED'
    | 'PAID'
    | 'PROCESSING'
    | 'DELIVERED'
    | 'EXPIRED'
    | 'ATTENTION';
  statusLabel: string;
  paymentState: string;
  purchaseState: string;
  fulfillmentState: string;
  salesChannel: 'WEBSITE' | 'TELEGRAM_QR' | null;
  createdAt: string;
};
type CustomerOrderPage = {
  items: CustomerOrder[];
  page: number;
  limit: number;
  total: number;
  hasNext: boolean;
};
type CustomerOrderDetail = CustomerOrder & {
  unitPriceVnd: number;
  expiresAt: string | null;
  canceledAt: string | null;
  cancellationReason: string | null;
  deliveryFormat: 'P08' | 'ZIP_V1';
  description: string | null;
  usageGuide: string | null;
  warranty: string | null;
  delivery: { state: string; delivered: boolean; accessEndpoint: string };
};
type ArtifactAccess = {
  publicCode: string;
  paymentState: string;
  purchaseState: string;
  fulfillmentState: string;
  deliveryFormat: string;
  access: 'AVAILABLE' | 'PROCESSING' | 'REVIEW' | 'UNAVAILABLE';
  download: { method: 'POST'; endpoint: string } | null;
  reason: string | null;
};
type ErrorResponse = { error: { code: string }; requestId: string };
type Download = {
  contentType: 'application/zip';
  filename: `SumiStore_${string}.zip`;
  body: Uint8Array;
};
```

## Access/state mapping

| Condition                                                                              | Access      | Tiếng Việt          |
| -------------------------------------------------------------------------------------- | ----------- | ------------------- |
| PAID/PURCHASED/DELIVERED, ZIP artifact + all parts SENT                                | AVAILABLE   | Sẵn sàng tải        |
| PAID, purchase `QUEUED`/`PURCHASING`/`PURCHASED` nhưng chưa artifact                   | PROCESSING  | Đang xử lý          |
| refund lock, `RECONCILING`, `PURCHASE_FAILED`, `DELIVERY_FAILED`, `DELIVERY_UNCERTAIN` | REVIEW      | Cần hỗ trợ/đối soát |
| unpaid/expired/canceled, P08, thiếu artifact hoặc part                                 | UNAVAILABLE | Chưa khả dụng       |

Raw order labels remain authoritative: `PENDING_PAYMENT` Chờ thanh toán, `PAID` Đã thanh toán, `PROCESSING` Đang xử lý, `DELIVERED` Đã giao, `ATTENTION` Cần hỗ trợ, `EXPIRED` Hết hạn thanh toán, `CANCELED` Đã hủy, `PARTIAL` is represented by item-level state when such a future multi-item order exists. `PAID` never grants download by itself.

## Download behavior

Request body must be absent. Server rechecks ownership and all gates in one DB transaction, decrypts the existing AES-256-GCM payload with keyring/AAD, validates the canonical array through `planZipDelivery`, and streams bytes with `Content-Disposition: attachment; filename="SumiStore_<publicCode>.zip"`. Response is private/no-store, `nosniff`, no CDN caching. Repeating the request only re-reads the sealed artifact; it never calls supplier or creates a purchase job. An audit row `CUSTOMER_ZIP_GENERATED` contains no key/password/payload.

Errors: `401 CUSTOMER_AUTH_REQUIRED`; `400 CUSTOMER_DOWNLOAD_BODY_INVALID`; `404 CUSTOMER_ORDER_NOT_FOUND`; `409 CUSTOMER_DELIVERY_REVIEW` or `CUSTOMER_ARTIFACT_UNAVAILABLE`; `503 CUSTOMER_DATA_UNAVAILABLE` for dependency/config. No error echoes lookup id, token, SQL, ciphertext, supplier reference or exception text.

## Legacy Telegram and unsupported formats

Telegram orders are visible to a Website customer only after verified identity linking and the same `customer_id` ownership predicate. Legacy one-time link sessions remain separate and hashed. If the old artifact was not retained, access is `UNAVAILABLE`; the system does not repurchase. P08/text-only, supplier URL/async 202, unverified binary/Base64/MIME and unsupported formats remain unavailable/review until a reviewed contract and fixtures exist.

## Fixtures and UI handoff

Use `isolatedTestDatabase`, `isolatedLivePaidFixture`, `FakePartnerPurchaseProvider`, intercepted Telegram/payOS adapters and ephemeral keyring. Never use production credentials or stock. Gemini owns presentation in `apps/admin/**`: customer pages/components and BFF wiring. Codex-owned files are `apps/api/src/server.ts`, `apps/api/src/customer-dashboard.ts`, `apps/api/src/customer-dashboard.test.ts` and shared fulfillment/security packages. Gemini must not edit payment, crypto, migrations or purchase engine.
