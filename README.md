# PhoStore / SumiStore — Website & Telegram Bot

Hệ thống bán sản phẩm số đa kênh qua **Website Storefront** và **Telegram Bot**, kết nối đa nguồn cung (`SumiStore`, `CanBoSo`, `Vuavia`, `NghienAI`, `LeHai Premium`). Khách hàng có thể duyệt danh mục, thanh toán trực tuyến (`payOS` VietQR / Ví khách hàng) và nhận sản phẩm hoặc tệp `.ZIP` qua Telegram Bot lẫn tài khoản Website; nhân sự vận hành quản lý danh mục, đơn hàng, thanh toán, đối soát ví và xử lý sự cố qua Admin Dashboard.

## Chức năng chính

- **Website Storefront & Tài khoản khách hàng (`apps/admin`):**
  - Duyệt danh mục/sản phẩm (`/`, `/products`, `/products/[slug]`), giỏ hàng (`/cart`), áp mã giảm giá và thanh toán (`/checkout`).
  - Đăng nhập khách hàng (Email/Mật khẩu, Google OAuth, liên kết Telegram OIDC), quản lý đơn hàng (`/account/orders`), ví khách hàng & nạp tiền VietQR (`/account/wallet`), hộp thư thông báo (`/announcements`).
- **Telegram Bot (`apps/bot`):**
  - Duyệt danh mục dạng lưới, xem sản phẩm, giá bán VND và chọn số lượng ngay trong Telegram.
  - Tạo đơn, tạo QR thanh toán, tra cứu đơn, tải gói bàn giao và gửi yêu cầu hỗ trợ/hoàn tiền.
- **Thanh toán, Mua nguồn & Giao hàng (`apps/api`, `apps/worker`):**
  - Xác minh webhook thanh toán từ `payOS` và theo dõi tách biệt các trạng thái: thanh toán, mua nguồn, giao hàng.
  - Mua nguồn tự động (`SumiStore`, `CanBoSo`, `Vuavia`, `NghienAI`, `LeHai Premium`), đồng bộ danh mục định kỳ theo từng nhà cung cấp (`Tắt` hoặc `1–30 phút`), mã hóa dữ liệu bàn giao, đóng gói tệp `.ZIP` và phục hồi tác vụ qua hàng đợi bền vững.
- **Admin Dashboard (`apps/admin` — `/admin`):**
  - Giao diện **Square Flat UI** (`rounded-none`), tối ưu code-splitting (`next/dynamic`) và hệ thống phân tầng chiều cao control đồng bộ.
  - Quản trị tổng quan KPI & biểu đồ doanh thu/lãi gộp, sản phẩm/giá bán, đồng bộ danh mục, đơn hàng, hoàn tiền, thanh toán, ví nhà cung cấp (`SumiStore`, `CanBoSo`, `Vuavia`, `NghienAI`, `LeHai Premium`), ví khách hàng, mã giảm giá, thông báo, cấu hình nội dung Bot và trang Cài đặt chung (`/admin/settings`).

> Lưu ý nghiệp vụ: Luồng xử lý phản ánh phần có trong source. Đã thanh toán không đồng nghĩa đã mua nguồn hoặc đã giao hàng; yêu cầu hoàn tiền không phải xác nhận đã hoàn tiền.

## Thành phần hệ thống

| Thành phần | Trách nhiệm |
|---|---|
| `apps/admin` | Ứng dụng Next.js 15 (App Router): Website Storefront, trang tài khoản/đơn hàng khách, Admin Dashboard và lớp BFF cho trình duyệt. |
| `apps/api` | API Fastify: xác thực quản trị/khách hàng, cung cấp dữ liệu nghiệp vụ, catalog công khai và tiếp nhận webhook `payOS`. |
| `apps/bot` | Bot `grammY` phục vụ duyệt danh mục, đặt hàng, tra cứu đơn và liên kết tài khoản qua Telegram. |
| `apps/worker` | Background worker xử lý hàng đợi bền vững cho đồng bộ danh mục, mua nguồn, giao hàng và phục hồi tác vụ. |
| `packages/catalog` | Đồng bộ dữ liệu nguồn, quản lý danh mục và sản phẩm bán. |
| `packages/customer` | Nghiệp vụ khách hàng, ví khách hàng, quyền truy cập đơn và nội dung bot. |
| `packages/payments`, `packages/payos` | Quản lý yêu cầu thanh toán, tích hợp `payOS` và xác minh sự kiện thanh toán. |
| `packages/sumistore`, `packages/fulfillment` | Tích hợp SumiStore Partner API v1 và xử lý mua, mã hóa, đóng gói, giao sản phẩm. |
| `packages/admin-server`, `packages/contracts` | Client API phía máy chủ cho Admin và hợp đồng kiểu dữ liệu dùng chung (Zod/TypeScript). |
| `packages/database` | Kết nối PostgreSQL, SQL migration và hàng đợi tác vụ. |
| `packages/config`, `packages/security`, `packages/shared` | Cấu hình runtime (Zod schema), mã hóa dữ liệu nhạy cảm và tiện ích dùng chung. |

