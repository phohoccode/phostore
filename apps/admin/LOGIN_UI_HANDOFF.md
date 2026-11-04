# SumiStore Admin — Login UI Redesign Handoff
**Dự án**: SumiStore Telegram Auto Sales Bot  
**Phạm vi**: Giao diện Đăng nhập Quản trị ([`apps/admin/src/app/login/page.tsx`](file:///e:/phohoccodeshop_bot/apps/admin/src/app/login/page.tsx))  
**Vai trò thực hiện**: Senior Product Designer & Frontend UI Engineer (Gemini / Antigravity)  
**Bàn giao cho**: Codex & Đội ngũ Vận hành (Operators)  
**Ngày cập nhật**: 2026-11-03  
**Bố cục & Phong cách**: **Dark Glassmorphism with Emerald Mesh Glow & Micro-Grid Matrix**

---

## 1. Tổng quan Thiết kế (Emerald Mesh Glow & Micro-Grid Matrix)

Giao diện trang Đăng nhập Quản trị được kiến tạo dựa trên phong cách **Dark Tech Canvas & Emerald Mesh Glow** chuẩn mực của các sản phẩm công nghệ hàng đầu thế giới (Linear, Supabase, Vercel, Raycast):

- **Phát sáng đa tầng Emerald Mesh Glow (Chính xác theo yêu cầu)**:
  - Vùng phát sáng góc trên bên trái: `bg-brand-500/20` kích thước $560\text{px}$, độ nhòe mịn `blur-[140px]`.
  - Vùng phát sáng góc dưới bên phải: `bg-brand-600/15` kích thước $560\text{px}$, độ nhòe mịn `blur-[140px]`.
  - Vùng phát quang tỏa sáng trung tâm phía sau Card: `bg-brand-500/10` kích thước $720\text{px}$, độ nhòe `blur-[160px]`.
- **Họa tiết Lưới Vi mô Tinh tế (Micro-Grid Matrix)**:
  - Họa tiết chấm vi mô ngọc lục bảo: `bg-[radial-gradient(#35977d_1.2px,transparent_1.2px)] [background-size:24px_24px] opacity-25`.
  - Hiệu ứng chuyển sắc xuyên tâm (Vignette Mask): `mask-image: radial-gradient(ellipse 75% 75% at 50% 50%, #000 50%, transparent 100%)`, giúp các hạt lưới mờ dần tự nhiên về bốn cạnh màn hình.
  - Lưới kẻ vi mô bổ trợ: `bg-[linear-gradient(to_right,#1e293b18_1px,transparent_1px),linear-gradient(to_bottom,#1e293b18_1px,transparent_1px)] bg-[size:36px_36px]`.
- **Khối Thương hiệu Phía trên Card (Brand Header)**:
  - Biểu tượng Bot AutoSales cao cấp (`Bot` icon) với gradient xanh ngọc thương hiệu (`from-brand-400 to-brand-600`), hiệu ứng nổi nhẹ khi di chuột (`hover:scale-105`), đổ bóng ngọc lục bảo `shadow-brand-500/30` và vòng ring phản chiếu `ring-2 ring-white/20`.
  - Tên hệ thống: **SumiStore AutoSales** sắc nét trên nền tối.
  - Phụ đề súc tích: *"Cổng quản trị hệ thống bán hàng tự động"*.
- **Card Đăng nhập Dark Glassmorphism**:
  - Nền kính mờ cao cấp `bg-slate-900/85 backdrop-blur-xl`, đường viền nổi mờ `border-slate-800/90 ring-1 ring-white/10`, đổ bóng sâu `shadow-2xl shadow-black/60`.
  - Tiêu đề dứt khoát: *"Đăng nhập quản trị"*, phụ đề: *"Nhập thông tin xác thực để truy cập hệ thống vận hành."*
  - Ô nhập email và mật khẩu nền tối `bg-slate-950/70 border-slate-800 text-white`, focus ring màu ngọc dịu mắt (`focus:ring-4 focus:ring-brand-500/20 focus:border-brand-400`).
  - Nút bật/tắt hiển thị mật khẩu (`Eye` / `EyeOff`) trực quan.
  - Tùy chọn "Ghi nhớ phiên đăng nhập" và nút "Cần trợ giúp?" mở hộp thoại hỗ trợ nhanh nền kính tối.
  - Nút CTA Gradient nổi bật (`from-brand-600 to-brand-500`), hiệu ứng click chân thực (`active:scale-[0.99]`), spinner xoay mượt mà (`Loader2`) khi đang gửi yêu cầu.
  - Huy hiệu bảo mật an tâm ở chân card: *"Phiên làm việc bảo mật với mã hóa máy chủ AES-256"*.

---

## 2. Hệ thống Màu sắc & Typography

### Màu sắc Thương hiệu (Brand Colors)
- **Dark Canvas**: `#020617` (`slate-950`), `#0F172A` (`slate-900`).
- **Brand Primary**: Emerald `#35977D` (`brand-500`), hover `#2B7D67` (`brand-600`), active `#246453` (`brand-700`).
- **Brand Tint & Glow**: `#F0F9F6` (`brand-50`), `#DDF2EB` (`brand-100`), `brand-500/20`, `brand-600/15`.
- **Card Background**: `bg-slate-900/85 backdrop-blur-xl`.
- **Input Background**: `bg-slate-950/70 border-slate-800`.
- **Error Tone**: Rose `#4C0519` (`bg-rose-950/40`), border `#9F1239` (`border-rose-800/60`), text `#FECDD3` (`text-rose-200`).

### Phân cấp Kiểu chữ (Typography Hierarchy - Be Vietnam Pro)
- **Header System Title**: `text-xl font-bold tracking-tight text-white`
- **Form Card Title**: `text-2xl font-bold tracking-tight text-white`
- **Form Card Subtitle**: `text-xs text-slate-400`
- **Field Labels**: `text-xs font-semibold text-slate-300`
- **Input Text**: `text-xs text-white` (placeholder `text-slate-500`)
- **Primary CTA**: `text-xs font-semibold text-white`
- **Helper & Footer**: `text-[11px] / text-xs text-slate-400`

---

## 3. Các Trạng thái UI (States Handled)

1. **Default State**:
   - Form sạch sẽ, các ô nhập liệu nền kính tối `bg-slate-950/70`, border mảnh `border-slate-800`.
   - Nút Đăng nhập tự động mờ nhẹ (`disabled:opacity-40`) nếu người dùng chưa nhập đầy đủ email và mật khẩu.
2. **Focus / Active State**:
   - Ô input sáng lên viền ngọc `border-brand-400` và quầng sáng `ring-4 ring-brand-500/20`.
3. **Show / Hide Password**:
   - Nút con mắt bên phải ô mật khẩu cho phép chuyển đổi giữa `type="password"` (dấu chấm bảo mật) và `type="text"` (hiển thị rõ), có `aria-label` hỗ trợ đọc màn hình.
4. **Loading State (`isSubmitting`)**:
   - Nút bấm vô hiệu hóa tương tác tránh double submit.
   - Hiển thị spinner `Loader2` xoay mượt mà kèm văn bản *"Đang đăng nhập..."*.
5. **Error State**:
   - Hộp thông báo màu đỏ rượu kính tối (`bg-rose-950/40 border-rose-800/60 text-rose-200`), icon `AlertCircle` mảnh khảnh, hiển thị mượt mà không làm vỡ bố cục.
   - Tự động xóa lỗi ngay khi người dùng bắt đầu chỉnh sửa lại email hoặc mật khẩu.
6. **Support Modal Dialog**:
   - Khi click "Cần trợ giúp?", một modal pop-up dark glass xuất hiện với hiệu ứng mờ nền (`backdrop-blur-xs`) giải thích cách thức liên hệ Super Admin nội bộ.

---

## 4. Tính Toàn vẹn Backend & Bảo mật

- **Không dùng mock trong runtime**: Giao diện kết nối trực tiếp với hook `useAdminAuth().login({ email, password })`.
- **BFF Session Cookie**: Request được gửi đến Next.js BFF `/api/admin/auth/login`, phát hành HttpOnly cookie mã hóa AES-256 trên server.
- **Không rò rỉ token**: Client tuyệt đối không lưu token vào `localStorage`, `sessionStorage`, hoặc state JavaScript.
