# Kiến trúc API V2 — độc lập với V1

## Boundaries đã chốt

`apps/api-v2` là NestJS modular monolith riêng dùng FastifyAdapter, process/port/pool/logger/config/shutdown riêng. `apps/api` vẫn tồn tại nguyên vẹn. Phase1 chỉ mount HealthModule; suppliers/catalog/wallet/orders/checkout/payments/fulfillment là roadmap, chưa tạo placeholder runtime.

```text
apps/api-v2/
  src/main.ts                    bootstrap process
  src/bootstrap.ts               create/init app để test, không listen khi import
  src/app.module.ts              composition root
  src/common/config/             validate config, không log values
  src/common/database/           singleton pool, read-only readiness, shutdown
  src/common/logging/            Pino và Nest bridge; chỉ log safe fields
  src/common/filters/            error envelope thống nhất
  src/common/pipes/              validation không trả raw input
  src/modules/health/            health + ready
  test/                          unit, DB integration, V1/V2 isolation
```

## HTTP contract và security

- Global prefix cố định `api/v2`, không dùng controller versioning tạo URL khác.
- Public GET health/ready chỉ trả trạng thái và requestId. Không có Admin/customer/business endpoint.
- Non-GET/HEAD ở prefix V2 bị từ chối trước parsing/DB. Không có webhook/queue/scheduler/mutation được đăng ký.
- Không cookie auth, CORS allowlist rộng, browser session hay CSRF endpoint mới. Khi thêm Admin phải triển khai auth/membership thật; không dùng header role từ client.
- Request ID canonical UUID hoặc UUID tự sinh; log không ghi URL/query/body/headers/stack/error message thô.
- Body limit64KiB; plugin rate-limit theo socket peer, không trust X-Forwarded-For. Rate limit per-process, đủ cho health-only app nội bộ; nhiều replica/business endpoints cần policy riêng.
- Validation query health/ready strict-empty; error framework/parser/rate-limit đều normalized và không lộ nội bộ. `Cache-Control: no-store` trên mọi response.

## Config và DB

Config V2 chỉ đọc env allowlist của nó; `DATABASE_URL` dùng chung nếu cung cấp. Không parse toàn bộ config V1 hoặc tự enable feature theo cờ mua hàng/thanh toán. Không tự đọc `.env` khi import. Operator dùng env injection hoặc Node `--env-file` riêng.

Pool singleton max3 mặc định, connect/query/statement timeout hữu hạn, application_name riêng, default_transaction_read_only=on; readiness dùng transaction READ ONLY. Không migration engine mới. Không exposed generic query/SQL endpoint. Không supplier HTTP/payment/Telegram call.

SIGTERM/SIGINT -> Nest shutdown -> Fastify close -> đóng V2 pool. V1 không có reference hay dependency tới app V2.

## Deployment isolation

File Docker V2 và Compose local là additive, không sửa Dockerfile hay Compose production V1. Local binds `127.0.0.1:13002` -> V2:3002. Restart/rollback V2 bằng service riêng; tuyệt đối không `down` stack V1.

Routing dự kiến sau khi được duyệt (chưa triển khai): rule duy nhất match `/api/v2/` -> port V2; các rule còn lại giữ nguyên. Cần inventory actual VPS trước khi đưa rule vào production, test failure/rollback V2 không ảnh hưởng V1.

Không cutover consumer, không dual-write/dual-consume và không có bước xóa V1 ở bất kỳ phase nào.
