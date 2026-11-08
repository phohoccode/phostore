# Runbook bàn giao — không đã deploy

Task chỉ chạy cục bộ và Docker test. Không VPS deployment, migration production, đổi secret thật, đăng ký webhook hoặc bật sales. Các bước tác động production dưới đây cần Operator phê duyệt riêng.

## Preflight

1. Xử lý F08 security trước public exposure; chốt review/release commit và image digest. Ba file UI login có sẵn được giữ ngoài commit của task, nên artifact build trên worktree hiện tại phải được phân biệt với clean checkout của release. Chốt công việc UI của agent khác trước rollout cuối.
2. Xác nhận VPS resources, firewall, TLS, DNS, Auth origin/redirect, timezone và DB target bằng bằng chứng thật. Task này chưa có quyền/access đó. Không dùng root `pnpm dev` trên VPS.
3. Cấp một `DATABASE_URL` production TLS; đối chiếu schema/migration manifest read-only tới 0027 và các quyền. Không đổi checksum 0026/0027. Historical checksum 0026 chỉ chấp nhận giá trị đã được migration runner công nhận, cùng guard/schema compatibility.
4. Backup DB + secret keyring độc lập, retention và restore rehearsal trước rollout. Rollback code không rollback database. Nếu thiếu migration, lập kế hoạch forward-only riêng; không tự chạy migration từ container startup.
5. Provision các tên biến theo [02](02_PRODUCTION_ENV_CONTRACT.md), secret nằm ngoài repo. Mẫu `.env.production.example` chỉ là placeholder. Nếu dùng file keyring, xác minh UID container đọc được nhưng quyền host hạn chế, read-only mount và không đưa file vào context/image. Không chạy `docker compose config` đầy đủ ra terminal/log vì có thể in secret; dùng `config --quiet`.

## Khởi động an toàn

```powershell
# Ví dụ, đường dẫn là placeholder tới secret store của Operator.
docker compose --env-file <secure-env-file> -f compose.production.yml config --quiet
docker compose --env-file <secure-env-file> -f compose.production.yml -f deploy/compose.keyring.yml config --quiet
```

Giữ payment/purchase disabled, polling false, maintenance true và supplier consent false. API trước, chờ `/ready` 200; Admin tiếp theo, chờ `/api/ready`; Worker rồi kiểm health CLI và capability DISABLED. nginx chỉ tiếp nhận sau Admin healthy. API `/health` 200 đơn thuần không đủ rollout. Docker health không tự restart một container chỉ vì unhealthy; `depends_on` là gating khởi động, không thay monitoring vận hành.

Admin production start trực tiếp `node node_modules/next/dist/bin/next start -p 3000` trong `/app/apps/admin`, không cần Corepack tải package manager lúc startup. BFF chỉ chấp nhận HTTP nội bộ `http://api:3001` ngoài các loopback hiện có; host/port/path/credentials khác vẫn bị từ chối. Outer public traffic phải HTTPS.

Sau smoke, Operator quyết định có bật **consumer Bot** hay không. Polling cần đúng một replica, token và callback secret hợp lệ, không có Telegram webhook đã đăng ký. Bot dùng advisory session lock theo token, vì vậy DB connection phải hỗ trợ session affinity; không dùng transaction pooler cho Bot polling lock. Nếu có webhook, startup trả `TELEGRAM_WEBHOOK_CONFLICT`, không tự deleteWebhook. Muốn đổi chế độ remote cần approval riêng. Thay menu commands qua thao tác Admin explicit có audit, không qua startup Bot.

Trước bật Worker fulfillment: review backlog/cutover và DB-backed catalog schedule, provision keyring đủ version, giữ financial LIVE gates riêng. Opt-in không thuộc nhiệm vụ này. Không bật mua bán chỉ để health xanh. Supplier GET consent có thể kích hoạt scheduler độc lập; tránh bật khi chưa duyệt lịch.

## Monitoring và shutdown

- API: `/health` liveness; `/ready` DB/schema/permission readiness. Admin: `/api/ready` DB session/customer, API upstream, session/Auth configuration và validation keyring nếu configured. Không trả secrets/DB target.
- Worker: `node apps/worker/dist/health.js` xuất JSON đã hạn chế field: ready, capability, pending và oldest age. DISABLED có thể healthy về process, không phải purchase-ready. Queue >300 giây hiển thị DEGRADED để alert; không tự mua/gửi lại. Stale heartbeat, mất lease hoặc DB/schema lỗi → NOT_READY.
- Bot: `node apps/bot/dist/health.js` chỉ ready sau successful getUpdates + DB check. File TTL 90 giây, không đoán online từ PID đơn thuần. Nhiều lần polling failure có backoff rồi exit lỗi; 401/403/409 fail rõ ràng, retry startup bị giới hạn.
- Thu thập sanitized logs, restart count, heartbeat, queue lag/unknown, pool saturation, lease contention, TLS expiry và disk/DB capacity. Không log token, session, ciphertext hay ZIP.
- SIGTERM: Bot abort long poll, chờ update đang xử lý rồi release lock. Worker dừng runner/scheduler, drain và ghi STOPPED. Compose grace 60 giây cho Bot/Worker; kiểm tra timeout provider/job thực tế trước tăng concurrency.
- Khi DB down, giữ liveness API, readiness 503 và Worker not-ready; phục hồi bounded, không thay financial state thủ công hoặc replay supplier POST/ZIP không rõ ACK.

## Rotate → rollback → restore

1. Inventory version read-only trong `fulfillments.key_version` và `purchase_attempts.evidence_key_version`; không đọc/in plaintext. Giữ các khóa còn có dữ liệu tham chiếu, kể cả bản backup cũ.
2. Backup keyring và DB bằng kênh hạn chế quyền riêng. Provision V1+V2 cho toàn bộ Worker/Admin; kiểm tra file/encoding và giải mã thử trong staging. Không ghi key vào Git, YAML, chat hay CLI argument.
3. Drain/stop các worker cũ, rollout cùng keyring đầy đủ trước đổi current sang V2. Ciphertext/AAD/nonce format giữ nguyên. Ghi mới dùng V2, đọc cũ theo V1. Fingerprint entitlement được kiểm tra/ghi theo các khóa giữ lại để rotation không xóa khả năng phát hiện trùng.
4. Chạy P10 historical/current, worker recovery, checksum ZIP và no-repeat checks. Không xóa V1 sau khi chỉ test V2 thành công.
5. Rollback current V1 vẫn phải giữ V2 nếu DB đã có ciphertext V2. Restore DB snapshot phải khôi phục keyring tương ứng và kiểm tra mọi version cần dùng. Đợt này chỉ rehearsal bằng test keys trong schema/container cô lập, chưa chứng minh backup/PITR/restore production.
6. Re-encrypt dữ liệu cũ hoặc loại bỏ key là dự án được duyệt riêng, không có trong task này. Thiếu key → dừng và khôi phục đúng material; không đánh dấu DELIVERED/REFUNDED hoặc bỏ guard để vượt gate.

## Acceptance LIVE riêng

Chỉ sau F01/F02/F06/F07/F08 và A01/A02 được giải quyết độc lập: lập canary có approval cho từng payment, supplier purchase, private ZIP và refund evidence. Docker/test PASS không cho phép bật sales. Không có canary LIVE nào được thực hiện trong nhiệm vụ này.
