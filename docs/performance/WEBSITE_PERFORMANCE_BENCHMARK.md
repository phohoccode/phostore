# Website performance benchmark

Ngày chạy: 2026-11-11.

```powershell
$env:NODE_ENV='test'
$env:PURCHASE_RUNTIME_MODE='test'
pnpm exec tsx tests/performance/website-benchmark.mjs
```

Schema PostgreSQL local cách ly được tạo bằng migration thật; fixture chỉ test-only. Mỗi thao tác warm-up 5 lần và lấy 60 mẫu tuần tự, đếm `pool.query`. Không có runtime mock/provider/Auth/BFF/browser/Supabase/Nginx/production data.

| Flow | Samples | Queries/action | p50 ms | p95 ms | p99 ms |
|---|---:|---:|---:|---:|---:|
| Fulfillment search | 60 | 1 | 1.405 | 1.605 | 1.777 |
| Payment search/list | 60 | 1 | 1.138 | 1.425 | 1.574 |
| Customer list | 60 | 1 | 1.572 | 2.058 | 2.923 |

Raw: [evidence/website-local.json](evidence/website-local.json).

Đây là repository → local PostgreSQL, không phải end-to-end và không chứng minh SLO `<2s` trên VPS. Browser QA live với backend thật chưa thực hiện vì thiếu identity/session an toàn; `tests/performance/admin-browser.mjs` dùng intercepted fixtures và không được tính production benchmark.
