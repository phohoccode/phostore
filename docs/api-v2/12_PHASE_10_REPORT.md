# Phase 10 — Worker và operational state

Phase 10 bổ sung nền tảng worker V2 riêng, không thay thế worker V1.

## Đã triển khai

- Migration additive `apps/api-v2/sql/phase10-worker.sql`:
  - singleton lease có `fencing_token`, expiry và heartbeat;
  - job state `QUEUED/RUNNING/RETRY/SUCCEEDED/DEAD/REQUIRES_OWNER`;
  - dead-letter lưu payload/reason/attempt count;
  - reconciliation state `OPEN/IN_PROGRESS/RESOLVED/BLOCKED`.
- Worker DB role/pool riêng, không dùng `worker_jobs` V1.
- Scheduler định kỳ tạo maintenance job dedupe theo phút.
- Claim dùng `FOR UPDATE SKIP LOCKED`, lease expiry và fencing token.
- Retry exponential backoff tối đa 15 phút; vượt `max_attempts` chuyển dead-letter.
- Reconciliation chưa có provider lookup/idempotency contract được đánh dấu `BLOCKED` và job `REQUIRES_OWNER`, không tự POST.
- Metrics Admin: `GET /api/v2/admin/operations/worker/metrics`.
- Cờ mặc định:

```text
API_V2_WORKER_ENABLED=false
API_V2_WORKER_OWNER=V1
```

Khi V1 là owner, đặt `API_V2_WORKER_ENABLED=true` sẽ bị từ chối lúc parse config. Khi bật V2, cần DSN worker riêng và singleton DB owner phải chuyển sang `V2` qua migration/DBA approval.

## Kiểm thử

- Config gate V1-owner và thiếu worker DSN: PASS.
- Backoff bounded và migration table/fencing assertions: PASS.
- Full V2 suite và V1 preservation tiếp tục là gate bắt buộc trước staging.

## Chưa thực hiện

Chưa bật worker, chưa chạy migration production, chưa tạo dual-consumer, chưa gọi supplier/PayOS/Telegram thật và chưa chuyển ownership từ V1.
