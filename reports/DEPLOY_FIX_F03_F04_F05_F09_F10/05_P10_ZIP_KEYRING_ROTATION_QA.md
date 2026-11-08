# F05/F10 — P10 ZIP và vòng đời khóa

Root cause: Admin Compose thiếu key và server download chỉ hỗ trợ current version; Worker factory từ chối mọi historical version thay vì cấp keyring. Đã dùng loader server-only chung trong `packages/security/src/fulfillment-keyring.ts`, mount/config riêng cho Worker/Admin và giữ đường ENV single-key tương thích.

## Dữ liệu và quyền không đổi

Bot order link → fragment one-time token → customer session/CSRF → redeem → owner/order grant → detail → POST download → authorized DELIVERED + ZIP_V1 + all private ACK parts SENT → đúng key_version/AAD → ZIP. Không gửi entitlement plaintext vào browser DTO; chỉ trả document ở response download được phép. Amount/status vẫn từ snapshot server.

Thuật toán vẫn AES-256-GCM, nonce 12 bytes, tag 16 bytes và AAD `['sumistore-fulfillment-v1',version,orderId:owner]`. Không đổi ciphertext format, không thử keys hàng loạt, không lấy khóa từ frontend. `fulfillmentKey` dùng own-property exact version; thiếu/wrong/corrupt → fail-closed.

## Bằng chứng

| Nhóm | Kiểm tra thực tế | Nguồn |
|---|---|---|
| Keyring | V1/V2 roundtrip, encrypt current V2, reload/rollback current V1 giữ ring, wrong key/version/AAD, malformed config, session-key reuse (cả cùng bytes ở base64/hex), missing file/version | `packages/security/src/fulfillment-keyring.test.ts`, AES tests hiện có |
| Worker | Startup inventory required versions, decrypt một sample/version/source, V1 recovery/delivery qua current V2; new V2; no-repeat sau restart; missing/wrong historical key | `apps/worker/src/deploy-runtime.test.ts` |
| Duplicate entitlement | Retained-key HMAC lookup/insert giữ protection của dữ liệu V1 legacy sau rotation | Cùng test Worker; không thay supplier dispatch/retry state machine |
| P10 server-only | NextRequest → CSRF/redeem/session/real isolated PostgreSQL → ZIP; foreign order/không grant, replay link, bad CSRF, revoked/expired session và missing/wrong key đều bị chặn | `apps/admin/__tests__/p10-keyring.test.ts` |
| Browser | Built Next trong Linux container; one-time link → UI → redeem → detail → reload → tải ZIP V1/V2 ở 1440 và 390; capture HTTP/checksum, không bypass auth UI | [compose evidence](evidence/compose-acceptance.json) |
| Restore | Database dump/restore + test keyring V1/V2 ở DB disposable; decrypt và so sánh financial states không đổi | Bước `isolated-db-key-restore` trong JSON khi PASS |

P10 errors không lộ raw key/material/path; guard ownership/redeem/expiry/revocation và private ACK không bị nới. Historical key missing trong download trả ZIP_UNAVAILABLE 409, không phải success. Service/config unavailable có thể 503; không đưa lỗi kỹ thuật chi tiết vào UI.

## Rotation/restore production chưa được chứng minh

Startup sample không thay việc kiểm tra toàn bộ backup/entitlement trong restore rehearsal production. Giữ V1/V2 ở tất cả Worker/Admin trước đổi current, drain worker cũ, giữ keys cho DB backup cũ. Re-encryption/retirement phải approval riêng; task không đổi key thật, không re-encrypt shared/prod DB. Quy trình chi tiết ở [runbook](08_DEPLOY_OPERATOR_RUNBOOK.md).
