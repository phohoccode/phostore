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
