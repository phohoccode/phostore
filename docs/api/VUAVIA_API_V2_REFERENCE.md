# Vuavia API v2 — Tài liệu endpoint và cấu trúc dữ liệu trả về

> Nguồn: https://vuavia.io/tai-lieu-api  
> Ngày đối chiếu: 19/11/2026  
> Phạm vi: Chỉ mô tả API, tham số request, cấu trúc JSON response và mã lỗi theo tài liệu Vuavia. **Không bao gồm thiết kế tích hợp PhoStore.**

## 1. Thông tin chung

| Mục | Giá trị |
|---|---|
| Base URL (production) | `https://api.vuavia.io/api/v2` |
| Kiểu API | REST / JSON |
| Xác thực | Header `X-Api-Key: <API_KEY>` cho mọi endpoint |
| Kiểu body khi POST | `application/json` |
| Cấp API key | Đăng nhập Vuavia → Tài khoản → Thông tin cá nhân → Tạo API Key |
| Định dạng key | `vav_` + chuỗi ký tự (tài liệu mô tả tổng cộng 36 ký tự) |
| Lưu ý | Tạo lại key sẽ ghi đè/vô hiệu hóa key cũ; không đưa key vào frontend hoặc repository |

### Cấu trúc phản hồi tổng quát

Tài liệu mô tả envelope chung khi thành công:

```json
{
  "success": true,
  "message": "Thành công",
  "data": {},
  "error": null
}
```

Khi lỗi:

```json
{
  "success": false,
  "message": "Mô tả lỗi",
  "data": null,
  "error": {
    "code": "ERROR_CODE"
  }
}
```

**Chú ý về tính chính xác:** Các ví dụ endpoint trên trang tài liệu thường **chỉ hiển thị** `success` và `data` (đôi khi có `message`), nên không thể khẳng định `message` và `error` luôn xuất hiện trong mọi response thực tế. Các JSON bên dưới giữ nguyên cấu trúc ví dụ từ tài liệu.

## 2. Danh sách endpoint

| Phương thức | Đường dẫn | Chức năng |
|---|---|---|
| `GET` | `/wallet/balance` | Lấy số dư ví |
| `GET` | `/products` | Lấy danh sách sản phẩm |
| `POST` | `/orders` | Mua sản phẩm |
| `GET` | `/orders` | Lấy lịch sử đơn hàng |
| `GET` | `/orders/{id}` | Lấy chi tiết đơn và dữ liệu giao hàng |

Mọi đường dẫn đều nối sau Base URL.

---

## 3. GET `/wallet/balance`

**URL:** `https://api.vuavia.io/api/v2/wallet/balance`  
**Mục đích:** Truy vấn số dư ví của tài khoản.  
**Query/body:** Không được tài liệu liệt kê.

### Response mẫu

```json
{
  "success": true,
  "data": {
    "balance": 150000
  }
}
```

| JSON path | Kiểu theo ví dụ | Ý nghĩa |
|---|---|---|
| `success` | boolean | Request thành công hay không |
| `data` | object | Thông tin ví |
| `data.balance` | number | Số dư ví hiện tại |

**Chưa nêu rõ trong tài liệu:** đơn vị tiền tệ của `balance`, số chữ số thập phân và thời điểm cập nhật số dư.

---

## 4. GET `/products`

**URL:** `https://api.vuavia.io/api/v2/products`  
**Mục đích:** Lấy danh sách sản phẩm đang bán, hỗ trợ tìm kiếm, lọc và phân trang.

### Query parameters

| Tên | Kiểu theo tài liệu | Mặc định | Ý nghĩa |
|---|---|---|---|
| `q` | string | Không nêu | Tìm kiếm theo tên sản phẩm |
| `categoryId` | number | Không nêu | Lọc theo ID danh mục |
| `page` | number | `0` | Chỉ số trang, bắt đầu từ 0 |
| `size` | number | `20` | Số sản phẩm mỗi trang |
| `sort` | string | `newest` | `newest`, `price_asc`, `price_desc` |

Ví dụ URL: `GET /products?page=0&size=10&sort=newest`

### Response mẫu

```json
{
  "success": true,
  "data": {
    "content": [
      {
        "id": 8,
        "name": "Acc Việt Nữ 50-1000 Bạn Bè Trên 18 Tuổi",
        "price": 160000,
        "stockCount": 4,
        "deliveryType": "AUTO",
        "categoryId": 5,
        "categoryName": "Via"
      }
    ],
    "totalElements": 120,
    "totalPages": 6,
    "number": 0,
    "size": 20
  }
}
```

### Cấu trúc `data`