PostgreSQL lưu danh mục, đơn hàng, thanh toán, ví, lịch sử và hàng đợi tác vụ. Supabase Auth xác thực tài khoản; cấu hình Auth tách biệt với kết nối cơ sở dữ liệu.

## Công nghệ chính

- TypeScript, Node.js, pnpm workspace (monorepo).
- Next.js 15 (`15.5`), React 18, Tailwind CSS, Lucide Icons, Recharts (lazy-loaded), Framer Motion (lazy-loaded).
- Fastify cho API; `grammY` cho Telegram Bot.
- PostgreSQL 16, Redis 7 (cache tùy chọn qua profile `redis-cache`) và Supabase Auth.
- `payOS`, `SumiStore`, `CanBoSo`, `Vuavia`, `NghienAI`, `LeHai Premium`.
- Docker và Docker Compose v2 (multi-stage standalone build).

## Cấu trúc dự án

```text
apps/
  admin/        # Next.js 15 (Website Storefront + Customer Account + Admin Dashboard)
  api/          # Fastify API server
  bot/          # Telegram Bot (grammY)
  worker/       # Background worker (hàng đợi, đồng bộ, mua, giao)
packages/
  admin-server/ # Client API phía server cho Admin
  catalog/      # Đồng bộ danh mục từ nhà cung cấp
  config/       # Cấu hình runtime (Zod schema)
  contracts/    # Kiểu dữ liệu dùng chung
  customer/     # Nghiệp vụ & quyền truy cập đơn/ví khách hàng
  database/     # PostgreSQL connection, migration, queue
  fulfillment/  # Mua, đóng gói, giao sản phẩm
  payments/     # Quản lý thanh toán
  payos/        # Tích hợp payOS
  security/     # Mã hóa dữ liệu
  shared/       # Tiện ích dùng chung
  sumistore/    # SumiStore Partner API v1 client
deploy/         # Compose overrides (CA/keyring), Nginx config, migration & deploy scripts
supabase/
  migrations/   # SQL migration files (0001–0076)
  storage/      # Storage provisioning scripts
docs/           # Tài liệu kiến trúc, audit, QA, API contracts
scripts/        # Build, test, config check scripts
tests/          # Smoke và integration tests
```

## Yêu cầu

- Node.js `>= 22.13.1 < 23` (xem [.nvmrc](.nvmrc))
- pnpm `10.34.5` (xem `packageManager` trong [package.json](package.json))
- Docker và Docker Compose v2 (cho PostgreSQL/Redis local và triển khai production)

## Bắt đầu (Phát triển Local)

### 1. Cài đặt dependencies

```powershell
pnpm install --frozen-lockfile
```

### 2. Cấu hình môi trường

Tạo `.env` từ [.env.example](.env.example) nếu chưa có:

```powershell
if (!(Test-Path -LiteralPath .env)) { Copy-Item -LiteralPath .env.example -Destination .env }
```

