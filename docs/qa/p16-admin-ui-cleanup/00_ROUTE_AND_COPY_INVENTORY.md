# P16 route và copy inventory

Phạm vi: `apps/admin/src/app/**`, shared components và `apps/admin/src/lib/**`. Route khách hàng công khai được rà soát để tránh nhầm với dashboard quản trị nhưng không đổi nghiệp vụ.

| Route | Component/copy chính | Phân loại | Ưu tiên | Kết quả |
| --- | --- | --- | --- | --- |
| `/`, `/dashboard` | KPI, doanh thu, đơn gần nhất, trạng thái | KEEP_CRITICAL / REMOVE_DUPLICATE | P0 | Giữ số liệu tiền, rút gọn tiêu đề và cách tính |
| `/products` | Bộ lọc, giá, tồn kho, bật bán, empty/error | KEEP_CRITICAL / KEEP_SHORTEN | P0 | Giữ validation và cảnh báo margin; empty ngắn hơn |
| `/orders` | Bảng, filter, drawer | KEEP_CRITICAL / KEEP_SHORTEN | P1 | Giữ trạng thái thanh toán và giao hàng |
| `/payments` | payOS, đối soát, drawer | KEEP_CRITICAL / REMOVE_TECHNICAL_NOISE | P0 | Giữ trạng thái tiền thật, rút gọn HMAC/idempotency copy |
| `/fulfillment` | Mua, giao, retry, reconciliation | KEEP_CRITICAL / KEEP_SHORTEN | P0 | Giữ cảnh báo không mua lại và bảo mật; copy ngắn |
| `/customers` | Search, detail drawer, order history | KEEP_CRITICAL / KEEP_SHORTEN | P1 | Bỏ “Live” khỏi nhãn chi tiêu, empty ngắn |
| `/wallet` | Balance, freshness, refresh, threshold | KEEP_CRITICAL / KEEP_SHORTEN | P0 | Giữ 0 khác null, thời gian kiểm tra và cảnh báo số dư |
| `/settings` | Runtime flags, maintenance, scheduler | KEEP_CRITICAL / CONTEXTUALIZE | P0 | Giữ policy/security thật; bỏ diễn giải backend dài |
| `/settings/bot-content` | Commands, messages, reset, sync | KEEP_CRITICAL / REMOVE_DUPLICATE | P1 | Giữ quyền OWNER/conflict; rút gọn hướng dẫn |
| `/login` | Auth errors, support modal, security note | KEEP_CRITICAL / KEEP_SHORTEN | P1 | Giữ lỗi auth và hỗ trợ; footer ngắn |

Shared: `AdminHeader`, `EmptyState`, `ErrorState`, `WalletBalanceCard`, drawer payment/fulfillment, bot content components. Customer-facing routes và API proxy chỉ được đọc để xác nhận không ảnh hưởng.

Không thay đổi API payload, quyền, CSRF, payment, worker, Telegram hay runtime mock.

## Full source inventory

