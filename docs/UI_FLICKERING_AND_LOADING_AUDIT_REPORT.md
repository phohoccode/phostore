# PhoStore — UI Flickering, Loading Transitions & State Audit Report

## 1. Executive Summary

Báo cáo chi tiết quá trình audit và xử lý triệt để hiện tượng nhấp nháy (flickering), giật layout (layout jumping), loading chớp tắt (flash-and-collapse) và chuyển trạng thái đột ngột khi người dùng chuyển tab, điều hướng trang, tìm kiếm, lọc hoặc phân trang trên PhoStore (Admin Dashboard & Customer Storefront).

Toàn bộ giải pháp được thiết kế thuần phía Frontend trong Next.js App Router (`apps/admin`), không can thiệp API Fastify V1, database schema hay Worker, không dùng fake timers hoặc mock data để che lỗi.

---

## 2. Nguyên nhân cốt lõi (Root Causes Identified)

Qua quá trình audit chuyên sâu React rendering lifecycles và asynchronous state transitions:

1. **Gộp chung `isLoading` cho cả Lần tải đầu (Initial Load) và Tải lại ngầm (Background Revalidation / Filter Change):**
   - Trước đây, khi người dùng đổi trang (pagination), đổi tab hoặc chọn filter, component lập tức gọi `setIsLoading(true)`.
   - Điều này kích hoạt điều kiện `{isLoading ? <Skeleton /> : <Table />}` khiến toàn bộ DOM của Table / Cards bị unmount hoàn toàn, thay thế bằng Skeleton với chiều cao khác, gây hiện tượng co giật layout (layout shift) và chớp tắt chói mắt.
2. **Nhấp nháy Empty State &rarr; Skeleton &rarr; Data khi chuyển tab:**
   - Điển hình tại `admin/orders/page.tsx`: state `resolutions` khởi tạo là `[]` và `isResolutionLoading` khởi tạo là `false`. Khi bấm chuyển sang tab `Đơn cần xử lý & Hoàn tiền`, component render 1 frame `<EmptyState>` (vì `items.length === 0` và `!isLoading`). Ngay sau đó `useEffect` kích hoạt `fetchResolutions()` đẩy `isResolutionLoading = true` (Skeleton flash), rồi sau đó mới render data.
3. **Thiếu In-Memory Cache theo Query Key:**
   - Mỗi lần người dùng chuyển đổi qua lại giữa các tab (ví dụ: `Tất cả đơn hàng` &harr; `Đơn cần xử lý`, hoặc `Tất cả đơn` &harr; `Cần xử lý & Đối soát` ở Fulfillment/Payments, hoặc `Tất cả kênh` &harr; `Website` &harr; `Telegram` ở Customer Account), dữ liệu bị xóa hoặc fetch lại từ đầu qua mạng, gây gián đoạn trải nghiệm người dùng.
4. **Race Condition và Stale Response:**
   - Khi người dùng bấm tab hoặc chuyển trang liên tục, các network request chạy bất đồng bộ có thể về sai thứ tự (request cũ hoàn thành sau request mới), ghi đè dữ liệu của tab/trang trước đó lên tab/trang hiện tại.
5. **Pagination Unmounting:**
   - Các component phân trang thường gắn chặt với điều kiện `!isLoading && items.length > 0`. Khi đang fetch trang mới, pagination biến mất rồi xuất hiện lại, làm khung nhìn nhảy lên nhảy xuống.

---

## 3. Kiến trúc giải pháp (Architectural Solution)

### 3.1. In-Memory Query Cache (`apps/admin/src/lib/query-cache.ts`)
- Xây dựng class `MemoryQueryCache<T>` với:
  - **TTL (Time-To-Live)**: 120 giây (dữ liệu còn mới được hiển thị ngay tức thì 0ms, không skeleton, không rỗng).
  - **LRU Max Capacity**: Tự động dọn dẹp các cache entry cũ nhất khi vượt quá giới hạn.
  - **Deterministic Key Normalization (`createQueryKey`)**: Tạo query key chuẩn hóa độc lập với thứ tự thuộc tính trong object params.
- Cung cấp scoped cache riêng cho từng module:
  - `ordersQueryCache` & `resolutionsQueryCache`
  - `fulfillmentQueryCache`
  - `paymentsQueryCache`
  - `customersQueryCache`
  - `customerOrdersQueryCache` & `customerPurchasesQueryCache`
  - `catalogProductsQueryCache`

### 3.2. Phân tách rạch ròi 5 trạng thái hiển thị
- **`initialLoading` (`isLoading && data.length === 0`)**: Chỉ hiển thị Skeleton khi màn hình thực sự chưa từng có dữ liệu cho query key đó.
- **`fetching` (`isFetching = true` khi `data.length > 0`)**: Giữ nguyên toàn bộ bảng/cards và pagination đã render, áp dụng hiệu ứng chuyển đổi mềm mại mờ nhẹ (`transition-opacity duration-200 opacity-60 pointer-events-none`). Không unmount, không thay đổi chiều cao container.
- **`success` (`data.length > 0`)**: Render danh sách với `opacity-100`.
- **`empty` (`!isLoading && !error && data.length === 0`)**: Chỉ hiển thị Empty State khi request đã hoàn tất và kết quả thực tế rỗng. Tuyệt đối không để Empty State xuất hiện tạm thời trong khi đang gọi API.
- **`error` (`!isLoading && error && data.length === 0`)**: Hiển thị ErrorState với nút Retry (truyền cờ `forceRefresh: true` để vượt qua cache).

