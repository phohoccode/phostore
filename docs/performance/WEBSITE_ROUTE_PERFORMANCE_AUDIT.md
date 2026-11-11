# Website route performance audit

Ngày audit: 2026-11-11. Phạm vi: toàn bộ Next App Router trong `apps/admin`, BFF, Fastify API và SQL repository. Không có quyền VPS/Supabase trong phiên này; số đo là PostgreSQL local cách ly.

## Route inventory

UI routes (13): `/`, `/dashboard` (re-export), `/login`, `/products`, `/orders`, `/customers`, `/payments`, `/fulfillment`, `/wallet`, `/settings`, `/settings/bot-content`, `/customer/orders/open`, `/customer/orders/[publicCode]`.

Next handlers (7): `/api/admin/[...path]`, `/api/customer/orders/[publicCode]`, `/api/customer/orders/[publicCode]/download`, `/api/customer/redeem`, `/api/customer/session`, `/api/ready`, `/sw.js`.

Fastify groups thực tế được quét: admin overview/timeline/orders/customers/settings; catalog/products/categories/sync/health/wallet; payments; fulfillment; order-resolutions; bot-content; `/health`, `/ready`, `/checkout`, payment return và payOS/Telegram webhooks.

| Route/module | Request/SQL path | Status |
|---|---|---|
| Dashboard `/`, `/dashboard` | overview + recent orders + payment/catalog/fulfillment health + revenue timeline | Static audit; browser live chưa chạy |
| Products | stats, health, categories, paginated products, mutation/sync polling | Debounce/abort/poll cleanup hiện có |
| Orders | paginated orders/resolutions, detail, resolution action | Debounce/abort hiện có |
| Customers | paginated list/detail, owner identity audit | Đã gộp count query |
| Payments | list/reconciliation + summary + health + detail | Đã gộp count query |
| Fulfillment | list/metrics/health/detail/actions | Đã sửa server-side search + gộp count |
| Wallet/settings/bot-content | bounded read/mutation, optimistic revision | Static audit |
| Customer order pages | session CSRF, one-time redeem, ownership-bound detail/download | Static security audit |

## Findings và fixes

* Auth probe có timeout/abort; private pages không mount khi auth loading; redirect 401 một lần. Không tái hiện loop/storm trong code hiện tại.
* Fulfillment trước đây lọc search trên 15 dòng hiện tại. Search hiện đi UI → BFF → Fastify → SQL (giới hạn 200 ký tự), reset page 1, giữ AbortController.
* Fulfillment, payment và customer list trước đây chạy COUNT riêng rồi SELECT. Hiện dùng `count(*) over()` trong SELECT có LIMIT/OFFSET, tổng round trip 2 → 1.
* Dashboard vẫn có nhiều endpoint độc lập; chưa gộp khi chưa có trace production để tránh đổi semantics health/payment/fulfillment.
* Chưa thêm index suy đoán cho deep OFFSET/ILIKE; cần EXPLAIN với cardinality thật.

Benchmark local 60 mẫu: xem [WEBSITE_PERFORMANCE_BENCHMARK.md](WEBSITE_PERFORMANCE_BENCHMARK.md) và [website-local.json](evidence/website-local.json). Các số không gồm browser/BFF/Auth/TLS/Supabase/Internet và không phải production P95.
