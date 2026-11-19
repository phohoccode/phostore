# Production migration từng bước

Các migration production không chạy khi service khởi động. Quy trình này dùng
`deploy/migrate.mjs`, kiểm tra đúng database/TLS và chỉ cho phép apply sau khi
đã xác nhận backup/PITR.

## 1. Chuẩn bị

Trên host deployment đã được duyệt, nạp đúng env production và định nghĩa
`ops` như trong `docs/performance/DEPLOY_AND_ROLLBACK.md`. Không in
`DATABASE_URL`, secret hoặc Compose config đã expand.

Chạy plan chỉ đọc:

```bash
ops deploy/migrate.mjs \
  --expected-host=REVIEWED_DB_HOST \
  --expected-database=REVIEWED_DB_NAME
```

Nếu database đang dùng native Supabase migration ledger mà chưa được đối chiếu
với ledger của repository, lệnh phải dừng ở
`MIGRATION_NATIVE_LEDGER_REVIEW_REQUIRED`. Không bỏ qua bằng cách reset ledger.

## 2. Apply theo mốc

`--until` là tên file migration chính xác. Lệnh sẽ apply các migration pending
theo thứ tự đến mốc đó, rồi dừng; migration sau mốc không bị đụng tới.

Đầu tiên apply projection/policy:

```bash
ops deploy/migrate.mjs \
  --apply --backup-confirmed \
  --until=0064_supplier_policy_catalog_projection.sql \
  --expected-host=REVIEWED_DB_HOST \
  --expected-database=REVIEWED_DB_NAME
```

Kiểm tra read-only sau bước này:

```sql
SELECT version, applied_at
FROM public.schema_migrations
WHERE version IN (
  '0064_supplier_policy_catalog_projection.sql',
  '0065_fail_closed_unknown_supplier_catalog.sql'
)
ORDER BY version;

SELECT supplier_id, count(*) AS offers
FROM public.supplier_offers
GROUP BY supplier_id
ORDER BY supplier_id;

SELECT to_regclass('public.catalog_supplier_projection') IS NOT NULL AS projection_ready;
```

Chỉ khi kết quả đúng với snapshot staging/backup đã duyệt, apply gate
customer-catalog:

```bash
ops deploy/migrate.mjs \
  --apply --backup-confirmed \
  --until=0065_fail_closed_unknown_supplier_catalog.sql \
  --expected-host=REVIEWED_DB_HOST \
  --expected-database=REVIEWED_DB_NAME
```

Cuối cùng chạy lại plan để xác nhận không còn pending ngoài phạm vi release:

```bash
ops deploy/migrate.mjs \
  --expected-host=REVIEWED_DB_HOST \
  --expected-database=REVIEWED_DB_NAME
```

Rollback ứng dụng vẫn giữ các migration đã apply. Không sửa checksum, xóa
ledger, reset database hoặc đảo ngược view bằng tay; nếu phát hiện sai lệch,
dừng rollout và dùng forward fix đã review hoặc quy trình restore được phê
duyệt.

