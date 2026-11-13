# PhoStore — Cẩm Nang Ngữ Cảnh Xây Dựng Giao Diện & Quy Tắc Thiết Kế (UI Context & Engineering Rules)

**Dự án:** PhoStore (SumiStore Monorepo)  
**Agent phụ trách UI/UX:** Gemini  
**Phạm vi:** Ứng dụng thống nhất Next.js 14 App Router (`apps/admin`) gồm bề mặt Khách hàng (Customer Surface `/`) và Quản trị (Admin Surface `/admin`), cùng hệ thống Email Giao dịch (Transactional Email Templates).

---

## 1. Tổng Quan Kiến Trúc Giao Diện (UI Architecture)

PhoStore vận hành theo mô hình kiến trúc phân tách rõ ràng:
- **Next.js 14 App Router (`apps/admin`):** Ứng dụng duy nhất phục vụ đồng thời 2 bề mặt:
  - **Customer Surface:** `/` (Trang chủ), `/login` (Đăng nhập), `/register` (Đăng ký), `/forgot-password`, `/reset-password`, `/account/**` (Tổng quan tài khoản, Bảo mật & Đăng xuất, Liên kết Telegram), `/customer/orders/**` (Chi tiết & tải tài nguyên đơn hàng).
  - **Admin Surface:** `/admin/**` (Bảng điều khiển KPI, Quản lý đơn hàng, Quản lý sản phẩm & duyệt giá, Thanh toán, Thực thi kho mã & nạp nhà cung cấp, Ví & Cài đặt nội dung Bot).
- **Fastify API V1 (`apps/api`):** Backend microservice xử lý dữ liệu nghiệp vụ, đơn hàng và phân phối tài nguyên.
- **Supabase Auth & Database:** Hạ tầng định danh người dùng và cơ sở dữ liệu PostgreSQL.
- **grammY Bot (`apps/bot`) & Worker (`apps/worker`):** Tiếp nhận đơn hàng Telegram và điều phối tác vụ nền.

```mermaid
graph TD
    Client["Trình duyệt Khách hàng & Quản trị viên"] --> NextApp["Next.js 14 App Router (apps/admin)"]
    
    subgraph "Next.js App Surface"
        CustUI["Customer Surface (/, /login, /register, /account)"]
        AdminUI["Admin Surface (/admin/**)"]
        BFF["BFF API Routes (/api/customer/auth/*, /api/admin/*)"]
    end
    
    NextApp --> CustUI
    NextApp --> AdminUI
    NextApp --> BFF
    
    BFF --> SupaAuth["Supabase Auth (REST API / PKCE)"]
    BFF --> FastifyAPI["Fastify API V1 (apps/api)"]
    BFF --> PgDB[("PostgreSQL Database")]
```

---

## 2. Ranh Giới Trách Nhiệm Tuyệt Đối (Ownership Boundaries)

Dự án áp dụng mô hình phân tách vai trò nghiêm ngặt giữa **Codex** (Backend, Security, Core Auth, Database) và **Gemini** (UI/UX, Frontend Components, Design System, Responsive, Email Templates):

| Hạng mục | Thuộc thẩm quyền Codex | Thuộc thẩm quyền Gemini |
|---|---|---|
| **Auth & Security** | Cơ chế mã hóa AES-256 session, PKCE verifier, OAuth code exchange tại `/auth/callback`, sinh cookie HttpOnly, mã hóa mật khẩu, rate-limit middleware, CSRF cookie provider. | Giao diện form, client-side validation, quản lý state loading/disabled, trích xuất CSRF header `x-csrf-token`, hiển thị lỗi thân thiện từ mã lỗi backend. |
| **BFF & API Routes** | Tạo mới và sở hữu logic của `/api/customer/auth/**`, `/api/admin/**`, Fastify customer verifier. | Tiêu thụ (consume) API thông qua client helpers (`customer-auth-client.ts`), không tự viết route backend khi chưa có contract. |
| **Database & Migrations** | Viết migration SQL (`supabase/migrations/*`), constraints, schema identity, repository giao dịch. | Tuyệt đối **không** can thiệp SQL hay sửa database schema. |
| **Design & UI Components** | Định nghĩa contract yêu cầu dữ liệu (`docs/*CONTRACT.md`). | Tạo và bảo trì toàn bộ components, layouts, pages, styles, responsive tokens, accessibility (A11y), và email HTML templates. |

