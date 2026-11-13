# PhoStore Admin route migration handoff

Ngày audit: 2026-11-13 (Asia/Saigon)

## Kết quả migration

`apps/admin` dùng Next.js App Router. Dashboard Admin đã được chuyển từ route gốc sang nhánh `/admin/**`; các API/BFF dưới `/api/**`, callback/auth và Customer order routes vẫn giữ nguyên.

Route tree sau migration:

```text
/                         Customer landing tối giản (Prompt 02 tiếp quản)
/login                    Admin login hiện hữu
/admin                    Admin overview (file: apps/admin/src/app/admin/page.tsx)
/admin/dashboard          Legacy alias nội bộ -> /admin
/admin/products           apps/admin/src/app/admin/products/page.tsx
/admin/orders             apps/admin/src/app/admin/orders/page.tsx
/admin/customers          apps/admin/src/app/admin/customers/page.tsx
/admin/payments           apps/admin/src/app/admin/payments/page.tsx
/admin/fulfillment        apps/admin/src/app/admin/fulfillment/page.tsx
/admin/wallet             apps/admin/src/app/admin/wallet/page.tsx
/admin/settings           apps/admin/src/app/admin/settings/page.tsx
/admin/settings/bot-content
/customer/orders/open     Customer deep-link hiện hữu
/customer/orders/:code    Customer order detail hiện hữu
/api/admin/*              Admin BFF, không đổi
/api/customer/*           Customer BFF, không đổi
```

Các `loading.tsx` đã đi cùng page vào nhánh `/admin`. Root `app/loading.tsx` hiện chỉ hiển thị loading tối giản cho Customer, tránh rò Admin shell.

## Auth và boundary

- `apps/admin/src/app/admin/layout.tsx` là server authorization boundary. Nó đọc cookie server-side, gọi `getSession`, và redirect guest về `/login?redirect=%2Fadmin`; lỗi hạ tầng được giữ fail-closed.
- `AdminShell`/`RequireAdminAuth` vẫn giữ client UX cho session expiry và request redirect.
- `RouteProviders` chỉ mount Admin providers tại `/admin` và `/login`; root Customer không nhận Admin auth, badge, notification hoặc PWA state.
- Cookie/session/CSRF và policy role trong `src/lib/server/session.ts` và `src/app/api/admin/[...path]/route.ts` không bị đổi.

## File dành cho Prompt 02

Prompt 02 được phép tiếp quản:

- `apps/admin/src/app/page.tsx` (Customer home placeholder)
- `apps/admin/src/app/loading.tsx` (Customer loading)
- `apps/admin/src/app/customer/**`
- `apps/admin/src/components/customer/**`
- shared CSS/token trong `apps/admin/src/app/globals.css` nếu giữ nguyên contract Admin.

Không sửa trong Prompt 02 nếu không có migration riêng: `apps/admin/src/app/admin/**`, `apps/admin/src/components/AdminShell.tsx`, `AdminSidebar.tsx`, `AdminHeader.tsx`, `src/lib/auth-context.tsx`, `src/lib/server/**`, `src/app/api/**`, `next.config.mjs`, session/CSRF/BFF/API policy.

Shared components/theme hiện tại dùng Tailwind tokens và global CSS. Customer nên dùng layout/container riêng, không mount `AdminShell`, không đổi sidebar/header/provider Admin, không đổi route `/api/admin/*`.

## API V1 đã xác minh

| Path | Method | Auth/CSRF | Response contract quan sát được |
|---|---|---|---|
| `/api/customer/session` | GET | Customer cookie nếu có; tạo/đọc CSRF cookie | `{ data: { csrfToken } }` |
| `/api/customer/redeem` | POST | Customer CSRF header + token body | `{ data: { publicCode, redirectPath } }` + HttpOnly customer session cookie |
| `/api/customer/orders/:publicCode` | GET | Customer session cookie | `{ data: ...order detail... }` |
| `/api/customer/orders/:publicCode/download` | POST | Customer session + CSRF | Binary document response |
| `/api/admin/*` | GET/POST/PATCH; DELETE/PUT trả policy response | Admin session; mutations giữ CSRF/role policy | BFF proxy tới Fastify API V1 |

Không suy đoán endpoint Customer catalog/checkout; các endpoint đó là `NOT_AVAILABLE` trong phạm vi audit này.

## QA evidence

| Check | Status | Evidence |
|---|---|---|
| Git baseline | PASS | `git status --short --branch` ban đầu sạch trên `main` |
| App Router audit | PASS | `apps/admin/src/app/**` và route handlers đã kiểm tra |
| Admin route tree/prefix | PASS | Page files nằm dưới `src/app/admin/**`; internal links/search/sidebar dùng `/admin/...` |
| Server auth boundary | PASS (static review) | `src/app/admin/layout.tsx` gọi `getSession` trước render |
| Admin unit tests | PASS | `pnpm --filter @sumistore/admin test`, 36/36 |
| Admin lint | PASS | `pnpm --filter @sumistore/admin lint`, no ESLint warnings/errors (Next config emits a deprecation warning for `outputFileTracingIgnores`) |
| Admin typecheck | PASS | `pnpm --filter @sumistore/admin typecheck` |
| Production build | PASS | `pnpm --filter @sumistore/admin build`; Next generated all `/admin/**`, `/`, `/login`, Customer and API routes successfully |
| Browser desktop smoke | PASS (guest/collision smoke) | Playwright headless 1280×800: `/` 200 + Customer title/landing; `/admin` resolves to `/login?redirect=%2Fadmin`; `/products` 404. |
| Browser mobile smoke | PASS (Customer landing) | Playwright headless 390×844: root renders Customer landing, title đúng, không có horizontal overflow. |
| Auth matrix guest/user/admin | NOT_RUN | Cần local DB/Supabase session thật; không tạo credential/dữ liệu giả |
| API/Bot/Worker regression | NOT_RUN | Route migration không chạm service code; cần CI/integration environment |

Baseline UI cần đối chiếu là Admin dashboard hiện hữu với sidebar/header/search/KPI/drawer/table/filter/pagination; migration chỉ đổi route composition và prefix.

## Legacy bookmark và collision

- `/dashboard` giữ alias server redirect tới `/admin`.
- `/`, `/products`, `/orders` không còn là Admin routes; root đã là Customer landing, còn `/products` và `/orders` được để dành cho Customer Prompt 02. Không redirect mù các path xung đột sang Admin.
- Query string được giữ nguyên khi navigation nội bộ ở các route mới (`/admin/orders?...`, `/admin/payments?...`, `/admin/fulfillment?...`).

## Verdict

**CONDITIONAL GO** cho code migration: route tree, auth boundary, internal navigation, typecheck, lint, build và unit tests đều PASS. Chưa GO release production vì browser smoke, auth matrix với session thật và API/service regression chưa chạy trong môi trường local; hoàn tất các check NOT_RUN trong CI trước khi gộp P01+P02 thành release.