| JSON path | Kiểu theo ví dụ | Ý nghĩa |
|---|---|---|
| `data.content` | array<object> | Danh sách sản phẩm trong trang |
| `data.content[].id` | number | ID sản phẩm |
| `data.content[].name` | string | Tên sản phẩm |
| `data.content[].price` | number | Giá sản phẩm |
| `data.content[].stockCount` | number | Tồn kho |
| `data.content[].deliveryType` | string | Loại giao hàng, ví dụ `AUTO`; tài liệu còn nhắc `MANUAL` |
| `data.content[].categoryId` | number | ID danh mục |
| `data.content[].categoryName` | string | Tên danh mục |
| `data.totalElements` | number | Tổng số sản phẩm |
| `data.totalPages` | number | Tổng số trang |
| `data.number` | number | Trang hiện tại, bắt đầu từ 0 |
| `data.size` | number | Kích thước trang |

**Chưa nêu rõ trong tài liệu:** schema sản phẩm đầy đủ, hình ảnh, mô tả, trạng thái ngừng bán, đơn vị tiền tệ, giới hạn tối đa `size`, và trường hợp giá trị null.

---

## 5. POST `/orders`

**URL:** `https://api.vuavia.io/api/v2/orders`  
**Mục đích:** Đặt mua sản phẩm. Theo tài liệu, hệ thống trừ ví và có thể giao ngay (`AUTO`) hoặc chờ giao (`MANUAL`).

**Lưu ý:** Endpoint này **phát sinh giao dịch mua và có thể trừ tiền**. Không gọi thử với API key thật nếu chưa chủ động muốn mua hàng.

### Request body

```json
{
  "productId": 1,
  "quantity": 2
}
```

| Field | Kiểu theo tài liệu | Bắt buộc | Ý nghĩa |
|---|---|---|---|
| `productId` | number | Có | ID sản phẩm |
| `quantity` | number | Có | Số lượng, tối thiểu 1 |

### Response mẫu — AUTO (giao ngay)

```json
{
  "success": true,
  "message": "Đặt hàng thành công",
  "data": {
    "id": 101,
    "status": "DELIVERED",
    "totalAmount": 30000,
    "quantity": 2,
    "deliveredItems": [
      "account1|password1",
      "account2|password2"
    ],
    "createdAt": "2024-01-15T10:30:00Z"
  }
}
```

### Response mẫu — MANUAL (chờ giao)

```json
{
  "success": true,
  "message": "Đặt hàng thành công",
  "data": {
    "id": 102,
    "status": "PENDING_DELIVERY",
    "totalAmount": 50000,
    "quantity": 1,
    "deliveredItems": [],
    "createdAt": "2024-01-15T10:31:00Z"
  }
}
```

### Cấu trúc `data`

| JSON path | Kiểu theo ví dụ | Ý nghĩa |
|---|---|---|
| `data.id` | number | ID đơn hàng Vuavia |
| `data.status` | string | `DELIVERED` hoặc `PENDING_DELIVERY` trong ví dụ |
| `data.totalAmount` | number | Tổng giá trị đơn |
| `data.quantity` | number | Số lượng mua |
| `data.deliveredItems` | array<string> | Các chuỗi dữ liệu đã giao; có thể là `[]` |
| `data.createdAt` | string | Thời điểm tạo, ví dụ ISO 8601 UTC |

**Lưu ý:** Ví dụ `account|password` chỉ là một kiểu chuỗi giao hàng; tài liệu **không cam kết** tất cả sản phẩm đều trả đúng định dạng đó. Tài liệu không nêu idempotency key, client order ID, hành vi retry khi timeout, hay danh sách đầy đủ các trạng thái đơn hàng.

---

## 6. GET `/orders`

**URL:** `https://api.vuavia.io/api/v2/orders`  
**Mục đích:** Lấy lịch sử đơn hàng, mới nhất trước.

### Query parameters

| Tên | Kiểu theo tài liệu | Mặc định | Ý nghĩa |
|---|---|---|---|
| `page` | number | `0` | Trang bắt đầu từ 0 |
| `size` | number | `20` | Số đơn mỗi trang |

### Response mẫu

```json
{
  "success": true,
  "data": {
    "content": [
      {
        "id": 101,
        "productName": "Facebook Clone VN",
        "status": "DELIVERED",
        "totalAmount": 30000,
        "quantity": 2,
        "createdAt": "2024-01-15T10:30:00Z"
      }
    ],
    "totalElements": 5,
    "totalPages": 1,
    "number": 0
  }
}
```

### Cấu trúc `data`

| JSON path | Kiểu theo ví dụ | Ý nghĩa |
|---|---|---|
| `data.content` | array<object> | Danh sách đơn hàng |
| `data.content[].id` | number | ID đơn |
| `data.content[].productName` | string | Tên sản phẩm |
| `data.content[].status` | string | Trạng thái đơn |
| `data.content[].totalAmount` | number | Tổng tiền |
| `data.content[].quantity` | number | Số lượng |
| `data.content[].createdAt` | string | Thời điểm tạo |
| `data.totalElements` | number | Tổng số đơn |
| `data.totalPages` | number | Tổng số trang |
| `data.number` | number | Trang hiện tại |

