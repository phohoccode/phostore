# P04 — Bàn Giao Khoảng Trống Backend & Hợp Đồng DTO Cho Codex

**Dự án**: PhoStore Monorepo
**Tác giả bàn giao**: Gemini (UI / Frontend Owner)
**Người nhận**: Codex (Backend / DB / Worker Owner)
**Phạm vi**: Cung cấp hợp đồng DTO, API fields và schema triggers cần thiết để kết nối hoàn chỉnh luồng mua sản phẩm động (Dynamic Purchase Requirements) từ giao diện Web xuống backend Fastify API và Worker.

---

## 1. Tóm Tắt Vấn Đề

Tại giai đoạn P03, backend đã thiết kế state machine và mã hóa lưu trữ (`input_ciphertext`, `input_nonce`, `input_auth_tag` trong `supplier_purchases`), đồng thời đặt một trigger phòng hộ trong database (`0050_canboso_purchase_engine.sql`):
```sql
IF offer.product_type IS DISTINCT FROM 'account' OR offer.external_product_id='slot_chatgpt_business'
  OR COALESCE((offer.metadata->'purchaseRequirements'->>'customerEmail')::boolean,false)
  OR COALESCE((offer.metadata->'purchaseRequirements'->>'customerAccounts')::boolean,false)
THEN RAISE EXCEPTION 'CANBOSO_PURCHASE_INPUT_UI_REQUIRED'; END IF;
```
Trigger này chặn tạo đơn hàng đối với các sản phẩm yêu cầu email, số tháng slot, hoặc danh sách tài khoản vì lúc đó **UI chưa có form thu thập dữ liệu**.

Ở P04, Gemini đã xây dựng hoàn tất hệ thống UI thu thập, kiểm tra tính hợp lệ và đóng gói dữ liệu động (`ProductPurchaseRequirements`). Tuy nhiên, để dữ liệu này được gửi xuống backend và lưu vào DB mà không bị từ chối, Codex cần cập nhật các điểm sau trên backend:

---

## 2. Danh Sách Endpoint & DTO Cần Bổ Sung

### 2.1 Fastify API: Schema `publicCheckoutBody` (`apps/api/src/server.ts`)
**Hiện tại**:
```typescript
const publicCheckoutBody = z
  .object({
    productToken: z.string().regex(/^p[A-Za-z0-9_-]{18}$/).optional(),
    productId: z.string().regex(/^(?:product-)?[0-9a-f-]{36}$/i).optional(),
    checkoutKey: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/).optional(),
    idempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/).optional(),
    quantity: z.number().int().min(1).max(100).default(1),
    quoteToken: z.string().min(1).max(2048).optional(),
  })
  .strict();
```
Do có `.strict()`, nếu client gửi kèm `customerEmail`, `slotMonths`, hoặc `customerAccounts`, Fastify sẽ trả về `400 invalid_checkout_request`.

**Đề xuất mở rộng**:
```typescript
const publicCheckoutBody = z
  .object({
    productToken: z.string().regex(/^p[A-Za-z0-9_-]{18}$/).optional(),
    productId: z.string().regex(/^(?:product-)?[0-9a-f-]{36}$/i).optional(),
    checkoutKey: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/).optional(),
    idempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/).optional(),
    quantity: z.number().int().min(1).max(100).default(1),
    quoteToken: z.string().min(1).max(2048).optional(),
    // Các trường đầu vào động do P04 UI thu thập:
    customerEmail: z.string().email().max(320).optional(),
    slotMonths: z.number().int().positive().max(120).optional(),
    customerAccounts: z.array(z.string().min(1).max(500)).max(100).optional(),
  })
  .strict();
```

### 2.2 Payment Engine: Tiếp nhận & chuyển tiếp đầu vào (`packages/payments/src/index.ts`)
- Hàm `websiteCheckout` cần nhận thêm tham số:
  ```typescript
  async websiteCheckout(
    customerId: string,
    productId: string,
    idempotencyKey: string,
    quantity: number,
    quoteToken?: string,
    dynamicInputs?: {
      customerEmail?: string;
      slotMonths?: number;
      customerAccounts?: string[];
    },
  )
  ```
- Lưu các trường này vào `orders.supplier_purchase_snapshot` (được mã hóa đối với dữ liệu nhạy cảm) khi tạo đơn hàng.

### 2.3 PostgreSQL Trigger `guard_canboso_order_snapshot` (`0050_canboso_purchase_engine.sql`)
- Cập nhật điều kiện trigger: Thay vì raise `CANBOSO_PURCHASE_INPUT_UI_REQUIRED` vô điều kiện đối với `slot` và `upgrade_account`, trigger sẽ kiểm tra:
  - Nếu sản phẩm yêu cầu `customerEmail`: `NEW.supplier_purchase_snapshot->>'customerEmail'` phải tồn tại và là email hợp lệ.
  - Nếu sản phẩm là `slot_chatgpt_business`: `NEW.supplier_purchase_snapshot->'slotMonths'` phải thuộc `allowedMonths`.
  - Nếu sản phẩm yêu cầu `customerAccounts`: mảng `NEW.supplier_purchase_snapshot->'customerAccounts'` phải có độ dài đúng bằng `NEW.quantity`.
  - Chỉ khi **thiếu** các trường bắt buộc trên mới raise `CANBOSO_PURCHASE_INPUT_UI_REQUIRED`.

### 2.4 Public Catalog Projection (`packages/contracts/src/catalog.ts` & `packages/catalog/src/repository.ts`)
- Để Storefront tự động render form động dựa trên backend metadata mà không cần suy đoán, `PublicCatalogProduct` nên được bổ sung 2 trường tùy chọn:
  ```typescript
  export type PublicCatalogProduct = {
    // ... các trường hiện có ...
    productType?: 'normal' | 'account' | 'slot' | 'upgrade_account' | string;
    purchaseRequirements?: {
      customerEmail?: boolean;
      customerAccounts?: boolean;
      slotMonths?: boolean;
      allowedMonths?: readonly number[];
      quantityFixed?: number;
    } | null;
  };
  ```

---

## 3. Trạng Thái Hiện Tại Phía Frontend (P04)

- Phía Frontend Next.js đã hoàn thành toàn bộ hệ thống form `ProductPurchaseRequirements`, Zod validation, hiển thị lỗi thân thiện, bảo vệ quyền riêng tư (không lưu secret, không log plaintext).
- Client BFF đã sẵn sàng chuyển tiếp payload mở rộng khi backend kích hoạt.
- Trong thời gian chờ Codex triển khai phần backend trên, giao diện sẽ bắt các mã lỗi `CANBOSO_PURCHASE_INPUT_UI_REQUIRED` và `INVALID_INPUT` một cách nhẹ nhàng, giải thích rõ ràng cho khách hàng mà không gây crash ứng dụng.
