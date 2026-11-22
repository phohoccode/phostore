# 🔍 Audit: Khách hàng thanh toán thành công nhưng nguồn hàng admin hết số dư

> [!IMPORTANT]
> Đây là audit toàn bộ flow từ lúc khách hàng thanh toán → webhook PAID → worker PURCHASE → supplier POST, khi **số dư tài khoản admin tại nguồn hàng (SumiStore / CanBoSo) đã cạn kiệt**.

---

## 1. Tổng quan flow thanh toán → mua hàng

```mermaid
sequenceDiagram
    participant C as Customer (Web)
    participant API as API Server
    participant PayOS as PayOS (Gateway)
    participant WH as Webhook Handler
    participant W as Worker (Fulfillment)
    participant S as Supplier API

    C->>API: POST /checkout (tạo đơn)
    Note over API: Stock preflight check<br/>→ nếu hết hàng → chặn ngay
    API->>PayOS: Tạo payment link / QR
    PayOS-->>C: Hiện QR thanh toán
    C->>PayOS: Chuyển khoản thành công
    PayOS->>WH: Webhook PAID (signed)
    WH->>WH: Verify → drain inbox → PAID
    WH->>WH: INSERT worker_jobs(PURCHASE)
    W->>W: Claim job → eligibility check
    W->>S: POST purchase (mua từ nhà cung cấp)
    S-->>W: ❌ INSUFFICIENT_BALANCE / OUT_OF_STOCK
    W->>W: settle → PURCHASE_FAILED hoặc RECONCILING
    W->>W: INSERT reconciliation_cases + recovery_notifications
    W-->>C: Gửi thông báo Telegram recovery
```

---

## 2. Điểm chặn trước thanh toán (Preflight Stock Check)