Các biến thiết yếu khi thiết lập local:
- `DATABASE_URL` trỏ tới PostgreSQL local (mặc định [compose.yml](compose.yml): `postgresql://sumistore:sumistore_dev_only@127.0.0.1:54329/sumistore`)
- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SECRET_KEY`
- `ADMIN_SESSION_ENCRYPTION_KEY_BASE64`, `CUSTOMER_SESSION_ENCRYPTION_KEY_BASE64`

Giữ các cờ an toàn khi phát triển local:
- `PAYMENT_RUNTIME_MODE=disabled`
- `PURCHASE_RUNTIME_MODE=disabled`
- `BOT_POLLING_ENABLED=false`
- `SALES_MAINTENANCE=true`
- `ADMIN_BOOTSTRAP_ENABLED=false`
- `LIVE_READ_ONLY_CONSENT=false`

Không commit thông tin bí mật thật vào repository.

### 3. PostgreSQL và migration

```powershell
docker compose -f compose.yml up -d postgres
pnpm db:where       # kiểm tra kết nối
pnpm db:migrate     # chạy migration
```

[compose.yml](compose.yml) ánh xạ PostgreSQL 16 vào `127.0.0.1:54329`.

### 4. Chạy dev hoặc Docker full-stack local

**Chạy trực tiếp qua pnpm:**

```powershell
pnpm build          # Build tất cả packages
pnpm dev:api        # API tại port 3001
pnpm dev:admin      # Website & Admin tại port 3000
pnpm dev:bot        # Telegram Bot
pnpm dev:worker     # Background worker
# Hoặc chạy toàn bộ song song:
pnpm dev
```

**Hoặc chạy toàn bộ stack bằng Docker Compose local ([compose.local.yml](compose.local.yml)):**

```powershell
docker compose --env-file .env -f compose.yml -f compose.production.yml -f compose.local.yml --profile bot --profile redis-cache up -d --build
```

## Biến môi trường

Tham chiếu đầy đủ **128 biến** được sắp xếp đồng nhất thành **12 nhóm** theo tầng vận hành và phạm vi sử dụng trong [.env.example](.env.example) (local) và [.env.production.example](.env.production.example) (production). Các biến boolean bắt buộc viết thường (`true` / `false`).

| STT | Nhóm | Biến tiêu biểu | Phạm vi sử dụng / Mô tả |
|---|---|---|---|
| 1 | Deployment & Docker Compose | `SUMISTORE_RELEASE`, `SUMISTORE_IMAGE_PREFIX`, `SUMISTORE_*_PORT_HOST`, `*_HOST_FILE` | `compose.*.yml`, `deploy/` — release tag, port host, mount CA & keyring |
| 2 | Core Runtime & Server | `NODE_ENV`, `APP_ENV`, `INTEGRATION_MODE`, `API_HOST`, `API_PORT`, `LOG_LEVEL` | `api`, `worker`, `bot`, `admin` — chế độ chạy, cổng API và log |
| 3 | Database & Supabase | `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SECRET_KEY` | `api`, `worker`, `bot`, `admin` — Postgres và Supabase Auth/Storage |
| 4 | Redis Cache & Rate Limiting | `REDIS_CACHE_ENABLED`, `REDIS_URL`, `RATE_LIMIT_*` | `api`, `worker` — cache Redis (tùy chọn) và giới hạn tần suất |
| 5 | Admin Web & BFF Auth | `ADMIN_API_ORIGIN`, `ADMIN_ALLOWED_ORIGINS`, `ADMIN_SESSION_*` | `admin`, `api` — origin nội bộ, CORS và cookie phiên Admin |
| 6 | One-Time Owner Bootstrap | `ADMIN_BOOTSTRAP_ENABLED`, `ADMIN_BOOTSTRAP_EMAIL`, `ADMIN_BOOTSTRAP_PASSWORD` | `api` — khởi tạo Owner ban đầu (tắt sau khi tạo xong) |
| 7 | Customer Web, OIDC & Bot Linking | `CUSTOMER_WEB_BASE_URL`, `CUSTOMER_SESSION_*`, `CUSTOMER_*_OIDC_ENABLED` | `admin`, `api`, `bot` — web khách, OAuth/Telegram OIDC và link bot |
| 8 | Storefront Branding & Public Legal | `STORE_*`, `NEXT_PUBLIC_SITE_*`, `NEXT_PUBLIC_BCT_*`, `NEXT_PUBLIC_*_URL` | `admin` (build-time `NEXT_PUBLIC_*`), `api`, `bot` — thương hiệu & pháp lý |
| 9 | Telegram Bot | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_UPDATE_MODE`, `BOT_POLLING_ENABLED`, `BOT_*` | `bot`, `api` — token, chế độ polling/webhook và cấu hình bot |
| 10 | Payments, Wallet & payOS | `SALES_MAINTENANCE`, `PAYMENT_RUNTIME_MODE`, `WALLET_*`, `PAYOS_*` | `api`, `worker` — bật/tắt bán hàng, ví và cổng payOS |
| 11 | Suppliers & Catalog Sync | `LIVE_READ_ONLY_CONSENT`, `SUMISTORE_*`, `CANBOSO_*`, `VUAVIA_API_KEY`, `NGHIENAI_*`, `LEHAI_*`, `CATALOG_*` | `worker`, `api`, `bot` — thông tin nhà cung cấp, chu kỳ sync và biên lợi nhuận |
| 12 | Fulfillment & Worker | `PURCHASE_RUNTIME_MODE`, `FULFILLMENT_*`, `WORKER_*` | `worker`, `api` — cổng mua tự động, mã hóa bàn giao và lịch worker |

