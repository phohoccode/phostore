# Hợp đồng ENV theo service

Ngày 08/11/2026. Không thay `.env` thật. Mặc định Compose: `APP_ENV=production`, `PAYMENT_RUNTIME_MODE=disabled`, `PURCHASE_RUNTIME_MODE=disabled`, `BOT_POLLING_ENABLED=false`, `TELEGRAM_UPDATE_MODE=polling`, `SALES_MAINTENANCE=true`. `APP_ENV=test` chỉ dùng cho schema/DB Docker cô lập trong harness; không dùng để né kiểm tra database production.

Nguồn: [Compose](../../compose.production.yml), [schema ENV](../../packages/config/src/index.ts), [mẫu ENV](../../.env.production.example), [keyring override](../../deploy/compose.keyring.yml).

| Service | Required | Conditional | Optional / default và validation |
|---|---|---|---|
| API | `DATABASE_URL`, `SUPABASE_URL`, Auth Admin key `SUPABASE_SECRET_KEY` hoặc `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_ALLOWED_ORIGINS` | `BOT_CALLBACK_SECRET` khi checkout được phép; `TELEGRAM_BOT_TOKEN` cho thao tác Admin đồng bộ commands có chủ đích; bộ `PAYOS_*` khi payment live; supplier credentials + consent khi sync | `API_HOST=0.0.0.0`, `API_PORT=3001`, `READY_TIMEOUT_MS=1500` (100..10000), bootstrap mặc định false |
| Admin | `DATABASE_URL`, `ADMIN_API_ORIGIN=http://api:3001`, `ADMIN_SESSION_ENCRYPTION_KEY_BASE64`, `ADMIN_ALLOWED_ORIGINS`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | `CUSTOMER_WEB_BASE_URL` HTTPS cho P10; fulfillment current key hoặc file keyring khi tải ZIP | Session TTL 3600 (60..86400), Secure cookie true trong production. Không chuyển supplier/payOS/Bot secrets vào Admin |
| Worker | `DATABASE_URL` | `PURCHASE_RUNTIME_MODE=live` yêu cầu supplier key, read consent, `TELEGRAM_BOT_TOKEN`, fulfillment keyring đầy đủ; catalog dùng supplier key + consent | `WORKER_LEASE_SECONDS=60` (3..300), `WORKER_HEARTBEAT_SECONDS=15` (1..60, nhỏ hơn lease), supplier timeout/throttle/batch limits từ config |
| Bot | Khi bật polling: `DATABASE_URL`, `TELEGRAM_BOT_TOKEN`, `BOT_CALLBACK_SECRET` ít nhất 32 ký tự, `TELEGRAM_UPDATE_MODE=polling` | Bộ payOS khi operator cho phép payment; `CUSTOMER_WEB_BASE_URL` cho order link; `BOT_TEST_MODE` + `BOT_TEST_USER_IDS` chỉ khi test payment | Polling false mặc định. Có webhook URL hoặc chọn webhook cùng polling bị từ chối; token/mode/lock thiếu không được ready |
| nginx | Không nhận application secret | TLS ở outer proxy do Operator quản lý | Chỉ publish loopback 8080; production DNS/TLS không được task này thay đổi |

**Một `DATABASE_URL` duy nhất mỗi runtime.** `SUPABASE_URL` dành cho Auth. `LOCAL_DATABASE_URL` không được dùng. Với `APP_ENV=production`, local/container DB bị từ chối, remote DB yêu cầu TLS và kiểm chứng certificate. Harness dùng database mới, disposable volume và schema `test_<random>`; không dùng public DB của shop.

## Keyring server-only

- `FULFILLMENT_ENCRYPTION_KEY_VERSION`: version dùng cho ghi mới, mặc định `v1`, tên `[A-Za-z0-9_-]{1,64}`.
- `FULFILLMENT_ENCRYPTION_KEY_BASE64`: đường tương thích một khóa hiện tại; canonical base64 của đúng 32 bytes.
- `FULFILLMENT_KEYRING_FILE`: đường **trong container** tới JSON map version → key. Tối đa 16 version/8192 bytes. Chỉ đọc file, không ghi hoặc tự rotate. Khi vừa có file vừa có current ENV, hai giá trị cùng version phải bằng nhau.
- `FULFILLMENT_KEYRING_HOST_FILE`: đường host được đọc bởi override Compose, không phải biến app. Operator provision ngoài Git, mount read-only vào Admin và Worker. Không mount vào API/Bot/nginx.
- Không dùng `NEXT_PUBLIC_*`; không dùng chung fulfillment key với Admin session key. Thiếu version → `FULFILLMENT_PREVIOUS_KEY_REQUIRED`; sai encoding/mapping → `INVALID_ENCRYPTION_KEYRING`; không decrypt được mẫu ciphertext ở Worker startup → `FULFILLMENT_KEY_VALIDATION_FAILED`.
- P10 chọn đúng `key_version` của ciphertext; không thử tất cả khóa hoặc fallback plaintext. Lỗi key/ciphertext trả lỗi ZIP chung, không trả material hoặc đường secret file.

