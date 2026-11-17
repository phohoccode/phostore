# SumiStore Telegram Bot

Hệ thống bán sản phẩm số qua Telegram cho cửa hàng sử dụng nguồn cung SumiStore. Khách hàng duyệt sản phẩm và theo dõi đơn trong bot; nhân viên quản lý danh mục, thanh toán và xử lý đơn qua Admin Dashboard. Tích hợp payOS cho thanh toán, mua hàng từ nhà cung cấp và giao sản phẩm qua tin nhắn riêng hoặc tệp ZIP.

## Chức năng chính

- Duyệt danh mục dạng lưới, xem sản phẩm, giá bán VND và chọn số lượng trong Telegram.
- Tạo đơn với giá và thông tin sản phẩm được lưu tại thời điểm đặt hàng; tạo QR thanh toán theo chế độ được cấu hình.
- Xác minh thông báo thanh toán từ payOS và theo dõi riêng trạng thái thanh toán, mua nguồn, giao hàng.
- Xử lý mua nguồn, mã hóa dữ liệu sản phẩm và giao thông tin hoặc ZIP; hỗ trợ trang web xem đơn và tải ZIP cho đúng chủ đơn khi đủ điều kiện.
- Tra cứu đơn của khách và gửi yêu cầu hoàn tiền cho đơn đủ điều kiện.
- Quản trị sản phẩm, giá bán, đồng bộ danh mục, thanh toán, vận hành đơn và xem xét yêu cầu hoàn tiền với phân quyền quản trị.

Luồng xử lý phản ánh phần có trong source. Đã thanh toán không đồng nghĩa đã mua nguồn hoặc đã giao hàng. Yêu cầu hoàn tiền không phải xác nhận đã hoàn tiền. Thanh toán cho hàng số trên Telegram còn cần đáp ứng chính sách nền tảng; khả năng tra cứu trạng thái đơn thực tế từ nhà cung cấp chưa được xác minh.

## Thành phần hệ thống

| Thành phần | Trách nhiệm |
|---|---|
| `apps/bot` | Bot grammY phục vụ danh mục, đặt hàng, tra cứu đơn và yêu cầu hỗ trợ qua Telegram. |
| `apps/admin` | Ứng dụng Next.js gồm Admin Dashboard, lớp API trung gian cho trình duyệt và trang đơn hàng của khách. |
| `apps/api` | API Fastify xác thực quản trị, cung cấp dữ liệu nghiệp vụ và tiếp nhận webhook payOS. |
| `apps/worker` | Xử lý hàng đợi bền vững cho đồng bộ danh mục, mua nguồn, giao hàng và phục hồi tác vụ. |
| `packages/catalog` | Đồng bộ dữ liệu nguồn, quản lý danh mục bán. |
| `packages/customer` | Quyền truy cập đơn của khách. |
| `packages/payments`, `packages/payos` | Quản lý yêu cầu thanh toán, tích hợp payOS và xác minh sự kiện thanh toán. |
| `packages/sumistore`, `packages/fulfillment` | Tích hợp SumiStore Partner API v1 và xử lý mua, đóng gói, giao sản phẩm. |
| `packages/admin-server`, `packages/contracts` | Client API phía máy chủ, quản lý phiên quản trị và kiểu dữ liệu dùng chung. |
| `packages/database` | Kết nối PostgreSQL, migration và hàng đợi tác vụ. |
| `packages/config` | Cấu hình runtime, schema validation bằng Zod. |
| `packages/security` | Mã hóa dữ liệu nhạy cảm. |
| `packages/shared` | Tiện ích dùng chung giữa các package. |

PostgreSQL lưu danh mục, đơn hàng, thanh toán, lịch sử và hàng đợi tác vụ. Supabase Auth xác thực tài khoản quản trị; cấu hình Auth tách biệt với kết nối cơ sở dữ liệu.

## Công nghệ chính

- TypeScript, Node.js, pnpm workspace (monorepo).
- Next.js 14, React 18 và Tailwind CSS cho giao diện web.
- Fastify cho API; grammY cho Telegram Bot.
- PostgreSQL 16 và Supabase Auth.
- payOS, SumiStore Partner API v1.
- Docker và Docker Compose để đóng gói và triển khai.

## Cấu trúc dự án

```
apps/
  admin/        # Next.js Admin Dashboard + trang đơn hàng khách
  api/          # Fastify API server
  bot/          # Telegram Bot (grammY)
  worker/       # Background worker (hàng đợi, đồng bộ, mua, giao)
packages/
  admin-server/ # Client API phía server cho Admin
  catalog/      # Đồng bộ danh mục từ nhà cung cấp
  config/       # Cấu hình runtime (Zod schema)
  contracts/    # Kiểu dữ liệu dùng chung
  customer/     # Quyền truy cập đơn khách
  database/     # PostgreSQL connection, migration, queue
  fulfillment/  # Mua, đóng gói, giao sản phẩm
  payments/     # Quản lý thanh toán
  payos/        # Tích hợp payOS
  security/     # Mã hóa dữ liệu
  shared/       # Tiện ích dùng chung
  sumistore/    # SumiStore Partner API v1 client
deploy/         # Compose production, Nginx config, deploy scripts
supabase/
  migrations/   # SQL migration files (0001–0053)
  storage/      # Storage provisioning scripts
docs/           # Tài liệu kiến trúc, audit, QA, API contracts
scripts/        # Build, test, config check scripts
tests/          # Playwright, smoke, performance, deploy tests
```