> Lưu ý: Các biến `NEXT_PUBLIC_*` được nhúng vào bundle Next.js lúc build, cần rebuild `admin` sau khi thay đổi.

## Lệnh phát triển

| Lệnh | Mô tả |
|---|---|
| `pnpm build` | Build tất cả packages và apps |
| `pnpm clean` | Xóa thư mục build (`dist`, `.next`) |
| `pnpm rebuild` | Clean rồi build lại |
| `pnpm typecheck` | Kiểm tra kiểu TypeScript toàn workspace |
| `pnpm lint` | ESLint cho `apps/api`, `apps/bot`, `apps/worker`, `packages`, `tests` |
| `pnpm format:check` | Kiểm tra Prettier formatting |
| `pnpm test` | Chạy test qua script cô lập |
| `pnpm test:smoke` | Smoke test |
| `pnpm db:migrate` | Chạy migration local |
| `pnpm db:seed` | Seed dữ liệu local |
| `pnpm db:where` | Kiểm tra kết nối database |
| `pnpm config:check` | Kiểm tra cấu hình runtime |
| `node tests/deploy/env-runtime.mjs` | Kiểm tra `.env.production.example` và render Compose production |
| `pnpm catalog:sync:local` | Đồng bộ danh mục từ nguồn (local) |
| `pnpm catalog:schedule:local` | Chạy scheduler đồng bộ danh mục (local) |

## Triển khai Production (Docker & VPS)

Hướng dẫn chi tiết về VPS, Nginx reverse proxy, Supabase CA/Keyring, migration production và rollback nằm trong [runbook triển khai](deploy/README_VPS.md). Template cấu hình: [.env.production.example](.env.production.example).

[Dockerfile](Dockerfile) sử dụng multi-stage build với các target riêng cho từng service (`api`, `bot`, `worker`, `admin`).

### Build & khởi chạy Production (ví dụ không dùng cache)

```bash
export SUMISTORE_RELEASE="$(git rev-parse --short=12 HEAD)"

# 1. Build sạch toàn bộ 4 service không dùng cache
docker compose \
  --env-file "${SUMISTORE_ENV_FILE:-.env.production}" \
  -f compose.production.yml \
  -f deploy/compose.supabase-ca.yml \
  -f deploy/compose.keyring.yml \
  --profile bot \
  build --no-cache api admin worker bot

# 2. Khởi tạo lại container và chờ healthcheck
docker compose \
  --env-file "${SUMISTORE_ENV_FILE:-.env.production}" \
  -f compose.production.yml \
  -f deploy/compose.supabase-ca.yml \
  -f deploy/compose.keyring.yml \
  --profile bot \
  up -d --no-build --force-recreate --wait api admin worker bot
```

> Lưu ý:
> - Thêm `--profile redis-cache` nếu kích hoạt `REDIS_CACHE_ENABLED=true`.
> - Service `bot` chỉ chuyển trạng thái healthcheck sang `Healthy` khi công tắc **Telegram Bot Polling** được bật (`true`) cả ở env lẫn cài đặt trong Admin Dashboard; nếu đang tạm tắt polling trong Admin, có thể chạy `--wait api admin worker` trước.