| File | Hàm |
|------|------|
| [payment-intent.ts](file:///e:/Project/phohoccodeshop_bot/packages/payments/src/payment-intent.ts#L121-L134) | Supplier preflight |
| [availability.ts](file:///e:/Project/phohoccodeshop_bot/packages/sumistore/src/availability.ts#L23-L115) | `SupplierAvailabilityService.check()` |
| [payment-quote.ts](file:///e:/Project/phohoccodeshop_bot/packages/payments/src/payment-quote.ts#L98-L109) | `availableStock()` trong websiteQuote |

**Cách hoạt động:**
- Trước khi tạo đơn, hệ thống gọi `SupplierAvailabilityService.check()` → gọi GET product detail từ supplier
- Kết quả: `AVAILABLE`, `OUT_OF_STOCK`, `INSUFFICIENT_QTY`, `SUPPLIER_UNREACHABLE`, `SUPPLIER_PRICE_CHANGED`, `UNKNOWN`
- **CHỈ `AVAILABLE`** mới được tạo payment intent

> [!WARNING]
> ### Lỗ hổng quan trọng: Stock ≠ Balance
> **Preflight check chỉ kiểm tra `stockCount` (số lượng hàng) của sản phẩm, KHÔNG kiểm tra `balance` (số dư tài khoản) của admin tại nhà cung cấp.**
>
> → Sản phẩm có thể vẫn hiển thị "còn hàng" (stock > 0) nhưng admin **không đủ số dư VND** tại tài khoản nhà cung cấp để mua.

---

## 3. Các lỗi xảy ra khi balance hết

### 3.1 Supplier trả `INSUFFICIENT_BALANCE`

**Flow trong code:**

```
SumiStore supplier → HTTP 422 + { code: "BALANCE..." }
└── supplierReason() → "INSUFFICIENT_SUPPLIER_BALANCE"
    └── normalizePurchase() → kind: "AMBIGUOUS"
        └── settlePurchase() → state: "RECONCILING"
```

| Mục | Giá trị |
|-----|---------|
| **SumiStore** (purchase.ts L648-654) | `code.includes('BALANCE')` → `INSUFFICIENT_SUPPLIER_BALANCE` → `AMBIGUOUS` |
| **CanBoSo** (canboso.purchase.ts L107-109) | HTTP 401/403 → `authBlocked = true` → `DEFINITIVE_FAILURE` |
| **Fake provider** (purchase.ts L732-747) | `'insufficient_balance'` → `DEFINITIVE_FAILURE`, HTTP 422 |

> [!CAUTION]
> ### Khác biệt quan trọng giữa 2 supplier:
> 
> | Supplier | Balance hết → | Order state | Auto retry? |
> |----------|---------------|-------------|-------------|
> | **SumiStore** | `AMBIGUOUS` | `RECONCILING` | ❌ Không, cần admin xử lý thủ công |
> | **CanBoSo** | `DEFINITIVE_FAILURE` | `PURCHASE_FAILED` | ❌ Không |
> 
> **Với SumiStore**, lỗi "INSUFFICIENT_BALANCE" được phân loại là **AMBIGUOUS** (không chắc chắn), vì hệ thống không xác minh được nhà cung cấp có trừ tiền hay không. Điều này đúng về mặt an toàn nhưng tạo ra nhiều case cần admin xử lý hơn.

### 3.2 Supplier trả `OUT_OF_STOCK`

```
SumiStore → { code: "STOCK..." / "SOLD_OUT" }
└── supplierReason() → "SUPPLIER_STOCK_UNAVAILABLE"
    └── normalizePurchase() → kind: "AMBIGUOUS"
        └── settlePurchase() → "RECONCILING"
```

---

## 4. Hậu quả đối với khách hàng (Customer-facing)

### 4.1 State machine sau khi purchase thất bại

```mermaid
stateDiagram-v2
    [*] --> PAID: Webhook PAID
    PAID --> PURCHASING: Worker claim
    PURCHASING --> PURCHASE_FAILED: DEFINITIVE_FAILURE<br/>(CanBoSo balance hết)
    PURCHASING --> RECONCILING: AMBIGUOUS<br/>(SumiStore balance hết)
    
    PURCHASE_FAILED --> ATTENTION: Customer sees
    RECONCILING --> ATTENTION: Customer sees
```

### 4.2 Trạng thái hiển thị cho khách hàng

Từ [customer-dashboard.ts](file:///e:/Project/phohoccodeshop_bot/apps/api/src/customer-dashboard.ts#L58-L67):

```sql
WHEN o.purchase_state IN ('PURCHASE_FAILED','RECONCILING') 
  OR o.fulfillment_state IN ('DELIVERY_FAILED','DELIVERY_UNCERTAIN') 
THEN 'ATTENTION'
```

| Trạng thái nội bộ | Khách hàng thấy | Label |
|-------------------|-----------------|-------|
| `PURCHASE_FAILED` | **ATTENTION** ⚠️ | "Cần xử lý" |
| `RECONCILING` | **ATTENTION** ⚠️ | "Cần xử lý" |

### 4.3 Thông báo Telegram Recovery

Từ [recovery-notifications.ts](file:///e:/Project/phohoccodeshop_bot/packages/fulfillment/src/recovery-notifications.ts#L78-L113):

**Nếu reason = `OUT_OF_STOCK` / `INSUFFICIENT_QTY`:**
> ⚠️ Đơn hàng đang chờ xử lý
> Nhà cung cấp hiện hết hàng. Cửa hàng đang kiểm tra và sẽ cập nhật khi có kết quả.

**Nếu reason = bất kỳ reason khác (bao gồm `INSUFFICIENT_BALANCE`):**
> ⚠️ Đơn hàng đang chờ xử lý
> Nhà cung cấp chưa xác nhận khả năng cung cấp. Đơn hàng đã thanh toán nhưng chưa giao; kết quả mua hàng chưa được xác minh.

> [!NOTE]
> Tin nhắn recovery đi kèm inline keyboard cho khách:
> - 📋 Sao chép mã đơn
> - 🔎 Kiểm tra trạng thái
> - 💸 Gửi yêu cầu hoàn tiền
> - 📄 Mở đơn
> - 💬 Hỗ trợ

### 4.4 Delivery access trên web

Từ [customer-dashboard.ts](file:///e:/Project/phohoccodeshop_bot/apps/api/src/customer-dashboard.ts#L428-L441):

```
access = 'REVIEW'  (khi purchase_state = RECONCILING hoặc PURCHASE_FAILED)
```

Khách hàng sẽ thấy: **Không có file download**, delivery access = `REVIEW`.

---

## 5. Các rủi ro và lỗi tiềm ẩn

### 🔴 Rủi ro NGHIÊM TRỌNG

| # | Rủi ro | Mô tả | Impact |
|---|--------|-------|--------|
| **R1** | **Race condition: stock ✓ → balance ✗** | Preflight check stock OK → customer thanh toán → worker mua → supplier từ chối vì hết tiền. **Tiền khách đã trừ nhưng không nhận hàng.** | Trải nghiệm rất tệ; customer bị mất tiền tạm thời |
| **R2** | **SumiStore balance = AMBIGUOUS** | Lỗi balance của SumiStore được phân loại AMBIGUOUS thay vì DEFINITIVE → tạo reconciliation case thay vì fail sạch. Admin phải xử lý thủ công từng case. | Backlog admin tăng nhanh nếu nhiều đơn |
| **R3** | **Không có auto-retry sau nạp tiền** | Sau khi admin nạp tiền vào tài khoản supplier, hệ thống **KHÔNG tự mua lại**. Phải chạy reconcile thủ công. | Thời gian chờ khách kéo dài |
| **R4** | **Recovery notification chỉ qua Telegram** | WEBSITE orders (`sales_channel = 'WEBSITE'`) có `owner_telegram_snapshot = web:xxxx` → **recovery notification consumer chỉ xử lý `TELEGRAM_QR`** channel. | Khách mua trên web KHÔNG nhận được thông báo recovery qua Telegram |

### 🟡 Rủi ro TRUNG BÌNH

| # | Rủi ro | Mô tả |
|---|--------|-------|
| **R5** | **Cache stock 45s** | Stock check cache 45 giây. Trong khoảng thời gian này, nhiều khách có thể checkout cùng lúc rồi đều thất bại. |
| **R6** | **UX "ATTENTION" không rõ ràng** | Khách thấy "ATTENTION" nhưng không hiểu nguyên nhân cụ thể (hết tiền vs hết hàng vs lỗi kỹ thuật). |
| **R7** | **Refund thủ công hoàn toàn** | Không có auto-refund. Khách phải tự gửi yêu cầu hoàn tiền, admin xử lý thủ công. |

---

## 6. Phân tích chi tiết từng scenario

### Scenario A: Balance hết + SumiStore
```
1. Khách checkout → preflight stock OK (stock vẫn > 0)
2. Khách thanh toán qua QR → PayOS webhook PAID
3. Worker claim PURCHASE job → canStartPurchase() ✓
4. POST supplier → response code chứa "BALANCE"
5. supplierReason() → "INSUFFICIENT_SUPPLIER_BALANCE"
6. normalizePurchase() → AMBIGUOUS (không phải CONFIRMED)
7. processPurchase() catch → AMBIGUOUS response
8. settlePurchase():
   - purchase_state → RECONCILING
   - reconciliation_cases → INSERT row (OPEN)
   - recovery_notifications → INSERT row
   - worker_job → RECONCILING
9. Khách thấy: state = ATTENTION, "Cần xử lý"
10. Khách nhận Telegram: "Nhà cung cấp chưa xác nhận..."
```

### Scenario B: Balance hết + CanBoSo
```
1-3. (giống Scenario A)
4. POST purchase → HTTP 401/403
5. authBlocked = true → DEFINITIVE_FAILURE
6. settlePurchase():
   - purchase_state → PURCHASE_FAILED
   - worker_job → FAILED
7. CanBoSo adapter: mọi request tiếp theo cũng fail
   (vì authBlocked = true, chỉ reset khi tạo mới provider)
8. Khách thấy: state = ATTENTION
```

> [!CAUTION]
> **CanBoSo authBlocked sticky**: Khi CanBoSo trả 401/403, biến `authBlocked` được set true và **không tự reset**. Mọi purchase request tiếp theo đều bị block ngay mà không gọi API, cho đến khi worker/process restart.

### Scenario C: Stock hết (không phải balance)
```
1. Khách checkout → preflight: OUT_OF_STOCK
2. → PaymentError('SUPPLIER_OUT_OF_STOCK')
3. → HTTP 422 cho client
4. → Khách thấy: "Hết hàng" TRƯỚC KHI thanh toán
5. → Không có đơn, không mất tiền ✅
```

---

## 7. Tóm tắt kết luận

```mermaid
flowchart TD
    A["Khách thanh toán thành công"] --> B{"Worker mua hàng<br/>từ nhà cung cấp"}
    B -->|Balance hết<br/>SumiStore| C["RECONCILING ⚠️"]
    B -->|Balance hết<br/>CanBoSo| D["PURCHASE_FAILED ❌"]
    B -->|Stock hết| E["PURCHASE_FAILED ❌"]
    B -->|Mua thành công| F["PURCHASED → DELIVERY ✅"]
    
    C --> G["Admin phải:<br/>1. Nạp tiền<br/>2. Reconcile thủ công<br/>3. Hoặc refund"]
    D --> H["Admin phải:<br/>1. Restart provider<br/>2. Nạp tiền + thử lại<br/>3. Hoặc refund"]
    
    C --> I["Khách thấy: ATTENTION<br/>+ Telegram recovery notification"]
    D --> I
    
    style C fill:#ffa500,color:#000
    style D fill:#ff4444,color:#fff
    style F fill:#22c55e,color:#fff
    style I fill:#fbbf24,color:#000
```

| Câu hỏi | Trả lời |
|----------|---------|
| Có lỗi xảy ra không? | **CÓ** — khách đã thanh toán nhưng không nhận hàng |
| Tiền mất không? | **Không mất vĩnh viễn** — tiền vẫn trong hệ thống, admin có thể refund |
| Khách có biết không? | **Có** — qua Telegram notification + trạng thái ATTENTION trên web |
| Hệ thống có crash không? | **Không** — tất cả lỗi đều được handle gracefully |
| Cần admin xử lý? | **CÓ, BẮT BUỘC** — không có auto-retry, không có auto-refund |
| Web customer bị ảnh hưởng? | **Có** — recovery notification chỉ qua Telegram cho TELEGRAM_QR channel |

> [!TIP]
> ### Khuyến nghị cải thiện
> 1. **Thêm balance check vào preflight** — gọi `getBalance()` trước checkout, chặn nếu balance < `costVnd × quantity`
> 2. **Admin dashboard alert** — cảnh báo khi balance thấp hơn ngưỡng
> 3. **Website recovery notification** — gửi email/in-app notification cho WEBSITE orders, không chỉ Telegram
> 4. **Phân loại balance failure rõ ràng hơn cho SumiStore** — xem xét đánh DEFINITIVE_FAILURE thay vì AMBIGUOUS khi reason rõ ràng là `INSUFFICIENT_BALANCE`
> 5. **Auto-retry queue** — sau khi admin nạp tiền, cho phép queue retry purchase thay vì chạy reconcile thủ công
