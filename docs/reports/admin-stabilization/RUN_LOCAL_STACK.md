# Chạy local: API và Admin

Runbook local được README sử dụng. Lệnh bên dưới dành cho PowerShell ở root repo; tài liệu trùng trong sequential-route-qa đã được gộp vào đây. Xem [kiến trúc](../../ARCHITECTURE.md) hoặc [runbook VPS](../../../deploy/README_VPS.md) cho phạm vi khác.

## Chuẩn bị

Cài Node.js theo [.nvmrc](../../../.nvmrc), pnpm theo [package.json](../../../package.json) và Docker Desktop chạy Linux containers.

```powershell
pnpm install --frozen-lockfile
if (!(Test-Path -LiteralPath .env)) { Copy-Item -LiteralPath .env.example -Destination .env }
pnpm -r --filter '!@sumistore/admin' --if-present build
```

Cấu hình `.env` trên máy theo [.env.example](../../../.env.example); không in, ghi đè hoặc commit giá trị thật. Dùng APP_ENV/NODE_ENV development và một DATABASE_URL trỏ tới PostgreSQL local đã chọn. Cấu hình Supabase Auth phía máy chủ, origin Admin và khóa phiên hợp lệ; đăng nhập cần tài khoản có membership active trong DB. [Bootstrap OWNER](../../ADMIN_BOOTSTRAP_FROM_ENV.md) là thao tác opt-in riêng, không tự seed tài khoản.

Giữ PAYMENT_RUNTIME_MODE/PURCHASE_RUNTIME_MODE disabled, BOT_POLLING_ENABLED/LIVE_READ_ONLY_CONSENT/ADMIN_BOOTSTRAP_ENABLED false và SALES_MAINTENANCE true trong quá trình thiết lập. Đừng dùng DB production hoặc tự bật provider để lấp dữ liệu rỗng.

## PostgreSQL và migration local

```powershell
docker compose -f compose.yml up -d postgres
pnpm db:where
pnpm db:migrate
```

[compose.yml](../../../compose.yml) ánh xạ PostgreSQL vào `127.0.0.1:54329`. Đối chiếu DATABASE_URL trước khi migrate; không có local fallback. DB production có quy trình kiểm tra mục tiêu/backup/migration riêng trong runbook VPS. Không chạy seed/reset để làm mất đơn đã có.

## Khởi động và kiểm tra

Mở hai terminal riêng ở root:

```powershell
pnpm dev:api
```

```powershell
pnpm dev:admin
```

Theo cấu hình mẫu, API nghe tại `127.0.0.1:3001`; Admin tại `localhost:3000`. Kiểm tra liveness, readiness và trang đăng nhập:

```powershell
Invoke-WebRequest http://127.0.0.1:3001/health
Invoke-WebRequest http://127.0.0.1:3001/ready
Invoke-WebRequest http://localhost:3000/login
```

Liveness trả HTTP 200 không chứng minh DB/schema/provider sẵn sàng. Đăng nhập dùng Supabase Auth và quyền trong DB; không dùng token giả hoặc bỏ kiểm tra Origin/CSRF. Root `pnpm dev` rebuild và chạy cả API/Admin/Bot/Worker; khởi động từng app giúp kiểm soát capability. Chỉ chạy `pnpm dev:worker` hoặc `pnpm dev:bot` sau khi đã kiểm tra backlog, mode và quyền thực hiện I/O.

## Kiểm tra phát triển

Nếu Next báo `Cannot find module './impl'` từ `next/dist/build/webpack-build`, dependency local có thể đã bị xóa một phần. Next 14 dọn output cũ bằng cách đi theo junction/symlink trong `standalone/node_modules`. Script build/dev của Admin hiện gỡ riêng output standalone bằng thao tác không đi theo liên kết trước khi gọi Next, giữ nguyên cache và dependency. Dừng tiến trình Next cũ trước khi khôi phục dependency theo lockfile:

```powershell
pnpm --filter @sumistore/admin install --force --frozen-lockfile --ignore-scripts
pnpm dev
```

Không cần đổi phiên bản Next, xóa lockfile hay sửa source UI để xử lý lỗi này. Kiểm thử bảo vệ junction: `node --test scripts/prepare-admin-build.test.mjs`.

Chỉ chạy một build cho mỗi `ADMIN_BUILD_DIR`. Hai lệnh build đồng thời dùng `.next` có thể xóa manifest của nhau; khi cần build QA song song, đặt `ADMIN_BUILD_DIR=.next-qa` riêng cho tiến trình QA. Cổng `3000` đang có Admin chạy thì dừng terminal dev cũ trước khi mở thêm cùng cổng.

Các lệnh có sẵn: `pnpm typecheck`, `pnpm lint`, `pnpm test`; suite DB cần cấu hình local và sử dụng schema cách ly. Các workspace package phải được build trước. `pnpm build` build cả Next và backend; Next production build cần NODE_ENV production. Root lint không bao phủ UI Admin; không coi đây là kiểm tra giao diện đầy đủ.

Runbook sequential trước đây nhắc `node --import tsx tests/browser/operational-routes-real.mjs`. File vẫn tồn tại nhưng harness này có thể đổi maintenance và đọc ví nhà cung cấp; chỉ chạy khi có quyền, test identity và DB local phù hợp. Bộ cách ly tương ứng là `tests/browser/operational-routes-isolated.mjs`. Không gọi chúng như smoke chỉ đọc, không chạy giao dịch thật hoặc production migration để xác minh tài liệu. Cleanup này chỉ đối chiếu lệnh và source, không thực thi các harness.