## Enabled / disabled không đồng nghĩa sales GO

Bot profile vẫn cần opt-in `--profile bot` và polling flag. Disabled Bot exit 0; `restart: on-failure:5` tránh lặp exit 0 vô ích. Worker disabled vẫn có process/DB health và hiển thị capability DISABLED. `PURCHASE_RUNTIME_MODE=test` ở entrypoint Worker bị từ chối với `FULFILLMENT_TEST_HARNESS_REQUIRED`: test engine phải do harness cô lập lắp đặt rõ ràng.

`LIVE_READ_ONLY_CONSENT=true` có thể bật catalog scheduler lấy lịch từ DB. Trước opt-in, kiểm tra lịch và backlog; không suy từ purchase disabled rằng mọi supplier GET đã disabled. Trong smoke an toàn giữ consent false và review lịch qua Admin trước khi bật. F01/F02/F06/F07 vẫn là blocker LIVE riêng.

## Ma tr?n ENV ???c Compose chuy?n th?c t?

R = b?t bu?c khi ph?c v?; C = ?i?u ki?n theo capability; O = optional/default. Auth key API l? m?t trong hai alternatives, trong khi Admin Compose y?u c?u SERVICE_ROLE_KEY. Gi? tr? d??i ??y ch? l? template ??c t? YAML, kh?ng ph?i .env ?? resolve. C?c gi?i h?n s? v? enum l?y t? packages/config/src/index.ts; validation b? sung ch?y ? module consumer. Secret ch? ???c chuy?n t?i service ghi ? c?t nh?n, kh?ng d?ng env_file chung.