| Source | Vietnamese fragments | Disposition |
| --- | --- | --- |
| apps/admin/src/app/api/admin/[...path]/route.ts | 0 | KEEP_CRITICAL: server/auth boundary, no edit |
| apps/admin/src/app/api/customer/orders/[publicCode]/download/route.ts | 0 | KEEP_CRITICAL: server/auth boundary, no edit |
| apps/admin/src/app/api/customer/orders/[publicCode]/route.ts | 0 | KEEP_CRITICAL: server/auth boundary, no edit |
| apps/admin/src/app/api/customer/redeem/route.ts | 0 | KEEP_CRITICAL: server/auth boundary, no edit |
| apps/admin/src/app/api/customer/session/route.ts | 0 | KEEP_CRITICAL: server/auth boundary, no edit |
| apps/admin/src/app/customer/layout.tsx | 1 | KEEP_CRITICAL: customer-facing, outside admin cleanup |
| apps/admin/src/app/customer/orders/open/page.tsx | 8 | KEEP_CRITICAL: customer-facing, outside admin cleanup |
| apps/admin/src/app/customer/orders/[publicCode]/loading.tsx | 0 | KEEP_CRITICAL: customer-facing, outside admin cleanup |
| apps/admin/src/app/customer/orders/[publicCode]/page.tsx | 5 | KEEP_CRITICAL: customer-facing, outside admin cleanup |
| apps/admin/src/app/customers/loading.tsx | 2 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/app/customers/page.tsx | 24 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/app/dashboard/loading.tsx | 0 | Structural/state component; no Vietnamese copy change |
| apps/admin/src/app/dashboard/page.tsx | 0 | Structural/state component; no Vietnamese copy change |
| apps/admin/src/app/fulfillment/loading.tsx | 2 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/app/fulfillment/page.tsx | 33 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/app/layout.tsx | 2 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/app/loading.tsx | 3 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/app/login/page.tsx | 20 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/app/orders/loading.tsx | 2 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/app/orders/page.tsx | 23 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/app/page.tsx | 43 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/app/payments/loading.tsx | 2 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/app/payments/page.tsx | 33 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/app/products/loading.tsx | 2 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/app/products/page.tsx | 91 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/app/settings/bot-content/page.tsx | 3 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/app/settings/loading.tsx | 2 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/app/settings/page.tsx | 60 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/app/wallet/loading.tsx | 2 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/app/wallet/page.tsx | 6 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/components/AdminHeader.tsx | 13 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/components/AdminShell.tsx | 0 | Structural/state component; no Vietnamese copy change |
| apps/admin/src/components/AdminSidebar.tsx | 13 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/components/bot-content/BotCommandsSection.tsx | 11 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/components/bot-content/BotContentLoadingSkeleton.tsx | 1 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/components/bot-content/BotContentManager.tsx | 13 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/components/bot-content/BotMessagesSection.tsx | 18 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/components/bot-content/BotPreviewModal.tsx | 8 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/components/bot-content/BotResetDialog.tsx | 9 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/components/bot-content/BotSyncCard.tsx | 20 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/components/customer/CustomerErrorState.tsx | 2 | KEEP_CRITICAL: customer-facing, outside admin cleanup |
| apps/admin/src/components/customer/CustomerHeader.tsx | 4 | KEEP_CRITICAL: customer-facing, outside admin cleanup |
| apps/admin/src/components/customer/CustomerOrderSkeleton.tsx | 1 | KEEP_CRITICAL: customer-facing, outside admin cleanup |
| apps/admin/src/components/customer/DeliveryZipCard.tsx | 11 | KEEP_CRITICAL: customer-facing, outside admin cleanup |
| apps/admin/src/components/customer/OrderStatusBanner.tsx | 7 | KEEP_CRITICAL: customer-facing, outside admin cleanup |
| apps/admin/src/components/customer/OrderSummaryCard.tsx | 7 | KEEP_CRITICAL: customer-facing, outside admin cleanup |
| apps/admin/src/components/customer/ProductInfoAccordion.tsx | 6 | KEEP_CRITICAL: customer-facing, outside admin cleanup |
| apps/admin/src/components/CustomerDetailDrawer.tsx | 29 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/components/EmptyState.tsx | 0 | Structural/state component; no Vietnamese copy change |
| apps/admin/src/components/ErrorState.tsx | 3 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/components/FulfillmentDetailDrawer.tsx | 38 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/components/KpiCard.tsx | 0 | Structural/state component; no Vietnamese copy change |
| apps/admin/src/components/LoadingSkeleton.tsx | 34 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/components/OrderDetailDrawer.tsx | 38 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/components/OrdersTable.tsx | 28 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/components/PaymentDetailDrawer.tsx | 42 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/components/Portal.tsx | 0 | Structural/state component; no Vietnamese copy change |
| apps/admin/src/components/ProductPriceDrawer.tsx | 48 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/components/RevenueChart.tsx | 6 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/components/RevenueTimeline.tsx | 8 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/components/RouteProviders.tsx | 0 | Structural/state component; no Vietnamese copy change |
| apps/admin/src/components/StatusBadge.tsx | 6 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/components/WalletBalanceCard.tsx | 18 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/lib/admin-data-provider.ts | 1 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/lib/admin-display.ts | 16 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/lib/admin-errors.ts | 3 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/lib/admin-feedback.ts | 55 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/lib/auth-context.tsx | 11 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/lib/auth-navigation.ts | 0 | Structural/state component; no Vietnamese copy change |
| apps/admin/src/lib/catalog-publish-message.ts | 9 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/lib/customer/client.ts | 0 | KEEP_CRITICAL: customer-facing, outside admin cleanup |
| apps/admin/src/lib/customer/formatters.ts | 39 | KEEP_CRITICAL: customer-facing, outside admin cleanup |
| apps/admin/src/lib/formatters.ts | 151 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/lib/notification-store.ts | 0 | Structural/state component; no Vietnamese copy change |
| apps/admin/src/lib/notifications.tsx | 5 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/lib/order-view.ts | 6 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/lib/product-view.ts | 1 | Reviewed Vietnamese copy; preserve critical values/errors and shorten presentation where changed |
| apps/admin/src/lib/revenue-timeline-view.ts | 0 | Structural/state component; no Vietnamese copy change |
| apps/admin/src/lib/server/client.ts | 0 | KEEP_CRITICAL: server/auth boundary, no edit |
| apps/admin/src/lib/server/customer-orders.ts | 0 | KEEP_CRITICAL: server/auth boundary, no edit |
| apps/admin/src/lib/server/session.ts | 2 | KEEP_CRITICAL: server/auth boundary, no edit |
| apps/admin/src/lib/supplier-wallet.ts | 0 | Structural/state component; no Vietnamese copy change |
| apps/admin/src/lib/use-admin-clipboard.ts | 0 | Structural/state component; no Vietnamese copy change |
| apps/admin/src/lib/use-debounced-value.ts | 0 | Structural/state component; no Vietnamese copy change |
| apps/admin/src/lib/utils.ts | 0 | Structural/state component; no Vietnamese copy change |
| apps/admin/src/types/dashboard-view.ts | 0 | Structural/state component; no Vietnamese copy change |
