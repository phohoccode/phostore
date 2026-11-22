# API V2 contract — Phase 1–7

Đây là contract mới của Nest V2, không áp dụng ngược lên V1.

## Routes đã triển khai trong Phase 1

| Method             | URL              | Auth                    | Success                                         | Failure                                               |
| ------------------ | ---------------- | ----------------------- | ----------------------------------------------- | ----------------------------------------------------- |
| GET (HEAD tự động) | `/api/v2/health` | public, nội bộ/loopback | 200 `status=ok,service=api,timestamp,requestId` | không truy vấn DB                                     |
| GET (HEAD tự động) | `/api/v2/ready`  | public, nội bộ/loopback | 200 `data.status=ready` khi DB probe thành công | 503 `DEPENDENCY_UNAVAILABLE` nếu thiếu/lỗi/timeout DB |

Success: `{ "data": { "status": "ok" }, "requestId": "<uuid>" }` (ready thay bằng `ready`).

Error: `{ "error": { "code": "INVALID_REQUEST", "message": "Invalid request." }, "requestId": "<uuid>" }`.

Mọi response có `x-request-id`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`. Không chứa connection string, host DB, credentials, role hay capabilities.

- Health/ready không nhận query parameter. Unknown/malformed query ->400.
- GET/HEAD không nhận body: Content-Length >64KiB trả413; body không rỗng hoặc Transfer-Encoding trả400 trước parser. Non-GET/HEAD dưới prefix bị405 trước parser trừ mutation allowlist Phase3/5. Body limit giữ64KiB; mutation không phải JSON hoặc có content encoding trả415.
- Unknown route ->404, không fallback sang V1. Route V1 như `/health`, `/admin/*`, `/webhooks/*`, `/checkout*` không được mount trong V2.
- Rate limit ->429 + Retry-After; peer IP từ socket, forwarded headers không tạo identity.
- 500/503 trả thông báo generic, không error stack/DB response/raw request.

## Phase 2 — catalog public và supplier read-only

`GET /api/v2/catalog/home`, `/catalog/categories`, `/catalog/products` và `/catalog/products/:id` trả catalog public đã qua gate `sellable`, supplier ENABLED và title approval. Product public có thêm `imageUrl`, `shortDescription`, `productType`, `lastSyncedAt` và các hướng dẫn/warranty đã được duyệt; giá vẫn là số nguyên VND, không có giá vốn/margin/purchase metadata. Tồn kho dùng ba trạng thái `AVAILABLE`, `OUT_OF_STOCK`, `UNKNOWN` và che số lượng khi snapshot stale/unknown.

`GET /api/v2/admin/suppliers` và `GET /api/v2/admin/suppliers/:supplierId/wallet` yêu cầu bearer token được Supabase xác minh và membership `admin_users` còn active với role `OWNER` hoặc `ADMIN`, cùng allowlist nếu được cấu hình. Wallet chỉ trả snapshot đã lưu, threshold VND từ cấu hình V2, không gọi refresh supplier; capability không có trả `409 CAPABILITY_UNAVAILABLE`. `GET /api/v2/admin/session` trả subject/role/capability đã xác minh; `GET /api/v2/admin/audit` trả audit page đã lọc metadata nhạy cảm; `GET /api/v2/admin/suppliers/:supplierId/health` trả freshness, sync attempt/error, wallet/sales state và cờ operations. V1 vẫn là owner của supplier POST, wallet refresh, sync mutation và sales mutation.

| Route                                 | Query hợp lệ                                                            | Shape của `data`                                                                                                                          |
| ------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `/catalog/home`                       | Không                                                                   | `{categories,products}` theo cùng snapshot đọc; tối đa12 sản phẩm mới nhất                                                                |
| `/catalog/categories`                 | Không                                                                   | `[{id,slug,name,productCount}]`; chỉ đếm sản phẩm đã được duyệt và public                                                                 |
| `/catalog/products`                   | `q`, `category`, `availability`, `page`, `limit`, `sort`                | `{items,page,limit,total,hasNext}`; total còn đúng cả trang rỗng                                                                          |
| `/catalog/products/:id`               | Không                                                                   | `{id,slug,imageUrl,title,description,shortDescription,priceVnd,currency,category,availability,stockFreshness,stockQuantity,lastSyncedAt}` |
| `/admin/catalog/products/operational` | `search`, `categoryId`, `supplierId`, `status`, `sort`, `page`, `limit` | V1-aligned admin projection including `supplierCostVnd`, margin, warnings, supplier/category and `websiteImageUrl`                        |
| `/admin/catalog/products/stats`       | `search`, `categoryId`, `supplierId`                                    | `{total,active,disabled,inStock,outOfStock,unpriced,attention}`                                                                           |
| `/admin/catalog/categories`           | `supplierId`                                                            | Category rows with active flag, product count and last sync                                                                               |
| `/admin/catalog/sync-runs`            | `id` optional                                                           | Read-only sync run history; V1 remains the sync writer/runner                                                                             |
| `/admin/catalog/health`               | Không                                                                   | Catalog sync health snapshot; không gọi provider                                                                                          |
| `/admin/suppliers`                    | `page`, `limit`                                                         | `{items:[{id,displayName,status,lastSyncedAt,snapshotFreshness,walletReadSupported}],page,limit,total}`                                   |
| `/admin/suppliers/:supplierId/wallet` | Không                                                                   | `{supplierId,currency,balanceVnd,lowBalanceThresholdVnd,isLowBalance,freshness,fetchedAt,lastAttemptAt,snapshotStatus}`                   |
| `/admin/session`                      | Không                                                                   | `{subject,role,isOwner,capabilities}`                                                                                                     |
| `/admin/audit`                        | `page`, `limit`, `action`, `aggregate`, `actor`                         | `{items,page,limit,total}`; metadata được lọc khóa nhạy cảm                                                                               |
| `/admin/suppliers/:supplierId/health` | Không                                                                   | `{supplierId,supplierStatus,freshness,sales,operations}`                                                                                  |

Các route đọc trong bảng có prefix `/api/v2`, dùng GET/HEAD và response no-store. Admin operational projection yêu cầu bearer + membership OWNER/ADMIN và dùng cùng supplier projection, giá vốn VND, cost/margin policy và filter của V1. Ảnh trả dưới public URL đã validate. V2 hỗ trợ `PUT /api/v2/admin/catalog/products/:id/website-image` với `If-Match: "<version>"` và body JPEG, PNG, WebP hoặc octet-stream tối đa5 MiB, cùng `DELETE` không có body. V2 giải mã/chuẩn hóa ảnh, upload qua Storage adapter server-only, cập nhật bằng version CAS và ghi audit trước khi dọn object cũ. Product item public không trả purchase requirements/raw supplier metadata. Category nhận UUID hoặc `category-UUID`; detail nhận UUID hoặc `product-UUID`. `q`/`search` trim tối đa100 ký tự, `%/_/\\` là ký tự literal. `sort=newest|price_asc|price_desc`, mặc định newest. `availability=AVAILABLE|OUT_OF_STOCK|UNKNOWN`. Product page mặc định1/24; limit1..100; `(page-1)*limit<=10000`. Supplier page mặc định1/25, page1..100 và limit1..100. Query lạ, trùng scalar hoặc sai kiểu bị400; product/nguồn không có trả404 (product ẩn cũng404).

`stockFreshness=FRESH|STALE|UNKNOWN`; stockQty của catalog đã hết không bị preflight ghi đè thành có hàng; preflight mới hơn có hiệu lực45 giây, snapshot catalog quá hạn hoặc tương lai thành UNKNOWN. Không trả stockQuantity khi stale/unknown.

Wallet có `currency=VND`; amount thiếu/ngoại tệ/chưa xác minh/số thập phân/âm/ngoài safe integer trả `balanceVnd=null`, `freshness=UNKNOWN`, `isLowBalance=null`. CanBoSo có thể dùng trường `balanceVnd` đã được adapter V1 lưu rõ ràng, hoặc `money.currency=VND`. Vuavia snapshot cũ chỉ có `UNVERIFIED` không tự relabel thành VND trong V2; cần refresh bằng luồng V1 được phép để có snapshot VND. Snapshot đã cũ, nằm tương lai hoặc lần refresh lỗi trả STALE; số dư cũ vẫn là snapshot, không phải cam kết số dư hiện tại. Raw provider errors/assets/metadata không được trả. `snapshotStatus=UNAVAILABLE|LAST_READ_FAILED|AVAILABLE`; status AVAILABLE chỉ nói có giá trị snapshot, đọc thêm freshness để biết còn mới hay không.

Admin chưa có Supabase config hoặc auth service timeout/malformed/oversize/DB unavailable ->503; credential sai/hết hạn ->401; membership inactive/SUPPORT/không có hoặc ngoài allowlist ->403. Token chỉ đến Supabase allowlisted origin với timeout3s, response max64KiB, không redirect. Auth claims/header role từ caller không quyết định quyền. Membership query và dữ liệu Admin nằm cùng transaction snapshot. Không cookie auth hoặc browser mutation nên không tạo CSRF endpoint mới.

Mỗi business read mở transaction READ ONLY, không ghi lease/rate-limit DB. Rate limit120/phút/socket mặc định (giữ trustProxy=false) và số business transaction đang chạy/chờ tối đa `DB_POOL_MAX*2`; quá tải DB gate trả503. Role sai (superuser/bypass RLS/quyền ghi trong current schema) hoặc thiếu grants ->503. `/ready` vẫn chỉ kiểm tra connectivity read-only; provisioning/business smoke được mô tả trong `04_LOCAL_RUN.md`.

Orders được triển khai dưới hai namespace Admin/customer trong Phase4; Phase5 có `/api/v2/customer/checkout`. `/api/v2/orders`, `/api/v2/checkout`, `/payments` và `/fulfillment` chưa có.

Customer routes bổ sung `GET /api/v2/customer/orders/:id/delivery` cho trạng thái đơn V1 và `GET /api/v2/customer/purchases/:id/delivery` cho purchase V2. Khi evidence đã `CONFIRMED`, không review và có delivery record sealed, V2 cho phép `GET /api/v2/customer/purchases/:id/download` tải ZIP sandbox đã giải mã trong bộ nhớ; ownership được kiểm tra theo customer identity, giới hạn 8 MiB và không bao giờ trả key/ciphertext/provider metadata. Đây là artifact V2, chưa giải mã hoặc tải artifact V1. `POST /api/v2/customer/orders/:id/refund` có logic ownership, captured-payment evidence, lock/CAS, audit và recovery notification khi `API_V2_CUSTOMER_REFUNDS_ENABLED=true` cùng writer role được phê duyệt; mặc định cờ tắt và trả `503 REFUND_V1_OWNER_ACTIVE` để V1 tiếp tục là owner. Các lỗi customer đều dùng requestId và safe envelope.

## Phase 3 — Admin CRUD

Mutation Admin chỉ có hiệu lực khi `API_V2_ADMIN_WRITES_ENABLED=true` và writer credential hợp lệ. Khi tắt, endpoint mutation trả `405 READ_ONLY` trước body parsing. OWNER là role duy nhất được ghi.

Catalog PATCH cần `{version,...}` và chỉ sửa sản phẩm `sellable=false`; conflict trả `409 STALE_PRODUCT_VERSION`, published trả `409 PUBLISHED_PRODUCT_READ_ONLY`. Settings PATCH cần `{revision,values}`; revision là SHA-256 snapshot các override allowlist, conflict trả `409 REVISION_CONFLICT`. Discount create nhận `{id,rules}`; replace/patch/archive cần revision. Rule đã có reservation trả `409 DISCOUNT_RULES_LOCKED`; archive giữ row và chỉ tắt `is_active`. Audit được ghi atomically.

## Phase 4 — Orders read-only

| GET/HEAD route                | Quyền                                                          | Response `data`                                                     |
| ----------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------- |
| `/api/v2/admin/orders`        | Verified bearer + active OWNER/ADMIN                           | `{items,page,limit,total,hasNext}`                                  |
| `/api/v2/admin/orders/:id`    | Quyền Admin như trên                                           | DTO order + `timeline,timelineHasMore`                              |
| `/api/v2/customer/orders`     | Verified Supabase bearer + SUPABASE identity verified trong DB | Page, chỉ chứa đơn thuộc customer đó                                |
| `/api/v2/customer/orders/:id` | Ownership cùng snapshot đọc                                    | Chi tiết + timeline; đơn khác customer và UUID không tồn tại đều404 |

Query strict cho cả hai list: `page>=1`, `limit1..100` (customer1..50), `search` tối đa200 ký tự, `status`, `channel`, `from`, `to`. Mặc định Admin1/25, customer1/20. `(page-1)*limit<=10000`; sort cố định createdAt DESC + id DESC. Trang rỗng vẫn có total đúng cùng snapshot. Search literal chỉ public code/title; không tìm email, tài khoản giao, API key, supplier ref hoặc payment token. `channel=TELEGRAM_QR|TELEGRAM_STARS|WEBSITE|UNKNOWN`. `from/to` là ISO có timezone, from inclusive/to exclusive; khi có cả hai phải from<to và khoảng tối đa366 ngày. Detail không nhận query. Không chấp nhận `customerId`, `subject`, `role` từ caller.

`status` so khớp trạng thái tổng hợp V2 (khác filter chồng lấn của Admin V1): refund ưu tiên, rồi fulfillment đã kiểm chứng, trạng thái mua, rồi payment intent hiện hành/legacy payment. `ATTENTION` là cờ payment review, purchase reconciling/failed, delivery failed/uncertain/thiếu evidence hoặc refund pending. Các trạng thái hợp lệ được khai báo trong `order-read.model.ts`; không pass-through trạng thái tùy ý. `CANCEL_PENDING` phản ánh cancellation của current intent. Không tính lại giá từ catalog: amount dùng snapshot total, fallback snapshot unit*quantity cho legacy, luôn VND integer an toàn. Dữ liệu tiền ngoài safe integer trả503.

Core DTO: `{id,publicCode,productTitle,quantity,amountVnd,currency,createdAt,updatedAt,status,paymentStatus,purchaseState,fulfillmentState,refundState,deliveryEvidence}`. Admin thêm `{customerRef,channel,mode,deliveryChannel,needsAttention}`; customerRef là hash của UUID, không phải PII thật. Nếu fulfillment lưu DELIVERED nhưng evidence thiếu, status/fulfillmentState thành UNKNOWN, evidence UNVERIFIED. Đây là trạng thái đơn V1; download V2 chỉ có trên purchase route sau khi sealed delivery đã được kiểm chứng.

Detail có tối đa100 event mới nhất theo createdAt DESC/id DESC và `timelineHasMore` khi còn lịch sử. Event chỉ `{id,source,state,createdAt}`; `source=PAYMENT|PURCHASE|DELIVERY`, state được allowlist hoặc UNKNOWN. Không có raw kind/reason/reference/message IDs/metadata, delivery credentials, giá vốn, QR/checkout URLs hoặc callback token trong bất kỳ DTO/log nào. Mọi route `no-store`, chung requestId và safe envelope.

Token hết hạn/sai, customer identity thiếu hoặc chưa verified ->401. Admin inactive/role ngoài OWNER/ADMIN/không có membership ->403. Auth outage/oversize/malformed/DB lỗi/grant thiếu ->503. Không provision identity, không gia hạn session, không update lastSeen, ghi audit read hoặc chạy reconciliation/refresh. Chỉ GET/HEAD; cả khi flag Admin CRUD bật, order mutation/download/refund/fulfillment retry vẫn405/404 theo boundary.

## Phase 5 — checkout intent an toàn, payment tắt

Phase 5 không tạo bản ghi `orders` V1. Nó tạo một intent riêng trong `api_v2_checkout_intents` để xác nhận giá và tồn kho trước khi có quyết định bật payment ở Phase 6.

- `POST /api/v2/customer/checkout/quote`: customer Supabase đã xác minh gửi `{productId,quantity}`. Server kiểm tra sản phẩm public, supplier gate, maintenance, giá VND, version và stock; trả quote HMAC sống 120 giây. Quote không giữ tồn kho.
- `POST /api/v2/customer/checkout`: chỉ hoạt động khi `API_V2_CHECKOUT_ENABLED=true`, nhận `{quoteToken,idempotencyKey}`. Server khóa dòng `store_products`, kiểm tra lại mọi điều kiện và lưu snapshot title/version/unit/total/binding trong transaction SERIALIZABLE cùng audit. Cùng khóa + cùng payload trả cùng intent; khác payload trả conflict.
- `GET /api/v2/customer/checkout/intents/:id`: chỉ customer sở hữu được xem intent; ID khác trả404.

Checkout website giới hạn 20 lần quote có `discountCode` mỗi phút theo customer. Intent giữ snapshot giá và revision. Payment reservation khóa dòng mã giảm giá, kiểm tra lại hạn mức và snapshot, rồi giữ lượt trong cùng transaction với payment và outbox. Payment `PAID` đổi lượt sang `REDEEMED`. Hủy xác nhận hoặc hết hạn trước khi dispatch giải phóng lượt. Kết quả provider chưa rõ giữ lượt để đối soát.

Intent có `owner=API_V2`, `state=AWAITING_PAYMENT_ACTIVATION`, `payment.enabled=false`, và có stock reservation V2 hết hạn theo `quote_expires_at`. Khi replay sau khi reservation hết hạn hoặc bị release, snapshot intent vẫn được trả nhưng `stockReserved=false`; replay không tự tạo lại reservation. Không có payment intent/payment row, V1 order, worker job, supplier POST, fulfillment hoặc webhook. Giá client không được tin; amount chỉ lấy từ snapshot server. Bảng intent và reservation bất biến bằng trigger và chỉ role checkout riêng được insert. Migration `apps/api-v2/sql/phase05-checkout.sql` và `phase15-checkout-stock.sql` phải được DBA review/apply riêng; app không tự chạy migration.

Quote trả `200` với `data={quoteToken,product:{id,title,version},quantity,unitPriceVnd,totalVnd,currency,expiresAt,stockReserved:false,paymentEnabled:false}`. Có thể gửi `discountCode` sau khi DBA áp dụng `phase17-checkout-discounts.sql`; response thêm `subtotalVnd`, `discountVnd` và `appliedCode`, còn quote fingerprint giữ cả mã, revision và số tiền giảm. Product ID phải UUID, quantity nguyên1..100, idempotency key20..128 ký tự `[A-Za-z0-9_-]`. Quote không nhận amount, giỏ nhiều sản phẩm hoặc purchase input. Stock snapshot phải còn mới (tối đa60 giây; preflight45 giây); tạo intent không cam kết hoặc trừ tồn kho. Price/terms/input và quyền sở hữu phải được xác minh lại khi thiết kế payment Phase6, không được dùng intent này để bỏ qua guard V1.

`POST /api/v2/checkout/quote` nhận `items` và `discountCode` theo định dạng giỏ hàng website, xác thực customer bearer. Mỗi giỏ đọc sản phẩm và tồn kho trong cùng snapshot. Quote một sản phẩm thuộc loại account không cần purchase input có token 30 giây dùng được tại `POST /api/v2/customer/checkout`. Giỏ nhiều sản phẩm trả `MULTI_ITEM_CHECKOUT_UNSUPPORTED` trong `checkoutBlockReason`.

`POST /api/v2/checkout` nhận một product UUID, quantity và một trong `idempotencyKey` hoặc `checkoutKey`. V2 xác minh giá, tồn kho và discount trong transaction ghi intent. Khi có quote token, product, quantity và mã giảm giá phải khớp token.

Create trả `201` với `stockReserved=true` khi reservation còn hiệu lực. Replay và detail trả snapshot intent cùng trường `stockReserved`, phản ánh reservation hiện tại và có thể là `false` sau expiry/release. Một key được namespace theo subject; replay phải gửi nguyên quoteToken ban đầu, kể cả khi quote đã hết hạn hoặc catalog đã đổi. Đổi quote nhưng giữ key trả409. Khi secret được rotate, quote ký bằng secret cũ không còn được chấp nhận; detail bằng ID vẫn đọc được. Chưa có keyring/rotation grace period.

Các lỗi checkout an toàn: `409 QUOTE_INVALID|QUOTE_EXPIRED|PRODUCT_UNAVAILABLE|QUOTE_STALE|IDEMPOTENCY_CONFLICT|CHECKOUT_RETRY_REQUIRED`. Khi cờ tắt, create trả405 trước parser; quote thiếu signing config hoặc DB/auth/grants lỗi trả503. Chỉ hai POST chính xác được allowlist; cùng boundary JSON Bearer/no Origin-cookie-fetch-site/query/body limit như mutation Admin. Pool checkout tối đa2 connections, admission4; giao dịch DB có tối đa2 retry nội bộ, lỗi commit mơ hồ trả503. Client có thể gửi lại cùng key/token để tìm snapshot đã commit; không tạo key mới khi chưa biết kết quả.

## Phase 6 — payment evidence và reconciliation, live OFF

- `POST /api/v2/customer/checkout/intents/:id/payment`: body `{}`, customer sở hữu intent. Reserve payment theo intent, kiểm tra lại giá/version/binding/tồn kho, tạo V2 payment và outbox CREATE_LINK đang BLOCKED. Trả202 kể cả replay, không trả QR hay link.
- `GET /api/v2/customer/payments/:id`: customer sở hữu; khác customer hoặc không tồn tại đều404.
- `GET /api/v2/admin/payments/:id` trả `AdminPaymentDetail` cho Admin/Owner. Projection gộp snapshot, chữ ký, trạng thái xử lý, refund và lịch sử sự kiện. Chi tiết dùng cùng trạng thái với danh sách admin. Khi `API_V2_PAYMENT_ENABLED=true`, danh sách, reconciliation queue, chi tiết, health và summary đọc cả hai ledger.
- `POST /api/v2/payment/webhooks/payos`: không bearer; yêu cầu JSON, không Origin/cookie/Sec-Fetch-Site/query/encoding. Raw body tối đa64KiB được giữ trước parser; SDK PayOS xác minh phần data gốc. Envelope code/success không quyết định kết quả. Chỉ trả `{code:'00',desc:'success'}` sau khi đã có durable evidence và xử lý thành công/quarantine.
- `POST /api/v2/admin/payments/:id/reconcile`: body `{}`, OWNER-only. Chỉ xử lý tối đa20 evidence đã verified chưa xử lý, không gọi PayOS GET hoặc tự xác nhận tiền.

Các bảng V2 tách biệt với V1. Payment snapshot bất biến, trạng thái PAID không bị downgrade. Amount/currency/merchant/link/description mismatch, receipt reuse/additional hoặc late/closed chuyển review. Unknown order được quarantine terminal trong inbox. Inbox được commit trước transaction state/audit/outbox; nếu transaction xử lý thất bại thì trả503 và evidence chờ retry qua webhook hoặc reconcile. Replay normalize theo data; raw-body hash giữ lần nhận đầu. Outbox chỉ lưu operation, dispatch_state luôn BLOCKED và không có consumer.

Cả env và durable runtime control phải cho phép V2 merchant riêng; fingerprint xuất hiện trong payment_intents V1 sẽ bị từ chối. Runtime role không cấp approval hoặc bind provider link. Vì Phase6 chưa phát hành link, state PENDING/PAID chỉ có thể được kiểm tra bằng fixture provider binding trong test; runtime không tự bịa link để nhận tiền. Không dùng endpoint này để thay webhook V1.

Payment refund contract dùng `POST /api/v2/customer/orders/:id/refund`: mặc định bị khóa bởi `API_V2_CUSTOMER_REFUNDS_ENABLED=false`; khi staging bật cùng writer role riêng, request kiểm tra captured payment evidence, khóa order, chống trùng, ghi refund request/event/audit và recovery notification. Không có QR PayOS thật, không có provider refund call và không tự chuyển ownership production.

## Phase 7 — purchase/fulfillment evidence, live POST OFF

- `POST /api/v2/customer/payments/:id/purchase`: customer sở hữu payment PAID đã verified; reserve purchase theo supplier binding snapshot, source/cost/quantity và supplier capability. Cùng payment trả cùng purchase intent. `dispatchEnabled=false`. Registry hiện bao phủ SumiStore, CanBoSo và Vuavia; provider lookup/idempotency đều `UNVERIFIED` cho tới khi có contract/approval riêng.
- `GET /api/v2/customer/purchases/:id`, `GET /api/v2/admin/purchases/:id`: ownership/membership, trả state/quantity/review flag, thời gian và `deliveryAvailable`; không trả supplier reference, cost, dispatch token, encrypted delivery hoặc source snapshot. `GET /api/v2/customer/purchases/:id/delivery` chỉ trả access state và download descriptor; `GET .../download` chỉ hoạt động với delivery đã kiểm chứng.
- `POST /api/v2/internal/fulfillment/evidence`: internal relay, không dùng browser auth. Raw body tối đa64KiB, headers `x-v2-evidence-timestamp` (±5 phút) và HMAC `x-v2-evidence-signature`; payload yêu cầu eventId/operationKey/supplierId/dispatchToken/result. Chỉ evidence khớp dispatch fence đã được lưu mới được nhận.
- `POST /api/v2/admin/purchases/:id/reconcile`: OWNER-only, drain tối đa20 evidence chưa xử lý; không gọi supplier và không tạo POST mới.

`GET /api/v2/admin/operations/worker/metrics`: OWNER/ADMIN read-only, trả lease holder/expiry, queue counts (`QUEUED`, `RUNNING`, `RETRY`, `SUCCEEDED`, `DEAD`, `REQUIRES_OWNER`) và reconciliation counts. Khi worker flag tắt, route chỉ trả metrics V2 rỗng sau khi kiểm tra membership; không đọc V1 worker state. Worker scheduler/retry chỉ khởi động khi `API_V2_WORKER_ENABLED=true` và owner V2 đã được xác nhận ở cả config lẫn `api_v2_worker_leases.owner`.

Purchase cost dùng VND từ source snapshot, tách khỏi sale amount. Khi `API_V2_FUNDING_GATE_ENABLED=true`, V2 khóa theo supplier, yêu cầu snapshot VND còn mới, trừ các khoản `RESERVED|SETTLED`, áp dụng buffer và ghi funding reservation theo purchase; kết quả chưa rõ vẫn giữ khoản giữ. Evidence `CONFIRMED` phải khớp quantity/unit cost/VND, dispatch token và provider reference; delivery items được AES-256-GCM seal với AAD customer/purchase/operation/token. `PENDING`, `FAILED`, `UNKNOWN`, mismatch, reference reuse hoặc payment review đi vào review/RECONCILE_REQUIRED. Purchase state không downgrade; một dispatch token không thể dùng cho purchase khác. Outbox `DISPATCH`/`FULFILLMENT_CONFIRMED` luôn BLOCKED; worker operational không phải fulfillment dispatch consumer và không tự gọi supplier.

Env Phase7 mặc định `API_V2_FULFILLMENT_ENABLED=false`, `API_V2_FULFILLMENT_LIVE_ENABLED=false`, `API_V2_FULFILLMENT_SANDBOX_ENABLED=false`, DSN/secret/encryption key riêng. Live flag luôn bị reject; sandbox chỉ được bật ở development/test và bị từ chối ở production, mô phỏng Telegram bằng hash deterministic và không mở socket. Migration `phase07-fulfillment.sql` và `phase09-supplier-funding.sql` additive, phụ thuộc Phase5/6/7, DBA apply staging thủ công. Không có thay đổi V1 orders, supplier_purchases, fulfillments, worker_jobs, Telegram thật hoặc artifact V1.

Tiền VND là số nguyên an toàn, giá/discount tính server-side; client không được cung cấp amount có thẩm quyền. Admin/customer ownership và role được xác minh server-side trước khi đọc DTO nhạy cảm.

## Checkout website, giao hàng và liên kết Telegram

- `POST /api/v2/checkout` trả 200. Khi payment V2 được cấu hình, lệnh reserve payment và trả `PaymentView` với token. Nếu payment V2 tắt, phản hồi là intent. `GET /api/v2/checkout/:token` yêu cầu bearer của chủ đơn website và trả `PaymentView` từ ledger V2 hoặc lịch sử V1. Token không hợp lệ trả 400. Token của khách khác trả 404.
- `GET /api/v2/customer/purchases/:id/delivery` trả thêm `telegramDeliveryState`. Admin thấy từng phần, số lần thử và message ID đã xác nhận. Owner retry phần đã xác định gửi thất bại qua route delivery retry. Các lần gửi chưa rõ kết quả được đưa vào đối soát.
- `POST /api/v2/customer/auth/telegram/link` nhận body rỗng hoặc `{}` với bearer. Phản hồi gồm `botStartPayload`, `expiresAt` và `botUsername`. Xác nhận diễn ra qua chat riêng và challenge được tiêu thụ trong cùng giao dịch cập nhật identity.
- Danh sách và chi tiết order của admin và customer đọc cả đơn V1 lẫn payment V2 khi tính năng V2 bật. Payment UUID là ID order V2. `POST /api/v2/customer/orders/:id/download` nhận payment UUID hoặc mã `V2-…`, kiểm tra chủ đơn, receipt thanh toán và sealed fulfillment. Checkout Telegram cần ACK đầy đủ trước khi tải qua route này. Tham số `format=zip` giữ contract đóng gói ZIP.
- Phase24 bổ sung điều kiện cấu hình và phê duyệt live riêng trong DB. Worker yêu cầu lease V2 và ghi dispatch fence trước khi gọi PayOS hoặc supplier. Các cờ live mặc định `false`.
- Phase27 chỉ cho phép giải phóng funding chưa dispatch. Entitlement claims được khóa theo fingerprint và kiểm tra với claim V1 trước khi chấp nhận evidence giao hàng live. Bản ghi coverage ví độc lập cần match supplier reference, dispatch credential fingerprint và snapshot balance.
- `POST /api/v2/admin/fulfillment/:id/recover-historical-purchase` nhận `{source:"ESCROW"|"SUPPLIER_HISTORY",dryRun}`. Preview mặc định bật và chỉ trả mã đơn, số lượng, kết quả đối soát và fingerprint. Khi thực thi, route yêu cầu approval theo fingerprint và ownership V2, sau đó ghi fulfillment, delivery job và audit trong cùng giao dịch. Luồng phục hồi không phát sinh supplier POST.
