# FULL ADMIN FUNCTIONAL AUDIT

Ngày audit: 2026-11-04. Branch: `main`. Phạm vi: Admin Next, authenticated BFF, Fastify API, PostgreSQL contracts and provider adapters.

## Kết quả

- Actions/flows đã lập bản đồ: 42.
- Sửa trong repository: 6 nhóm lỗi wiring/contract.
- Unit/integration/API checks: PASS.
- Browser E2E với tài khoản Admin thật: BLOCKED/NOT_RUN vì phiên browser và credential được phê duyệt không có trong môi trường này.
- Live payOS, supplier purchase và Telegram delivery: TEST_ONLY/BLOCKED theo safety gate.
- Không thay đổi CSS, Tailwind, layout, copy, icon hoặc responsive presentation.

## Theo trang

| Trang | Đọc dữ liệu thật | Tương tác chính | Trạng thái |
|---|---|---|---|
| Login/session | BFF `/auth/session`, `/auth/login`, `/auth/logout`; HttpOnly session + CSRF cookie | login, logout, reload, soft navigation | PASS bằng unit/security tests; browser NOT_RUN |
| Dashboard | BFF `/overview` -> API/PostgreSQL read model | date range, refresh, KPI/chart | PASS contract/tests; browser NOT_RUN |
| Products | BFF catalog categories/products/stats/sync-runs and PATCH product | debounce search, category, status, server sort, pagination, price/status update, sync polling | PASS contract/tests; browser NOT_RUN |
| Orders | BFF `/orders`, `/orders/:id` | debounce search, status/date filters, pagination, detail | PASS contract/tests; browser NOT_RUN |
| Payments | BFF `/payments`, summary, health, reconciliation, detail | status filter, local page search, pagination, detail | PASS for bounded backend contract; full-dataset text search NOT_IMPLEMENTED |
| Fulfillment | BFF fulfillment list/detail/health/metrics/reconciliation | status filter, local page search, pagination, detail | PASS for reads; live purchase/delivery NOT_IMPLEMENTED/BLOCKED |
| Customers | BFF `/customers`, `/customers/:id` | debounce search, date filters, pagination, detail | PASS contract/tests; browser NOT_RUN |
| Wallet | BFF `/supplier/wallet` | refresh/read freshness | PASS null-safe real snapshot; provider unavailable is 503 |
| Settings | BFF `/settings` | read-only projection | PASS read-only; PATCH/save NOT_IMPLEMENTED (no backend contract) |

## Product-specific audit

The previous implementation derived KPI counts from the loaded page. It also filtered `UNPRICED`/`ATTENTION` and sorted only the current page. The API now provides a real `GET /admin/catalog/products/stats` snapshot, accepts the derived status filters, and applies sorting before pagination. Counts remain stable while tabs, search and pages change. Product changes re-read the snapshot after successful PATCH. Requests use the existing debounce and AbortController stale-response protection.

## Reliability and security

BFF routes are allowlisted, reject browser Authorization headers and path traversal, enforce same-origin/CSRF for mutations, preserve request IDs, and return redacted status codes. GET retries remain bounded and mutations are never retried. Empty data and backend/provider errors remain distinct; no synthetic rows, fake zero metrics or auth bypass were added.

## Evidence limits

No production readiness claim is made. A real populated/empty/unavailable browser run requires the operator to start the local stack and provide an approved Admin account/session.
