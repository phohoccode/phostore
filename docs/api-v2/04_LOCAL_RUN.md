# Chạy V1 và V2 độc lập trên local

Không thay URL V1, UI/BFF/Bot hay proxy production. Dùng Node22 và pnpm10.34.5.

## Cài và build

```powershell
pnpm install --frozen-lockfile
pnpm --filter @sumistore/api build
pnpm build:api-v2
pnpm --filter @sumistore/api-v2 typecheck
pnpm --filter @sumistore/api-v2 lint
pnpm test:api-v2
pnpm verify:api-v2-isolation
```

V2 build dùng TypeScript project references cho config/database, không cần Nest CLI global. V2 test sử dụng fixture DB local đã được `isolatedTestDatabase` xác minh là local và tạo schema riêng. Không dùng production DATABASE_URL cho tests. Pool runtime của V2 chỉ đọc; fixture test mới có quyền tạo/xóa schema riêng.

## Hai terminal riêng

Terminal V1: giữ nguyên lệnh và cấu hình đang dùng: `pnpm dev:api`. Không dùng env V2 để bật/tắt V1. Khi thử V1 trên local phải giữ payment/purchase/bot disabled theo môi trường test của bạn.

Terminal V2, cách health-only an toàn, không nạp `.env` V1:

```powershell
$env:APP_ENV='development'
$env:API_V2_HOST='127.0.0.1'
$env:API_V2_PORT='3002'
# Chỉ xóa biến trong terminal V2 nếu muốn chạy health-only.
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
pnpm build:api-v2
pnpm start:api-v2
```

Nếu cần readiness DB local, truyền DATABASE_URL local của `compose.yml` cho riêng terminal V2:

```powershell
$env:DATABASE_URL='postgresql://sumistore:sumistore_dev_only@127.0.0.1:54329/sumistore'
pnpm start:api-v2
```

Hoặc dùng file env riêng không commit: copy `apps/api-v2/.env.example` tới `.env.v2.local`, chỉnh giá trị rồi chạy `node --env-file=.env.v2.local apps/api-v2/dist/main.js` tại root. Không copy secret production vào file ví dụ. `pnpm dev:api-v2` hỗ trợ watch, cũng chỉ nhận env của process và không tự load file V1.

Smoke GET:

```powershell
curl.exe -i http://127.0.0.1:3001/health
curl.exe -i http://127.0.0.1:3002/api/v2/health
curl.exe -i http://127.0.0.1:3002/api/v2/ready
curl.exe -i http://127.0.0.1:3001/api/v2/health
```

V1 health200; V2 health200; V2 ready200 khi DB thực sự truy cập được hoặc503 khi thiếu/lỗi DB; V1 `/api/v2/health`404. Ctrl+C terminal V2 chỉ dừng V2, V1 tiếp tục hoạt động. Port3001 là default V1, dùng port thực nếu đã override.

## Docker V2 local — project riêng

```powershell
docker compose -f apps/api-v2/compose.local.yml build api-v2
docker compose -f apps/api-v2/compose.local.yml up -d api-v2
curl.exe -i http://127.0.0.1:13002/api/v2/health
docker compose -f apps/api-v2/compose.local.yml stop api-v2
```

Mặc định Docker V2 health-only, ready503. Muốn probe PostgreSQL local đã chạy: đặt `API_V2_LOCAL_DATABASE_URL=postgresql://sumistore:sumistore_dev_only@host.docker.internal:54329/sumistore` trước `up`. Giá trị này chỉ dành Docker local. Không có `depends_on` tới app V1 hoặc worker và không chạy migration lúc khởi động.

## Rollback V2

- Local process: Ctrl+C terminal V2; không dừng terminal V1.
- Docker: `docker compose -f apps/api-v2/compose.local.yml stop api-v2`; sau đó có thể `rm -f api-v2` trong đúng file/project V2. Không dùng `docker compose down` của production/V1.
- Không có schema migration, queue ownership hay consumer cutover nên không cần rollback data.
- Nếu sau này có proxy V2 đã được duyệt, rollback rule `/api/v2/` riêng; giữ nguyên mọi rule V1. Phase1 hiện không thêm rule proxy nào.