| Bi?n | Service nh?n | M?c | Secret | Template / default | Consumer / validation |
|---|---|---|---|---|---|
| `NODE_ENV` | api, admin, worker, bot | O | Kh?ng | `production` | config schema; service entrypoint |
| `APP_ENV` | api, admin, worker, bot | O | Kh?ng | `${APP_ENV:-production}` | config schema; service entrypoint |
| `API_HOST` | api | O | Kh?ng | `0.0.0.0` | config schema; service entrypoint |
| `API_PORT` | api | O | Kh?ng | `3001` | config schema; service entrypoint |
| `DATABASE_URL` | api, admin, worker, bot | R | Kh?ng | `${DATABASE_URL:?set DATABASE_URL}` | database/pool; TLS/target guard |
| `SUPABASE_URL` | api, admin | R | Kh?ng | `${SUPABASE_URL:?set SUPABASE_URL}` | API admin-auth; Admin server/session |
| `SUPABASE_SECRET_KEY` | api | C | C? | `${SUPABASE_SECRET_KEY:-}` | API admin-auth; Admin server/session |
| `SUPABASE_SERVICE_ROLE_KEY` | api, admin | C | C? | `${SUPABASE_SERVICE_ROLE_KEY:-}` | API admin-auth; Admin server/session |
| `ADMIN_BOOTSTRAP_ENABLED` | api | O | Kh?ng | `${ADMIN_BOOTSTRAP_ENABLED:-false}` | API admin-bootstrap; disabled default |
| `ADMIN_BOOTSTRAP_EMAIL` | api | C | Kh?ng | `${ADMIN_BOOTSTRAP_EMAIL:-}` | API admin-bootstrap; disabled default |
| `ADMIN_BOOTSTRAP_PASSWORD` | api | C | C? | `${ADMIN_BOOTSTRAP_PASSWORD:-}` | API admin-bootstrap; disabled default |
| `ADMIN_BOOTSTRAP_INSTANCE_ID` | api | C | Kh?ng | `${ADMIN_BOOTSTRAP_INSTANCE_ID:-}` | API admin-bootstrap; disabled default |
| `ADMIN_BOOTSTRAP_TIMEOUT_MS` | api | O | Kh?ng | `${ADMIN_BOOTSTRAP_TIMEOUT_MS:-5000}` | API admin-bootstrap; disabled default |
| `ADMIN_AUTH_SUBJECT_ALLOWLIST` | api | O | Kh?ng | `${ADMIN_AUTH_SUBJECT_ALLOWLIST:-}` | API membership + BFF Origin/CSRF |
| `ADMIN_ALLOWED_ORIGINS` | api, admin | R | Kh?ng | `${ADMIN_ALLOWED_ORIGINS:?set ADMIN_ALLOWED_ORIGINS}` | API membership + BFF Origin/CSRF |
| `TELEGRAM_WEBHOOK_SECRET` | api | C | C? | `${TELEGRAM_WEBHOOK_SECRET:-}` | Bot index/polling; API commands/webhook; config guards |
| `LIVE_READ_ONLY_CONSENT` | api, worker | O | Kh?ng | `${LIVE_READ_ONLY_CONSENT:-false}` | catalog/runtime; supplier adapter; config bounds |
| `SUMISTORE_BASE_URL` | api, worker | O | Kh?ng | `${SUMISTORE_BASE_URL:-https://sumistore.me}` | catalog/runtime; supplier adapter; config bounds |
| `SUMISTORE_PARTNER_API_KEY` | api, worker | C | C? | `${SUMISTORE_PARTNER_API_KEY:-}` | catalog/runtime; supplier adapter; config bounds |
| `SUMISTORE_REQUEST_TIMEOUT_MS` | api, worker | O | Kh?ng | `${SUMISTORE_REQUEST_TIMEOUT_MS:-10000}` | catalog/runtime; supplier adapter; config bounds |
| `SUMISTORE_MAX_RETRIES` | api, worker | O | Kh?ng | `${SUMISTORE_MAX_RETRIES:-2}` | catalog/runtime; supplier adapter; config bounds |
| `SUMISTORE_MIN_INTERVAL_MS` | api, worker | O | Kh?ng | `${SUMISTORE_MIN_INTERVAL_MS:-600}` | catalog/runtime; supplier adapter; config bounds |
| `CATALOG_SYNC_BATCH_SIZE` | api, worker | O | Kh?ng | `${CATALOG_SYNC_BATCH_SIZE:-100}` | catalog/runtime; supplier adapter; config bounds |
| `CATALOG_SYNC_MAX_PAGES` | api, worker | O | Kh?ng | `${CATALOG_SYNC_MAX_PAGES:-100}` | catalog/runtime; supplier adapter; config bounds |
| `CATALOG_SYNC_TIMEOUT_MS` | api, worker | O | Kh?ng | `${CATALOG_SYNC_TIMEOUT_MS:-120000}` | catalog/runtime; supplier adapter; config bounds |
| `CATALOG_MAX_MISSING_BPS` | api, worker | O | Kh?ng | `${CATALOG_MAX_MISSING_BPS:-2000}` | catalog/runtime; supplier adapter; config bounds |
| `SUPPLIER_DATA_MAX_AGE_SECONDS` | api, worker | O | Kh?ng | `${SUPPLIER_DATA_MAX_AGE_SECONDS:-60}` | catalog/runtime; supplier adapter; config bounds |
| `SUPPLIER_LOW_BALANCE_THRESHOLD_VND` | api, worker | O | Kh?ng | `${SUPPLIER_LOW_BALANCE_THRESHOLD_VND:-100000}` | catalog/runtime; supplier adapter; config bounds |
| `PAYMENT_RUNTIME_MODE` | api, bot | O | Kh?ng | `${PAYMENT_RUNTIME_MODE:-disabled}` | payments runtime; payOS adapter; settings override |
| `BOT_CALLBACK_SECRET` | api, bot | C | C? | `${BOT_CALLBACK_SECRET:-}` | Bot index/polling; API commands/webhook; config guards |
| `TELEGRAM_BOT_TOKEN` | api, worker, bot | C | C? | `${TELEGRAM_BOT_TOKEN:-}` | Bot index/polling; API commands/webhook; config guards |
| `PAYOS_BASE_URL` | api, bot | O | Kh?ng | `${PAYOS_BASE_URL:-https://api-merchant.payos.vn}` | payments runtime; payOS adapter; settings override |
| `PAYOS_CLIENT_ID` | api, bot | C | C? | `${PAYOS_CLIENT_ID:-}` | payments runtime; payOS adapter; settings override |
| `PAYOS_API_KEY` | api, bot | C | C? | `${PAYOS_API_KEY:-}` | payments runtime; payOS adapter; settings override |
| `PAYOS_CHECKSUM_KEY` | api, bot | C | C? | `${PAYOS_CHECKSUM_KEY:-}` | payments runtime; payOS adapter; settings override |
| `PAYOS_WEBHOOK_URL` | api, bot | O | Kh?ng | `${PAYOS_WEBHOOK_URL:-}` | payments runtime; payOS adapter; settings override |
| `PAYMENT_RETURN_URL` | api, bot | C | Kh?ng | `${PAYMENT_RETURN_URL:-}` | payments runtime; payOS adapter; settings override |
| `PAYMENT_CANCEL_URL` | api, bot | C | Kh?ng | `${PAYMENT_CANCEL_URL:-}` | payments runtime; payOS adapter; settings override |
| `PAYOS_REQUEST_TIMEOUT_MS` | api | O | Kh?ng | `${PAYOS_REQUEST_TIMEOUT_MS:-10000}` | payments runtime; payOS adapter; settings override |
| `PAYOS_MAX_RETRIES` | api | O | Kh?ng | `${PAYOS_MAX_RETRIES:-0}` | payments runtime; payOS adapter; settings override |
| `SALES_MAINTENANCE` | api, bot | O | Kh?ng | `${SALES_MAINTENANCE:-true}` | payments runtime; payOS adapter; settings override |
| `ADMIN_API_ORIGIN` | admin | O | Kh?ng | `http://api:3001` | Admin server-only client; strict origin |
| `CUSTOMER_WEB_BASE_URL` | admin, bot | C | Kh?ng | `${CUSTOMER_WEB_BASE_URL:-}` | config schema; service entrypoint |
| `INTERNAL_API_BASE_URL` | admin | O | Kh?ng | `http://api:3001` | Admin server-only client; strict origin |
| `FULFILLMENT_ENCRYPTION_KEY_BASE64` | admin, worker | C | C? | `${FULFILLMENT_ENCRYPTION_KEY_BASE64:-}` | security/fulfillment-keyring; Worker factory; customer download |
| `FULFILLMENT_ENCRYPTION_KEY_VERSION` | admin, worker | O | Kh?ng | `${FULFILLMENT_ENCRYPTION_KEY_VERSION:-v1}` | security/fulfillment-keyring; Worker factory; customer download |
| `FULFILLMENT_KEYRING_FILE` | admin, worker | C | Kh?ng | `${FULFILLMENT_KEYRING_FILE:-}` | security/fulfillment-keyring; Worker factory; customer download |
| `ADMIN_SESSION_ENCRYPTION_KEY_BASE64` | admin | R | C? | `${ADMIN_SESSION_ENCRYPTION_KEY_BASE64:?set ADMIN_SESSION_ENCRYPTION_KEY_BASE64}` | Admin server/session; readiness |
| `ADMIN_SESSION_TTL_SECONDS` | admin | O | Kh?ng | `${ADMIN_SESSION_TTL_SECONDS:-3600}` | Admin server/session; readiness |
| `ADMIN_SESSION_COOKIE_NAME` | admin | O | Kh?ng | `${ADMIN_SESSION_COOKIE_NAME:-sumistore_admin_sid}` | Admin server/session; readiness |
| `ADMIN_SESSION_SECURE_COOKIE` | admin | O | Kh?ng | `'true'` | Admin server/session; readiness |
| `NEXT_PUBLIC_SUPABASE_URL` | admin | O | Kh?ng | `${SUPABASE_URL:?set SUPABASE_URL}` | API admin-auth; Admin server/session |
| `PURCHASE_RUNTIME_MODE` | worker | O | Kh?ng | `${PURCHASE_RUNTIME_MODE:-disabled}` | config schema; service entrypoint |
| `WORKER_LEASE_SECONDS` | worker | O | Kh?ng | `${WORKER_LEASE_SECONDS:-60}` | Worker runner/observability; config bounds |
| `WORKER_HEARTBEAT_SECONDS` | worker | O | Kh?ng | `${WORKER_HEARTBEAT_SECONDS:-15}` | Worker runner/observability; config bounds |
| `TELEGRAM_UPDATE_MODE` | bot | O | Kh?ng | `${TELEGRAM_UPDATE_MODE:-polling}` | Bot index/polling; API commands/webhook; config guards |
| `BOT_POLLING_ENABLED` | bot | O | Kh?ng | `${BOT_POLLING_ENABLED:-false}` | Bot index/polling; API commands/webhook; config guards |
| `BOT_TEST_MODE` | bot | O | Kh?ng | `${BOT_TEST_MODE:-false}` | Bot index/polling; API commands/webhook; config guards |
| `BOT_TEST_USER_IDS` | bot | C | Kh?ng | `${BOT_TEST_USER_IDS:-}` | Bot index/polling; API commands/webhook; config guards |

C?c c?u h?nh source ch?a ???c expose l?m override trong Compose (v? d? BOT_RATE_LIMIT_PER_MINUTE, BOT_CATALOG_PAGE_SIZE, MIN_GROSS_MARGIN_BPS, COST_INCREASE_HALT_BPS) ti?p t?c d?ng default trong config/consumer; kh?ng ng? ? r?ng ??t ch?ng trong env-file t? truy?n v?o m?i container. CATALOG_SYNC_INTERVAL_SECONDS kh?ng ???c d?ng ?? ??t l?ch Worker hi?n t?i: l?ch l?y DB settings. TELEGRAM_WEBHOOK_URL kh?ng ???c expose trong polling profile; registered webhook v?n ???c ph?t hi?n qua getWebhookInfo. TELEGRAM_WEBHOOK_SECRET ? API ch? gi? authenticate/reject503 cho endpoint ch?a h? tr?, kh?ng bi?n webhook th?nh consumer. PAYOS_WEBHOOK_URL kh?ng t? ??ng k? endpoint v?i provider.
