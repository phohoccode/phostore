# Xác minh hoàn tất DEPLOY FIX F03/F04/F05/F09/F10

Ngày 08/11/2026. Đây là completion audit đọc trực tiếp source/Git/image và evidence hiện có; không phải một lượt chạy lại test, build hoặc browser. [JSON đối chiếu](evidence/completion-audit.json) ghi timestamp, hash và kết quả.

## Commit và phạm vi được chứng minh

- `ff620db1acb7ab22e657f96c453596bbb33fa44e` đã sửa năm finding và commit trên `main`.
- `4d043649479c3e849b7d46e342e9fd10d5b24cf6` tiếp tục production packaging, bốn image riêng/Next standalone và VPS handoff; chứa commit sửa ở trên.
- Đã đọc toàn bộ báo cáo audit đầu vào, mười báo cáo DEPLOY FIX, source/config và negative tests liên quan. Đối chiếu **332/332 input hash** trong [manifest release](../../docs/deploy-audit/evidence/build-inputs.json) với blob tại HEAD: không lệch. Đây là release đã commit; working tree còn UI login, README và cleanup tài liệu chưa commit được bảo toàn và không thuộc nghiệm thu release.
- Bốn image cục bộ giữ nguyên immutable ID trong acceptance/security evidence. Không rebuild do source của release không đổi. Thay đổi bổ sung lần này chỉ sửa hướng dẫn tái chạy lỗi thời, thêm đối chiếu completion; không thay runtime hoặc tài chính.

## Đối chiếu từng finding

| Finding | Requirement và đường source/test đã kiểm tra | Kết quả |
|---|---|---|
| F04 | Compose safe opt-in, polling-only mode, token/callback validation, DB advisory consumer lock, durable update dedupe, registered webhook conflict, backoff and SIGTERM/drain. compose.production.yml; apps/bot/src/bot.ts; apps/bot/src/polling-lock.ts; apps/bot/src/polling-runtime.test.ts; recorded compose steps disabled-processes/enabled-runtime/restart-no-duplicate/fail-closed-config-webhook | PASS_ISOLATED |
| F03 | Per-service ENV, disabled/ready capability, real registered PURCHASE/DELIVERY/recovery handlers, encrypted ZIP ACK, leased-row fencing and ten-worker/no-double-purchase. apps/worker/src/fulfillment-runtime.ts; apps/worker/src/runner.ts; apps/worker/src/fulfillment-runtime.test.ts; apps/worker/src/deploy-runtime.test.ts; recorded test.txt and enabled-runtime | PASS_ISOLATED |
| F05 | P10 real server-only decrypt, owner one-time token/session/grant, CSRF, valid delivery ACK, current/historical keys, wrong/missing key fails closed. apps/admin/src/lib/server/customer-orders.ts; apps/admin/__tests__/p10-keyring.test.ts; packages/customer/src/order-access.ts; recorded browser 1440/390 V1/V2 and CSRF 403 | PASS_ISOLATED |
| F09 | Liveness separate from readiness, bounded schema/permission check incl 0026/0027, heartbeat/progress/lag, long job/fence/stall, outage/recovery. packages/database/src/readiness.ts; packages/database/src/readiness.test.ts; apps/worker/src/observability.ts; apps/worker/src/deploy-runtime.test.ts; recorded missing0027/bad0026/dbDown and liveness200 | PASS_ISOLATED |
| F10 | Exact-version keyring, V1/V2 dual-read/current-write, validation and session-key separation, worker recovery, rollback and isolated dump/restore; no crypto/AAD rewrite. packages/security/src/fulfillment-keyring.ts; packages/security/src/fulfillment-keyring.test.ts; apps/worker/src/deploy-runtime.test.ts; recorded isolated-db-key-restore | PASS_ISOLATED |

Các before/fix, ENV per service, operator preconditions và negative cases vẫn được lưu tại các báo cáo 01–09 trong cùng thư mục. Phạm vi bắt buộc của từng finding được chứng minh bằng source, suite và Docker/browser thực đã chạy; không chuyển thiếu provider/VPS access thành PASS production.

## Bằng chứng thực thi và kiểm lại

