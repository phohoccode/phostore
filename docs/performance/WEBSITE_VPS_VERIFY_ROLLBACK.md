# Website VPS verify / rollback

Checklist handoff, chưa thực thi trên VPS. Giữ nguyên shared proxy, domain/ports, Supabase CA mount và keyring override.

## Verify

1. Checkout reviewed immutable commit; giữ previous release; dùng đúng production env-file và compose overlays; `dc config --quiet`.
2. Xác nhận một `DATABASE_URL`, `APP_ENV=production`, TLS CA/readiness; không in secret.
3. Sau rollout kiểm tra API/Admin `/ready`, `dc ps`, logs requestId/duration/query summaries; đăng nhập identity được cấp quyền và kiểm tra 8 admin routes + customer order.
4. Theo dõi P95 route/action, 4xx/5xx, pool wait/connections, CPU/RAM/OOM, auth/CSRF, payment/fulfillment health và queue age. Không chạy FULL sync/checkout/refund/delivery làm smoke test nếu chưa được duyệt.

## Rollback

Rollback khi request storm/redirect loop, 5xx/pool exhaustion, auth/data visibility regression, payment/fulfillment state bất thường hoặc readiness fail liên tục theo ngưỡng vận hành.

```bash
dc stop -t 60 worker bot
export SUMISTORE_RELEASE=PREVIOUS_REVIEWED_RELEASE
dc config --quiet
dc up -d --no-build --pull never --force-recreate api admin worker
dc ps
node deploy/smoke.mjs --base-url="http://127.0.0.1:${SUMISTORE_ADMIN_PORT_HOST}"
```

Không `down -v`, reset/seed DB, sửa migration checksum, xóa dữ liệu, đổi shared Nginx/TLS hay sửa PAID/DELIVERED/REFUNDED. Đợt này không có migration nên code/image rollback giữ nguyên DB.
