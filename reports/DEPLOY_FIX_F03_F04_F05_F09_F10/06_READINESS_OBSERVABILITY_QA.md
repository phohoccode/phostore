# F09 — Liveness, readiness và capability

## Contract sau sửa

| Service | Liveness | Readiness / capability |
|---|---|---|
| API | `/health` 200 khi process sống, kể cả DB down | `/ready`: bounded DB check, full checked-in migration checksum manifest, selected schema, P17 columns/functions/triggers và quyền core. Mismatch/missing/DB timeout → 503 |
| Admin | Next process/login page sống | `/api/ready`: DB session/customer rights/schema, API /ready upstream, session/Auth configuration, keyring validation khi configured; no-store, không trả secret/DB target |
| Worker | Process + PID/fresh file trong container | health CLI: readiness file TTL, DB/schema, runner progress hoặc valid job heartbeat, handler capabilities, queue pending/oldest age. DISABLED không đồng nghĩa full capability. Lag >300 giây → DEGRADED; stale/fence loss/DB error → NOT_READY |
| Bot | Process không đủ chứng minh consumer | Ready file chỉ sau successful getUpdates và DB readiness. TTL 90 giây, lock/conflict/config fail không được green |

`createDatabaseReadiness` single-flight, full validation cache tối đa 5 giây; mỗi check vẫn query DB. Manifest và privilege được batch, không chạy migration/rewrite checksum. Historical 0026 checksum chỉ là allowlist cụ thể, kèm schema/guard compatibility, 0027 vẫn bắt buộc. Pool/query và outer API timeouts có giới hạn; không bận-loop hay tạo vô số check khi DB down.

Worker observer chạy độc lập mỗi heartbeat interval, ghi file atomic mode 0600. Nó chỉ gia hạn `worker_ready_until` khi runner/job lease còn tiến triển. Runner giữ nguyên claim/complete/failure financial rules và thêm progress observer. API/Worker/Admin pool idle errors được xử lý bằng mã log sanitized thay vì in nguyên PG client/secret hoặc crash không có kiểm soát. Bot lock connection loss vẫn stop consumer để consumer khác có thể tiếp quản an toàn.

## Kiểm tra thực thi

- Database regression: schema đúng ready; thiếu manifest0027, checksum0026 sai, trigger disabled không ready; historical compatibility hợp lệ ready; table lock tạo timeout bounded và recovery sau unlock.
- Worker regression: job kéo dài > lease cơ bản vẫn được heartbeat và monitor giữ ready; mất fence/stall chuyển NOT_READY; phục hồi progress trở lại ready. Pending age hơn 300 giây hiển thị DEGRADED. Disabled capability được giữ rõ.
- Admin regression: upstream 503 hoặc invalid session key không thành ready; configured DB đúng và upstream ready trả 200, ZIP disabled đúng trạng thái khi không cấp key.
- Docker: `/health` vẫn 200 trong DB outage, `/ready` 503, Worker health nonzero; khôi phục DB → ready trở lại, không repurchase/resend ZIP. Missing0027/bad0026 cũng 503 rồi recovery. Chi tiết result thực ở [JSON](evidence/compose-acceptance.json); không suy PASS từ syntax config.

Healthcheck Compose có timeout/retry/start period. `depends_on` dùng service_healthy để gating startup; không tự đổi policy thành restart vô hạn khi DB chập chờn. File health/capability là tín hiệu local, chưa có production monitoring/24h soak; Operator phải tích hợp alert/restart count/queue lag theo [08](08_DEPLOY_OPERATOR_RUNBOOK.md).