**Chú ý:** Ví dụ danh sách đơn **không hiển thị** `data.size`, khác ví dụ danh sách sản phẩm. Không tự giả định trường đó luôn tồn tại.

---

## 7. GET `/orders/{id}`

**URL:** `https://api.vuavia.io/api/v2/orders/{id}`  
**Mục đích:** Xem chi tiết đơn hàng; khi `status = DELIVERED` trả về danh sách hàng đã giao.

### Path parameter

| Tên | Kiểu theo ví dụ | Ý nghĩa |
|---|---|---|
| `id` | number | ID đơn hàng Vuavia, ví dụ `101` |

### Response mẫu

```json
{
  "success": true,
  "data": {
    "id": 101,
    "productName": "Facebook Clone VN",
    "status": "DELIVERED",
    "totalAmount": 30000,
    "quantity": 2,
    "deliveredItems": [
      "account1|password1",
      "account2|password2"
    ],
    "deliveryNote": null,
    "createdAt": "2024-01-15T10:30:00Z"
  }
}
```

### Cấu trúc `data`

| JSON path | Kiểu theo ví dụ | Ý nghĩa |
|---|---|---|
| `data.id` | number | ID đơn |
| `data.productName` | string | Tên sản phẩm |
| `data.status` | string | Trạng thái đơn |
| `data.totalAmount` | number | Tổng tiền |
| `data.quantity` | number | Số lượng |
| `data.deliveredItems` | array<string> | Danh sách dữ liệu đã giao |
| `data.deliveryNote` | null trong ví dụ | Ghi chú giao hàng; kiểu khác chưa được tài liệu xác định |
| `data.createdAt` | string | Thời điểm tạo |

**Chưa nêu rõ trong tài liệu:** `deliveryNote` khi có nội dung, tất cả trạng thái có thể có, và định dạng dữ liệu giao hàng cho từng loại sản phẩm.

---

## 8. Mã lỗi HTTP

Bảng dưới đây được công bố trên trang tài liệu:

| HTTP status | `error.code` | Nguyên nhân |
|---|---|---|
| `401` | `UNAUTHORIZED` | Thiếu/sai `X-Api-Key` |
| `400` | `INSUFFICIENT_BALANCE` | Không đủ số dư ví |
| `409` | `OUT_OF_STOCK` | Sản phẩm hết hàng |
| `404` | `NOT_FOUND` | Không tìm thấy sản phẩm hoặc đơn |
| `400` | `BAD_REQUEST` | Request thiếu field hoặc sai kiểu |
| `500` | Không công bố | Lỗi máy chủ |

### JSON lỗi mẫu theo envelope chung

```json
{
  "success": false,
  "message": "Mô tả lỗi",
  "data": null,
  "error": {
    "code": "ERROR_CODE"
  }
}
```

`ERROR_CODE` ở trên là placeholder trong ví dụ tổng quát; mã thực tế tham khảo bảng phía trên. Tài liệu không cung cấp mẫu JSON riêng cho từng lỗi.

---

## 9. Ví dụ đọc dữ liệu bằng PowerShell 7

Các lệnh dưới đây chỉ gọi API **GET**, không đặt mua hàng.

```powershell
$apiKey = Read-Host "Nhap Vuavia API Key" -MaskInput
$headers = @{
    "X-Api-Key" = $apiKey
    "Accept" = "application/json"
}

# 1. So du vi
Invoke-RestMethod -Method GET `
    -Uri "https://api.vuavia.io/api/v2/wallet/balance" `
    -Headers $headers

# 2. Danh sach san pham
Invoke-RestMethod -Method GET `
    -Uri "https://api.vuavia.io/api/v2/products?page=0&size=10&sort=newest" `
    -Headers $headers

# 3. Lich su don
Invoke-RestMethod -Method GET `
    -Uri "https://api.vuavia.io/api/v2/orders?page=0&size=20" `
    -Headers $headers

# 4. Chi tiet don (thay 101 bang ID that)
Invoke-RestMethod -Method GET `
    -Uri "https://api.vuavia.io/api/v2/orders/101" `
    -Headers $headers
```

Không chia sẻ API key, dữ liệu tài khoản hoặc mật khẩu trong log và ảnh chụp màn hình.

## 10. Giới hạn thông tin của tài liệu công khai

Những nội dung **chưa được công bố rõ** tại thời điểm đối chiếu: schema OpenAPI/Swagger, các trường nullable/optional, đơn vị tiền tệ, rate limit, webhook, idempotency, tất cả trạng thái đơn hàng, timeout/retry, cấu trúc `deliveredItems` cho mọi loại hàng và chi tiết HTTP 500.

**Nguồn duy nhất:** https://vuavia.io/tai-lieu-api  
**Phân biệt:** JSON trong tài liệu này là **ví dụ do Vuavia công bố**, không phải kết quả gọi API bằng key thật và chưa được kiểm chứng với tài khoản cụ thể.