---

## 3. Các Quy Tắc Bắt Buộc Khi Xây Dựng Giao Diện (Immutable UI Rules)

### Quy tắc 1: Strict Ownership Boundary (Không can thiệp ngoài thẩm quyền)
- **Quy tắc:** Gemini chỉ chỉnh sửa các file giao diện người dùng mà mình sở hữu. Không bao giờ tự ý sửa đổi logic bảo mật của `/auth/callback`, `customer-auth.ts`, Fastify authorization, DB migrations, Telegram handlers hay secrets.
- **Nguyên tắc bắt đầu:** Mọi tính năng xác thực hoặc giao tiếp máy chủ mới chỉ được bắt đầu khi đã có tài liệu bàn giao hợp đồng kỹ thuật từ Codex (ví dụ: `CUSTOMER_AUTH_CONTRACT.md`, `CUSTOMER_GOOGLE_AUTH_UI_CONTRACT.md`). Nếu chưa có contract, dừng lại ở mức thiết kế tĩnh/styling.

### Quy tắc 2: Zero-Mock & Truthful State Policy (Chính sách không mock dữ liệu)
- **Quy tắc:** Tuyệt đối không sử dụng dữ liệu giả lập (runtime mock), không tạo số liệu đơn hàng ảo, không fake trạng thái đăng nhập thành công.
- **Xử lý trạng thái dịch vụ (Honest State):** Khi một dịch vụ bên thứ ba (Telegram OIDC, Google OAuth) chưa được cấu hình hoặc cờ môi trường trả về `503` (`..._UNAVAILABLE`):
  - Phải hiển thị thông báo trung thực, rõ ràng cho khách hàng (ví dụ: *"Đăng nhập Google hiện chưa khả dụng trên môi trường này. Vui lòng sử dụng Email hoặc Telegram."*).
  - Tuyệt đối không giả vờ điều hướng thành công hoặc tự động bỏ qua bước xác minh.
  - Form dự phòng (Email/Password) luôn phải sẵn sàng hoạt động độc lập để người dùng không bị tắc nghẽn trải nghiệm.

### Quy tắc 3: Bảo Mật Phía Giao Diện (Client-Side Security Invariants)
- **Không rò rỉ bí mật:** Tuyệt đối không bao giờ hiển thị hoặc lưu trữ `access_token`, `refresh_token`, auth code, `customer_id`, PKCE verifier, secrets, stacktrace hay thông tin debug lên giao diện người dùng hoặc `localStorage`/`sessionStorage`.
- **Phiên làm việc an toàn:** Phiên khách hàng là Cookie HttpOnly được mã hóa AES-256 từ server. Phía client chỉ đọc trạng thái định danh qua endpoint an toàn `GET /api/customer/auth/session`.
- **Double-Submit CSRF Token:** Mọi yêu cầu đột biến trạng thái (POST/PUT/DELETE) như `logout`, `reset-password`, `telegram/link` bắt buộc phải trích xuất mã CSRF từ cookie `customer_auth_csrf` và đính kèm vào header `x-csrf-token`.

### Quy tắc 4: Login ≠ Link (Phân biệt Đăng nhập và Liên kết tài khoản)
- **Đăng nhập (Login):** Là thao tác xác thực danh tính để cấp quyền truy cập hệ thống (hỗ trợ cả tài khoản mới và tài khoản cũ).
- **Liên kết danh tính (Linking):** Là thao tác gán thêm phương thức định danh mới vào một tài khoản đã đăng nhập sẵn.
  - *Chỉ thiết kế chức năng Liên kết khi Codex đã có verified identity-linking contract.*
  - Nếu backend chưa hỗ trợ manual linking (như hiện trạng Google), **không được tự tạo nút "Liên kết Google" giả lập** và không ngầm coi login là link.