Config riêng: API_V2_PORT3002; HOST127.0.0.1; LOG_LEVELinfo; DB_POOL_MAX3 (1..10); DB_TIMEOUT_MS1500 (100..5000); RATE_LIMIT_MAX120 (1..600)/phút/socket peer. Docker override HOST0.0.0.0 nhưng publish chỉ loopback. Không cấu hình trust proxy tùy ý.

## Phase 2 — đọc dữ liệu thật

`DATABASE_URL` trong process V2 cần trỏ đến tài khoản DB **chỉ đọc riêng**, không dùng owner/Supabase service role đang phục vụ V1. Tài khoản local owner ở ví dụ readiness phía trên chỉ dùng probe kết nối; business routes sẽ trả 503 nếu role có quyền ghi/superuser/bypass RLS. Không đổi `DATABASE_URL` của process V1.

DBA chuẩn bị role và grants theo môi trường (không có script tự chạy khi app khởi động):

- `LOGIN`, không `SUPERUSER`, `BYPASSRLS` hay membership thừa hưởng quyền ghi. Không sở hữu bảng/schema V1; không có INSERT/UPDATE/DELETE/TRUNCATE kể cả grant theo cột.
- `USAGE` đúng schema và `SELECT` vào `catalog_supplier_projection`, `store_products`, `categories`, `suppliers`, `audit_logs`, `admin_users`, `supplier_read_state`, `supplier_balance_snapshots`, `catalog_sync_runs`. Không cần grants orders/payments/delivery/customer.
- Các bảng đã bật RLS cần policy SELECT chỉ áp dụng cho role V2; không tắt RLS, không grant cho PUBLIC/anon/authenticated để tiện chạy. Phải review với DBA trước khi provisioning production. Quyền DB của server cho phép đọc snapshot; HTTP tiếp tục lọc DTO và kiểm tra membership Admin.
- Kiểm tra schema/projection hiện tại (migrations V1 đến 0066/0067) đã có ở môi trường mục tiêu; V2 không tự chạy hay sửa migration. Readiness chỉ xác nhận kết nối DB, **không chứng nhận grants/RLS cho business routes**; phải smoke catalog + Admin thật trong staging.

Các biến mới, chỉ inject cho V2:

| Biến                               | Mặc định / ý nghĩa                                                                                        |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `API_V2_STOCK_MAX_AGE_SECONDS`     | 60; 1..86400, đồng bộ với policy freshness V1 trước rollout                                               |
| `API_V2_LOW_BALANCE_THRESHOLD_VND` | 100000; integer an toàn >=0; đặt cùng threshold V1/UI                                                     |
| `API_V2_SUPABASE_URL`              | HTTPS project origin `.supabase.co`; chỉ cần cho Admin                                                    |
| `API_V2_SUPABASE_ANON_KEY`         | publishable/anon key của cùng project để GET user; không cần service-role secret                          |
| `API_V2_ADMIN_SUBJECT_ALLOWLIST`   | UUID cách nhau dấu phẩy; rỗng = membership DB quyết định; nếu V1 có allowlist cần cấu hình cùng danh sách |

Không có biến mới cho API key nhà cung cấp vì V2 chỉ đọc snapshot DB. Auth thiếu cấu hình trả503 nếu có bearer hợp lệ, thiếu/sai bearer trả401, không có membership/quyền trả403. Không gửi token bằng query string; không đưa token thật vào lệnh mẫu hoặc docs.

Public smoke: `curl.exe -i http://127.0.0.1:3002/api/v2/catalog/products?limit=24`. Admin smoke chạy bằng test client server-side với session bearer hợp lệ, kiểm tra `/api/v2/admin/suppliers` và `/api/v2/admin/suppliers/vuavia/wallet`. UI/BFF/Bot chưa gọi V2.

Test đầy đủ: PostgreSQL local từ `docker compose -f compose.yml up -d postgres`, sau đó `pnpm test:api-v2`. Fixture chỉ tạo role/policy/schema có tên ngẫu nhiên trong DB local được validator xác minh và tự dọn sau test. Regression V1 cần `NODE_ENV=test`, `APP_ENV=test` vì fulfillment fixtures từ chối môi trường khác; không bypass guard hoặc sửa V1 để chạy test.
