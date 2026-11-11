# Website performance progress

## Done

* Quét đủ 13 UI routes, 7 Next handlers, Fastify route groups và SQL paths.
* Sửa fulfillment server-side search; gộp count query cho fulfillment/payment/customer.
* Thêm regression coverage, benchmark local 60 mẫu và 5 báo cáo bắt buộc.

## Not production-verified

Browser E2E với Auth/BFF/API/PostgreSQL thật chưa chạy vì thiếu identity/session an toàn. Supabase Session Pooler/TLS RTT, production EXPLAIN, concurrency 1/5/10 và VPS P95 chưa có quyền đo. Dashboard nhiều read endpoints vẫn cần trace production trước khi gộp.

```powershell
pnpm build
pnpm typecheck
pnpm lint
pnpm test
$env:NODE_ENV='test'; $env:PURCHASE_RUNTIME_MODE='test'
pnpm exec tsx tests/performance/website-benchmark.mjs
```

Sau khi có staging/VPS được cấp quyền, chạy browser Network/Performance trên backend thật, lấy requestId/server timing/pool wait, rồi cập nhật before/after và xác nhận rollback theo checklist.