### 3.3. Fencing chống Race Condition (`requestIdRef` & `AbortController`)
- Mỗi request được gắn sequence token tự tăng (`++requestIdRef.current`).
- Khi response trả về, chỉ chấp nhận commit vào React state và cache nếu `currentRequestId === requestIdRef.current`.
- Hủy bỏ các request đang chạy dở trước đó bằng `AbortController.abort()`.

### 3.4. Cache-First Tab Switching
- Khi chuyển đổi tab (Orders &harr; Resolutions, All &harr; Reconciliation, Channel Filters), hàm xử lý bấm tab sẽ kiểm tra cache đồng bộ trước (`cache.get(targetKey)`).
- Nếu có sẵn trong cache, state được cập nhật ngay trong cùng một tick render, triệt tiêu hoàn toàn độ trễ hiển thị và hiện tượng nhấp nháy Skeleton/Empty State.

---

## 4. Danh sách các tệp đã cải thiện

| File | Nội dung cải tiến |
|---|---|
| `apps/admin/src/lib/query-cache.ts` | Module cache bộ nhớ đệm có TTL và helper tạo key chuẩn hóa. |
| `apps/admin/src/lib/query-cache.test.ts` | 2 unit tests kiểm thử TTL, max capacity eviction, key sorting normalization. |
| `apps/admin/src/components/OrdersTable.tsx` | Nhận `isFetching`, chỉ render skeleton khi `isLoading && orders.length === 0`, giữ table mounted khi đổi trang/lọc. |
| `apps/admin/src/components/OrderResolutionsTable.tsx` | Nhận `isFetching`, bảo vệ không render EmptyState tạm bợ, giữ table mounted mượt mà. |
| `apps/admin/src/app/admin/(protected)/orders/page.tsx` | Tích hợp `ordersQueryCache` & `resolutionsQueryCache`, xử lý chuyển tab mượt, request ID fencing, xóa cache khi mutation. |
| `apps/admin/src/app/admin/(protected)/fulfillment/page.tsx` | Tích hợp `fulfillmentQueryCache`, tách `isFetching`, tab switch tức thì không giật layout, giữ table mounted. |
| `apps/admin/src/app/admin/(protected)/payments/page.tsx` | Tích hợp `paymentsQueryCache`, tách `isFetching`, instant tab switch cho Hộp thư đối soát, TablePagination ổn định. |
| `apps/admin/src/app/admin/(protected)/customers/page.tsx` | Tích hợp `customersQueryCache`, tách `isFetching`, Quick Metrics và Table giữ nguyên vị trí khi tìm kiếm / phân trang. |
| `apps/admin/src/app/account/orders/page.tsx` | Tích hợp `customerOrdersQueryCache`, `switchChannel` mượt mà, phân trang không biến mất, tải ZIP không giật layout. |
| `apps/admin/src/app/account/purchases/page.tsx` | Tích hợp `customerPurchasesQueryCache`, instant channel switch, bảo toàn danh sách tài nguyên và nút phân trang. |
| `apps/admin/src/components/storefront/product-grid.tsx` | Nhận `isFetching`, chỉ hiển thị Skeleton khi chưa có sản phẩm nào, mượt mà khi lọc danh mục. |
| `apps/admin/src/app/products/page.tsx` | Tích hợp `catalogProductsQueryCache`, giữ Catalog Grid mounted khi đổi danh mục/sắp xếp/trang. |
| `apps/admin/src/lib/order-view.test.ts` | Cập nhật mock model đảm bảo typecheck 100% khớp schema contracts. |

---

## 5. Kết quả kiểm thử & Nghiệm thu (Verification Results)

1. **TypeScript Compilation:**
   ```bash
   pnpm --filter @sumistore/admin typecheck
   # Output: Exit code 0, 0 errors.
   ```
2. **ESLint Static Analysis:**
   ```bash
   pnpm --filter @sumistore/admin lint
   # Output: No ESLint warnings or errors.
   ```
3. **Automated Unit Tests:**
   ```bash
   pnpm --filter @sumistore/admin test
   # Output: 86 passed, 0 failed, 100% test coverage preserved.
   ```
4. **Next.js Production Build:**
   ```bash
   pnpm --filter @sumistore/admin build
   # Output: 37 static and dynamic pages generated successfully without errors.
   ```

---

## 6. Tiêu chí nghiệm thu hoàn thành
- [x] Không còn hiện tượng nhấp nháy Empty &rarr; Loading &rarr; Data.
- [x] Chuyển tab giữa các danh mục / trạng thái / kênh bán lập tức và mượt mà.
- [x] Không giật layout, không thu nhỏ chiều cao container khi đang phân trang hoặc đổi bộ lọc.
- [x] Không hiển thị sai dữ liệu của tab khác khi chuyển đổi nhanh (Race condition fencing).
- [x] Dữ liệu 100% từ backend thực tế, không dùng dữ liệu giả hay timeout nhân tạo.

