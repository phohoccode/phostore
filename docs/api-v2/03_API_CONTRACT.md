# API V2 contract — Phase 1 + 2

Đây là contract mới của Nest V2, không áp dụng ngược lên V1.

## Routes đã triển khai trong Phase 1

| Method             | URL              | Auth                    | Success                                         | Failure                                               |
| ------------------ | ---------------- | ----------------------- | ----------------------------------------------- | ----------------------------------------------------- |
| GET (HEAD tự động) | `/api/v2/health` | public, nội bộ/loopback | 200 `data.status=ok`                            | không truy vấn DB                                     |
| GET (HEAD tự động) | `/api/v2/ready`  | public, nội bộ/loopback | 200 `data.status=ready` khi DB probe thành công | 503 `DEPENDENCY_UNAVAILABLE` nếu thiếu/lỗi/timeout DB |

Success: `{ "data": { "status": "ok" }, "requestId": "<uuid>" }` (ready thay bằng `ready`).

Error: `{ "error": { "code": "INVALID_REQUEST", "message": "Invalid request." }, "requestId": "<uuid>" }`.

Mọi response có `x-request-id`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`. Không chứa connection string, host DB, credentials, role hay capabilities.

- Health/ready không nhận query parameter. Unknown/malformed query ->400.
- GET/HEAD không nhận body: Content-Length >64KiB trả413; body không rỗng hoặc Transfer-Encoding trả400 trước parser. Non-GET/HEAD dưới prefix bị405 trước parser vì Phase1 read-only. Body limit framework cũng giữ64KiB;415 nằm trong error envelope cho tương lai, chưa có route nhận body.
- Unknown route ->404, không fallback sang V1. Route V1 như `/health`, `/admin/*`, `/webhooks/*`, `/checkout*` không được mount trong V2.
- Rate limit ->429 + Retry-After; peer IP từ socket, forwarded headers không tạo identity.
- 500/503 trả thông báo generic, không error stack/DB response/raw request.

## Phase 2 — catalog public và supplier read-only

`GET /api/v2/catalog/categories`, `GET /api/v2/catalog/products` và `GET /api/v2/catalog/products/:id` trả catalog public đã qua gate `sellable`, supplier ENABLED và title approval. Query sản phẩm giới hạn `limit=1..100`, độ sâu tối đa 10.000 dòng; giá là số nguyên VND, không có giá vốn/margin/purchase metadata. Tồn kho dùng ba trạng thái `AVAILABLE`, `OUT_OF_STOCK`, `UNKNOWN` và che số lượng khi snapshot stale/unknown.

`GET /api/v2/admin/suppliers` và `GET /api/v2/admin/suppliers/:supplierId/wallet` yêu cầu bearer token được Supabase xác minh và membership `admin_users` còn active với role `OWNER` hoặc `ADMIN`, cùng allowlist nếu được cấu hình. Wallet chỉ trả snapshot đã lưu, threshold VND từ cấu hình V2, không gọi refresh supplier; capability không có trả `409 CAPABILITY_UNAVAILABLE`.

| Route                                 | Query hợp lệ                                             | Shape của `data`                                                                                                        |
| ------------------------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `/catalog/categories`                 | Không                                                    | `[{id,slug,name,productCount}]`; chỉ đếm sản phẩm đã được duyệt và public                                               |
| `/catalog/products`                   | `q`, `category`, `availability`, `page`, `limit`, `sort` | `{items,page,limit,total,hasNext}`; total còn đúng cả trang rỗng                                                        |
| `/catalog/products/:id`               | Không                                                    | `{id,slug,title,description,priceVnd,currency,category,availability,stockFreshness,stockQuantity,lastSyncedAt}`         |
| `/admin/suppliers`                    | `page`, `limit`                                          | `{items:[{id,displayName,status,lastSyncedAt,snapshotFreshness,walletReadSupported}],page,limit,total}`                 |
| `/admin/suppliers/:supplierId/wallet` | Không                                                    | `{supplierId,currency,balanceVnd,lowBalanceThresholdVnd,isLowBalance,freshness,fetchedAt,lastAttemptAt,snapshotStatus}` |

Tất cả route trong bảng có prefix `/api/v2`, đều GET/HEAD, response no-store. Product item giống shape detail; field ngoài allowlist trên chưa được cung cấp trong V2 (ảnh, hướng dẫn, warranty, purchase requirements), không giả định tương đương toàn bộ DTO V1. Category nhận UUID hoặc `category-UUID`; detail nhận UUID hoặc `product-UUID`. `q` trim tối đa100 ký tự, `%/_/\\` là ký tự literal. `sort=newest|price_asc|price_desc`, mặc định newest. `availability=AVAILABLE|OUT_OF_STOCK|UNKNOWN`. Product page mặc định1/24; limit1..100; `(page-1)*limit<=10000`. Supplier page mặc định1/25, page1..100 và limit1..100. Query lạ, trùng scalar hoặc sai kiểu bị400; product/nguồn không có trả404 (product ẩn cũng404).

`stockFreshness=FRESH|STALE|UNKNOWN`; stockQty của catalog đã hết không bị preflight ghi đè thành có hàng; preflight mới hơn có hiệu lực45 giây, snapshot catalog quá hạn hoặc tương lai thành UNKNOWN. Không trả stockQuantity khi stale/unknown.

Wallet có `currency=VND`; amount thiếu/ngoại tệ/chưa xác minh/số thập phân/âm/ngoài safe integer trả `balanceVnd=null`, `freshness=UNKNOWN`, `isLowBalance=null`. CanBoSo có thể dùng trường `balanceVnd` đã được adapter V1 lưu rõ ràng, hoặc `money.currency=VND`. Vuavia snapshot cũ chỉ có `UNVERIFIED` không tự relabel thành VND trong V2; cần refresh bằng luồng V1 được phép để có snapshot VND. Snapshot đã cũ, nằm tương lai hoặc lần refresh lỗi trả STALE; số dư cũ vẫn là snapshot, không phải cam kết số dư hiện tại. Raw provider errors/assets/metadata không được trả. `snapshotStatus=UNAVAILABLE|LAST_READ_FAILED|AVAILABLE`; status AVAILABLE chỉ nói có giá trị snapshot, đọc thêm freshness để biết còn mới hay không.

Admin chưa có Supabase config hoặc auth service timeout/malformed/oversize/DB unavailable ->503; credential sai/hết hạn ->401; membership inactive/SUPPORT/không có hoặc ngoài allowlist ->403. Token chỉ đến Supabase allowlisted origin với timeout3s, response max64KiB, không redirect. Auth claims/header role từ caller không quyết định quyền. Membership query và dữ liệu Admin nằm cùng transaction snapshot. Không cookie auth hoặc browser mutation nên không tạo CSRF endpoint mới.

Mỗi business request mở transaction READ ONLY, không ghi lease/rate-limit DB. Rate limit120/phút/socket mặc định (giữ trustProxy=false) và số business transaction đang chạy/chờ tối đa `DB_POOL_MAX*2`; quá tải DB gate trả503. Role sai (superuser/bypass RLS/quyền ghi trong current schema) hoặc thiếu grants ->503. `/ready` vẫn chỉ kiểm tra connectivity read-only; provisioning/business smoke được mô tả trong `04_LOCAL_RUN.md`.

Các endpoint còn lại `/api/v2/orders`, `/checkout`, `/payments` và `/fulfillment` chưa có.

Tiền VND là số nguyên an toàn, giá/discount tính server-side; client không được cung cấp amount có thẩm quyền. Admin/customer ownership và role được xác minh server-side trước khi đọc DTO nhạy cảm.

## Phase 3 — Admin CRUD

Mutation Admin chỉ có hiệu lực khi `API_V2_ADMIN_WRITES_ENABLED=true` và writer credential hợp lệ. Khi tắt, endpoint mutation trả `405 READ_ONLY` trước body parsing. OWNER là role duy nhất được ghi.

Catalog PATCH cần `{version,...}` và chỉ sửa sản phẩm `sellable=false`; conflict trả `409 STALE_PRODUCT_VERSION`, published trả `409 PUBLISHED_PRODUCT_READ_ONLY`. Settings PATCH cần `{revision,values}`; revision là SHA-256 snapshot các override allowlist, conflict trả `409 REVISION_CONFLICT`. Discount create nhận `{id,rules}`; replace/patch/archive cần revision. Rule đã có reservation trả `409 DISCOUNT_RULES_LOCKED`; archive giữ row và chỉ tắt `is_active`. Audit được ghi atomically.