## Yêu cầu

- Node.js >= 22.13.1 < 23 (xem [.nvmrc](.nvmrc))
- pnpm 10.34.5 (xem `packageManager` trong [package.json](package.json))
- Docker và Docker Compose (cho PostgreSQL local và triển khai production)

## Bắt đầu

### Cài đặt dependencies

```powershell
pnpm install --frozen-lockfile
```

### Cấu hình môi trường

Tạo `.env` từ [.env.example](.env.example) nếu chưa có:

```powershell
if (!(Test-Path -LiteralPath .env)) { Copy-Item -LiteralPath .env.example -Destination .env }
```

Cấu hình `.env` với:
- `DATABASE_URL` trỏ tới PostgreSQL local (mặc định compose.yml: `postgresql://sumistore:sumistore_dev_only@127.0.0.1:54329/sumistore`)
- Thông tin Supabase Auth (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SECRET_KEY`)
- Khóa phiên Admin (`ADMIN_SESSION_ENCRYPTION_KEY_BASE64`)

Giữ các chế độ an toàn khi thiết lập local:
- `PAYMENT_RUNTIME_MODE=disabled`
- `PURCHASE_RUNTIME_MODE=disabled`
- `BOT_POLLING_ENABLED=false`
- `SALES_MAINTENANCE=true`
- `ADMIN_BOOTSTRAP_ENABLED=false`
- `LIVE_READ_ONLY_CONSENT=false`

Không commit giá trị thật vào repository.

### PostgreSQL và migration

```powershell
docker compose -f compose.yml up -d postgres
pnpm db:where       # kiểm tra kết nối
pnpm db:migrate     # chạy migration
```

[compose.yml](compose.yml) ánh xạ PostgreSQL 16 vào `127.0.0.1:54329`.

### Build và chạy

```powershell
# Build tất cả packages
pnpm build

# Chạy từng service riêng
pnpm dev:api        # API tại port 3001
pnpm dev:admin      # Admin Dashboard tại port 3000
pnpm dev:bot        # Telegram Bot
pnpm dev:worker     # Background worker

# Hoặc chạy tất cả cùng lúc (rebuild trước, rồi chạy song song)
pnpm dev
```

Xem [hướng dẫn chạy local](docs/reports/admin-stabilization/RUN_LOCAL_STACK.md) để biết chi tiết từng bước và điều kiện tiên quyết.

## Biến môi trường

Tham chiếu đầy đủ trong [.env.example](.env.example) (local) và [.env.production.example](.env.production.example) (production). Các nhóm chính:

| Nhóm | Biến thiết yếu | Mô tả |
|---|---|---|
| Runtime | `NODE_ENV`, `APP_ENV`, `API_PORT` | Chế độ chạy và cổng API |
| Database | `DATABASE_URL` | Connection string PostgreSQL |
| Supabase | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SECRET_KEY` | Auth cho quản trị |
| Admin | `ADMIN_SESSION_ENCRYPTION_KEY_BASE64`, `ADMIN_ALLOWED_ORIGINS` | Phiên và CORS quản trị |
| Telegram | `TELEGRAM_BOT_TOKEN`, `BOT_POLLING_ENABLED` | Bot credentials và chế độ update |
| payOS | `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY` | Thanh toán (tắt khi `PAYMENT_RUNTIME_MODE=disabled`) |
| Supplier | `SUMISTORE_PARTNER_API_KEY` | Mua nguồn (tắt khi `PURCHASE_RUNTIME_MODE=disabled`) |
| Fulfillment | `FULFILLMENT_ENCRYPTION_KEY_BASE64` | Mã hóa dữ liệu giao hàng |
| Customer | `CUSTOMER_SESSION_ENCRYPTION_KEY_BASE64` | Phiên trang đơn hàng khách |

## Lệnh phát triển

| Lệnh | Mô tả |
|---|---|
| `pnpm build` | Build tất cả packages và apps |
| `pnpm clean` | Xóa thư mục build (`dist`, `.next`) |
| `pnpm rebuild` | Clean rồi build lại |
| `pnpm typecheck` | Kiểm tra kiểu TypeScript toàn workspace |
| `pnpm lint` | ESLint cho apps/api, apps/bot, apps/worker, packages, tests |
| `pnpm format:check` | Kiểm tra Prettier formatting |
| `pnpm test` | Chạy test qua script cô lập |
| `pnpm test:smoke` | Smoke test |
| `pnpm db:migrate` | Chạy migration local |
| `pnpm db:seed` | Seed dữ liệu local |
| `pnpm db:where` | Kiểm tra kết nối database |
| `pnpm config:check` | Kiểm tra cấu hình runtime |
| `pnpm catalog:sync:local` | Đồng bộ danh mục từ nguồn (local) |
| `pnpm catalog:schedule:local` | Chạy scheduler đồng bộ danh mục (local) |

## Triển khai

Hướng dẫn triển khai Docker trên VPS, Nginx reverse proxy, migration production và rollback nằm trong [runbook triển khai](deploy/README_VPS.md). Template biến môi trường production: [.env.production.example](.env.production.example).

Dockerfile sử dụng multi-stage build với các target riêng cho từng service (`api`, `bot`, `worker`, `admin`). Compose production: [compose.production.yml](compose.production.yml).