| Kiểm tra | Bằng chứng / kết quả |
|---|---|
| Full regression đã thực thi | [369 PASS](../../docs/deploy-audit/evidence/test.txt) =317 Node +52 Vitest,0 fail; P08/P09 ten-worker/P17D unknown/leased-row, P16 recovery, P17 refund/ownership. [commands](../../docs/deploy-audit/evidence/commands.json) có timestamp+exit0 cho `pnpm test`, `typecheck`, `lint`, `build`; [4 operator tests riêng](../../docs/deploy-audit/evidence/operator-final.txt). |
| Fresh Linux/frozen build | [No-cache bốn target](../../docs/deploy-audit/evidence/docker-clean-build-final.json), [clean-index release build](../../docs/deploy-audit/evidence/docker-staged-final-build.json); không lấy build worktree có UI chưa commit làm release proof. |
| Real Docker/Next/Fastify/browser đã thực thi | [Compose acceptance](../../docs/deploy-audit/evidence/compose-acceptance.json),08:43:13–08:45:21 UTC; actual login/session/BFF, P10 V1/V2 ZIP tại1440/390,4 downloads200, CSRF403, không page errors/overflow. API health200/ready503 khi DB mất; thiếu0027/bad0026 readiness503, recovery200; restart không thêm purchase/ZIP; restore2 ciphertext V1/V2 không đổi trạng thái tài chính. |
| Secret/image/client boundary | [Image security](../../docs/deploy-audit/evidence/image-security.json):4 images,0 configured-secret matches,0 sensitive paths/dev tools. [Client bundle](../../docs/deploy-audit/evidence/browser-bundle.json):62 assets,0 internal-origin leaks; không phải chứng nhận không có mọi loại secret/CVE. |
| Chạy lại trong completion audit | `docker compose --env-file docs/deploy-audit/evidence/compose-synthetic.env -f compose.production.yml --profile bot config --quiet`: exit0. `node deploy/inspect-images.mjs --release=deploy-local-20261108`: exit0,PASS_IMAGES cho4 services, non-root UID100, Node entrypoint và migration0027 hiện diện; filesystem probes dùng network none. |
| Giới hạn observation | Docker Compose plugin không khả dụng từ child process của node_repl (exit125); lệnh tương tự chạy qua PowerShell tool session thành công. Không coi lỗi công cụ ban đầu là app failure hay bỏ qua nó. |

Bộ đếm fixture acceptance: supplierPosts1, Telegram messages3/document1, paymentWrites0, deleteWebhook0, unexpected0; tất cả đi qua TLS adapter trên Docker internal network. Không phải supplier debit, tiền thật hay Telegram customer delivery. Completion audit không truy cập business provider/DB hoặc chạy application entrypoints. Sự cố harness sớm có thể gửi request bằng test credential không hợp lệ vẫn giữ trong [09](09_REMAINING_BLOCKERS_AND_HANDOFF.md); không khẳng định zero external attempt cho toàn lịch sử.

## Hướng dẫn hiện hành và gate còn lại

Dockerfile mới không có target `runtime`. [07_COMMANDS_AND_EVIDENCE.md](07_COMMANDS_AND_EVIDENCE.md) đã chuyển phần hướng dẫn tái chạy sang harness/bốn target hiện hành; các logs/commands cũ được giữ làm lịch sử. Vận hành theo [deploy/README_VPS.md](../../deploy/README_VPS.md); evidence packaging theo [02_TEST_EVIDENCE.md](../../docs/deploy-audit/02_TEST_EVIDENCE.md).

- **DOCKER_STACK_READY_FOR_SAFE_STAGING: GO**, trong môi trường riêng với payment/purchase disabled, polling/consent/bootstrap false và maintenance true. Bật test capability chỉ trong harness cách ly.
- **DEPLOY_TO_VPS_PUBLIC: NO_GO / ACCESS_REQUIRED**: F08 dependency security còn critical/high, A01 cần xác minh target TLS/DB/session affinity/role/migration/backup+matching keys/monitoring/soak và phê duyệt triển khai.
- **ENABLE_LIVE_SALES: NO_GO**: F01/F02 channel và owned fulfillment, F06 trusted independent refund verifier, F07 supplier lookup/no-debit/idempotency và A02 provider E2E chưa đóng. Không thay state guard để làm QA xanh.
- LIVE REFUNDED: **NO** khi factory chưa có TrustedRefundVerifier; Bot actual supplier status lookup: **NO**, chỉ local state. Actual private Telegram/ZIP và live money movement: **NOT_RUN** trong acceptance này.
- Operator provision ngoài Git, chỉ tên biến: `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_ALLOWED_ORIGINS`, `ADMIN_SESSION_ENCRYPTION_KEY_BASE64`; khi capability được duyệt thêm `TELEGRAM_BOT_TOKEN`, `BOT_CALLBACK_SECRET`, `SUMISTORE_PARTNER_API_KEY`, `FULFILLMENT_ENCRYPTION_KEY_VERSION`, `FULFILLMENT_KEYRING_FILE`/`FULFILLMENT_KEYRING_HOST_FILE` hoặc current key ENV. Cần giữ đủ historical versions trong cả live DB và backup. Tên/điều kiện đầy đủ ở [ENV contract](02_PRODUCTION_ENV_CONTRACT.md), không yêu cầu paste secret vào chat.

Không deploy/push/restart production/đổi `.env`/rotate key/re-encrypt production/migrate production trong nhiệm vụ. Root lint không bao phủ toàn UI Admin; full P17 A01–A20, real providers và24h soak không được suy PASS từ các case trên. Các thay đổi UI/README/cleanup có sẵn được giữ ngoài commit completion.