- **Nguồn chân lý định danh:** Trạng thái liên kết chỉ được hiển thị dựa trên mảng có thẩm quyền `session.linkedProviders` (`SUPABASE`, `GOOGLE`, `TELEGRAM_OIDC`, `TELEGRAM_BOT`) trả về từ máy chủ. Không được suy diễn từ email, tên hiển thị hay avatar.

### Quy tắc 5: Bảo Toàn Tính Toàn Vẹn Admin Surface
- Bề mặt Quản trị (`/admin/**`) sử dụng cơ chế bảo mật phiên riêng biệt (`sumistore_admin_sid`, CSRF admin, Server Layout Guard).
- Mọi chỉnh sửa trên Customer Surface (`/`, `/login`, `/register`, `/account`) tuyệt đối không được làm xáo trộn layout, components hoặc luồng đăng nhập của Admin (`/admin/login`).

---

## 4. Hệ Thống Design System & Design Tokens (UI UX Pro Max)

Thiết kế giao diện PhoStore tuân thủ triết lý **Clean Modern Enterprise SaaS** theo tài liệu gốc `design-system/sumistore-admin/MASTER.md`, được ánh xạ trực tiếp vào `apps/admin/tailwind.config.ts` và `apps/admin/src/app/globals.css`.

### 4.1. Bảng Màu Chuẩn (Semantic Color Palette) & Độ Tương Phản WCAG AA
Mọi thành phần chữ và nền đều đảm bảo tỷ lệ tương phản tối thiểu **4.5:1** cho văn bản thông thường và **3:1** cho các nút bấm/icon:

| Nhóm Token | Tên màu | Giá trị Hex | Lớp Tailwind / CSS Variable | Mục đích sử dụng |
|---|---|---|---|---|
| **Primary (Brand)** | Emerald / Teal Green | `#35977D` | `brand-500` / `--primary` | Nút hành động chính (CTA), active state, tab hiện tại, icon thương hiệu |
| **Primary Hover** | Deep Teal | `#2B7D67` | `brand-600` | Trạng thái hover/active của nút chính |
| **Primary Surface** | Soft Mint | `#EBF7F4` | `brand-50` | Nền badge xác thực, highlight dòng ưu tiên |
| **Background** | Clean Off-White | `#F9FAF9` / `#F8FAFC` | `--background` | Nền toàn trang, tạo cảm giác nhẹ nhàng, dễ chịu |
| **Card / Surface** | Pure White | `#FFFFFF` | `bg-white` / `--card` | Nền thẻ đăng nhập, card sản phẩm, bảng dữ liệu |
| **Border** | Slate Border | `#E2E8F0` / `#E5E7EB` | `border-slate-200` / `--border` | Đường viền card, input, bảng phân cách |
| **Text Primary** | Deep Navy / Slate 900 | `#0F172A` | `text-slate-900` / `--foreground` | Tiêu đề chính (H1, H2), số tiền, thông tin quan trọng |
| **Text Secondary** | Slate Body | `#334155` / `#475569` | `text-slate-700` / `text-slate-600` | Văn bản nội dung, nhãn form (labels), hướng dẫn |
| **Text Muted** | Slate Dim | `#64748B` / `#94A3B8` | `text-slate-500` / `text-slate-400` | Chú thích chân trang, thời gian, placeholder input |
| **Success** | Emerald | `#059669` | `text-emerald-700`, `bg-emerald-50` | Trạng thái thành công, đã xác thực, đơn hoàn tất |
| **Warning** | Amber | `#D97706` | `text-amber-800`, `bg-amber-50` | Trạng thái chờ, cảnh báo tạm thời chưa cấu hình |
| **Danger / Alert** | Rose | `#E11D48` | `text-rose-800`, `bg-rose-50` | Báo lỗi đăng nhập, thông báo thất bại, hành động hủy |
| **Telegram Blue** | Sky Cyan | `#2AABEE` | `bg-[#2AABEE]` | Nút bấm và nhận diện thương hiệu Telegram |
| **Google Standard** | Google 4-Color | `#4285F4`, `#34A853`, `#FBBC05`, `#EA4335` | SVG paths chuẩn | Nút bấm "Tiếp tục với Google" chuẩn thương hiệu |

