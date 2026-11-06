# QA evidence

## Automated

- `pnpm --filter @sumistore/catalog test`: **13/13 PASS**.
- `pnpm --filter @sumistore/worker test`: **4/4 PASS** (gồm startup enqueue/disabled và hai scheduler instance coalesce).
- `PURCHASE_RUNTIME_MODE=disabled PAYMENT_RUNTIME_MODE=disabled pnpm --filter @sumistore/api test`: **34/34 PASS**.
- `pnpm --filter @sumistore/admin test`: **43/43 PASS**.
- Typecheck Catalog/Worker/API/Admin: **PASS**.
- Builds Catalog/Worker/API/Admin: **PASS**.
- `pnpm db:migrate`: migrations `0013` và `0014` applied cleanly trên PostgreSQL local.
- `git diff --check`: **PASS**.

## Runtime read-only evidence

Worker được chạy `pnpm --filter @sumistore/worker exec tsx src/index.ts --once` trên PostgreSQL local với consent/credential read-only hiện có, payment và purchase không dùng. Không có click manual và không gọi POST purchase. DB read-back:

```json
{"trigger_source":"scheduled","status":"SUCCEEDED","pages":5,"products_seen":500,"products_written":500,"inserted_count":0,"updated_count":8,"unchanged_count":492,"failed_count":0}
```

Job tương ứng `kind=CATALOG_SYNC`, `state=SUCCEEDED`, `attempts=1`. Lần chạy kế tiếp cập nhật scheduler thành `IDLE`, có `lastHeartbeatAt` và `nextRunAt`.

## Browser

**BLOCKED**: Admin dev server ban đầu giữ bundle Next cũ; sau restart trang tải được nhưng Supabase credential hiện tại không chấp nhận đăng nhập nên không thể hoàn tất thao tác Settings qua browser. Không ghi nhận PASS giả. DB setting cuối cùng vẫn `{"seconds":0}` và `updated_by=null`.