### 4.2. Typography (Phông Chữ & Hệ Thống Thứ Bậc)
- **Phông chữ chủ đạo:** `Be Vietnam Pro` (fallback: `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`). Tối ưu hiển thị tiếng Việt có dấu, chữ số rõ nét, thanh lịch.
- **Số liệu & Tiền tệ:** Luôn sử dụng lớp `.tabular-nums` (`font-variant-numeric: tabular-nums`) cho giá tiền VNĐ, mã đơn hàng, số lượng tồn kho để các chữ số căn thẳng hàng theo cột.
- **Mã hệ thống / Kỹ thuật:** Sử dụng `font-mono` cho chuỗi token, hash SHA-256, URL callback, mã kiểm tra.
- **Hệ thống phân cấp (Hierarchy Scale):**
  - **H1 (Tiêu đề trang/Card):** `text-2xl font-bold tracking-tight text-slate-900`
  - **H2 (Phần mục lớn):** `text-lg font-bold text-slate-900`
  - **Body Text:** `text-sm text-slate-600 leading-relaxed`
  - **Form Label:** `text-xs font-semibold text-slate-700 mb-1`
  - **Helper & Timestamp:** `text-[11px] text-slate-500`
  - **Badge / Tag:** `text-[10px] font-semibold uppercase tracking-wider`

### 4.3. Spacing, Tap Targets & Accessibility (WCAG 2.1 AA)
- **Độ đặc mật độ (Density Scale):** Nhịp cơ sở 4px, 8px, 12px, 16px, 20px, 24px, 32px.
- **Kích thước chạm cảm ứng (Mobile Tap Target):** Mọi nút bấm (CTA), ô nhập liệu (Input), liên kết điều hướng đều có chiều cao tối thiểu **44px** (`min-h-[44px]`).
- **Responsive Breakpoints:**
  - `320px – 390px` (Màn hình điện thoại nhỏ): Card co giãn 100%, padding điều chỉnh về `p-4 sm:p-6`, nút bấm social chuyển sang `w-full` căn giữa.
  - `640px – 768px` (Tablet): Card cố định ở kích thước tối ưu `max-w-md` (khoảng 448px) căn giữa màn hình.
  - `1024px – 1440px+` (Desktop): Layout thoáng đãng, cân đối thị giác.
- **Accessibility (A11y):**
  - Mọi nút bấm chỉ có icon đều bắt buộc có thuộc tính `aria-label`.
  - Các khối thông báo lỗi bắt buộc có `role="alert"`.
  - Hỗ trợ đầy đủ trạng thái `focus-visible` phục vụ điều hướng bằng bàn phím.

---

## 5. Quy Chuẩn Xây Dựng Email Giao Dịch (Email HTML Engineering)

Khi thiết kế hoặc cập nhật email giao dịch của PhoStore gửi qua Supabase Auth:

1. **Kiến trúc HTML Bất Biến:**
   - 100% sử dụng **HTML Tables** (`table`, `tr`, `td`) với các thuộc tính `cellpadding="0"`, `cellspacing="0"`, `border="0"`, `role="presentation"`.
   - **Inline CSS:** Toàn bộ kiểu dáng phải được nhúng trực tiếp vào thuộc tính `style="..."` của từng thẻ để đảm bảo không bị trình xem mail (Gmail App, Outlook) lược bỏ thẻ `<style>`.
   - Tuyệt đối **không** sử dụng JavaScript, `<form>`, Flexbox/Grid CSS hiện đại, CSS Animation hay hình ảnh mã hóa Base64 nặng.
2. **Wordmark Thương Hiệu Thuần Text/CSS:**
   - Sử dụng thẻ chữ "PhoStore" kết hợp hộp chữ "P" bo góc màu xanh `#35977D` thuần CSS.
   - Không lệ thuộc vào link ảnh ngoài chưa xác minh để đảm bảo email hiển thị toàn vẹn khi client chặn hình ảnh tự động.
3. **Cú Pháp Supabase Go Templates Chuẩn:**
   - Chỉ sử dụng các biến đã được tài liệu hóa chính thức: `{{ .ConfirmationURL }}`, `{{ .Email }}`, `{{ .NewEmail }}`, `{{ .Token }}`, `{{ .SiteURL }}`.
   - Không tự sáng tạo các biến không có trong Gotrue / Supabase Auth.
4. **Kỹ Thuật Chống Tràn Preheader (Anti-Bleed Spacer):**
   - Đoạn preview text ở đầu email bắt buộc có khối ẩn chứa chuỗi Zero-Width Non-Joiner (`&zwnj;`) và Non-Breaking Space (`&nbsp;`) để ngăn không cho văn bản trong thân bài viết bị lộ ra dòng xem trước của hộp thư đến.
5. **Dự Phòng Liên Kết Dạng Văn Bản (Fallback Link):**
   - Mọi email có nút bấm CTA bắt buộc phải có khối văn bản chứa đường link đầy đủ dạng monospace kèm thuộc tính `word-break: break-all;` để người dùng có thể copy/paste thủ công nếu nút bấm bị chặn.

---

## 6. Quy Trình Kiểm Thử Bắt Buộc (Verification & Quality Gates)

Trước khi nghiệm thu hoặc xuất báo cáo hoàn tất bất kỳ tính năng UI nào, Gemini bắt buộc phải vượt qua toàn bộ 4 cánh cổng chất lượng sau:

```mermaid
flowchart TD
    G1["Cổng 1: TypeScript Check\n(tsc --noEmit)\nBắt buộc: 0 errors"] --> G2["Cổng 2: ESLint Check\n(next lint)\nBắt buộc: 0 warnings, 0 errors"]
    G2 --> G3["Cổng 3: Unit Test Suite\n(pnpm test)\nBắt buộc: 100% tests PASS"]
    G3 --> G4["Cổng 4: Next.js Production Build\n(next build)\nBắt buộc: Biên dịch sạch 26 routes"]
    G4 --> Report["Xuất Báo Cáo Kỹ Thuật Minh Bạch\n(Ghi rõ PASS, NOT_RUN, BLOCKED)"]
```

1. **Cổng 1: TypeScript Check**
   - Lệnh: `pnpm --filter @sumistore/admin typecheck`
   - Tiêu chí: Mã thoát `0`, không có bất kỳ lỗi type inference hay thiếu import nào.
2. **Cổng 2: ESLint Check**
   - Lệnh: `pnpm --filter @sumistore/admin lint`
   - Tiêu chí: Mã thoát `0`, tuân thủ quy tắc hooks của React và cấu hình Next.js.
3. **Cổng 3: Unit Test Suite**
   - Lệnh: `pnpm --filter @sumistore/admin test`
   - Tiêu chí: Toàn bộ các bài test (hiện tại là 64/64 tests) phải `PASS`.
4. **Cổng 4: Production Build Verification**
   - Lệnh: `pnpm --filter @sumistore/admin build`
   - Tiêu chí: Toàn bộ static và dynamic routes biên dịch trơn tru, không có lỗi hydration hay lỗi SSR bundle.
5. **Minh bạch trạng thái kiểm thử:**
   - Tuyệt đối không tự nhận đã test trình duyệt thực tế khi chưa có bằng chứng.
   - Nếu môi trường thiếu OAuth credentials bên thứ ba hoặc tài khoản mail thật, phải ghi nhận trung thực là **`NOT_RUN`** hoặc **`BLOCKED (Chờ cấu hình môi trường)`**.

