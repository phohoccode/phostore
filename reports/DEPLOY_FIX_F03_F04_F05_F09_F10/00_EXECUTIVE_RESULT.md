# K?t qu? s?a deploy F03/F04/F05/F09/F10

> Cập nhật xác minh hoàn tất: phần sửa đã commit trên `main` tại `ff620db`; packaging hiện hành được tiếp tục ở `4d04364`. Đối chiếu trực tiếp 332 hash đầu vào release và 4 image ID đều khớp; không dùng thay đổi UI chưa commit làm bằng chứng release. Xem [completion audit](10_COMPLETION_AUDIT.md). Các số liệu bên dưới là lịch sử lượt sửa đầu tiên. Public VPS và LIVE sales vẫn NO_GO.

Ng?y 08/11/2026; baseline main `7946cc2`. **PASS_ISOLATED** cho n?m finding trong ph?m vi source, regression v? Docker production entrypoint tr?n DB/schema disposable. **DOCKER_STACK_READY_FOR_SAFE_STAGING = GO** v?i payment/purchase disabled, polling false, maintenance true v? supplier consent false. **DEPLOY_TO_VPS_PUBLIC = NO_GO**: F08 ch?a ??ng v? A01 c?n ACCESS_REQUIRED. **ENABLE_LIVE_SALES / LIVE_SALES_READY = NO_GO**: F01/F02/F06/F07/A02 c?n ch?n.

| Finding | Before | Fix th?c t? | B?ng ch?ng ki?m th? | After / verdict |
|---|---|---|---|---|
| F04 | Compose ?p polling false; kh?ng c? consumer h?u d?ng | Polling V1 opt-in, ki?m webhook conflict, advisory session lock, persisted update dedupe, drain tr??c release, health sau getUpdates | polling-runtime + P03; Docker real Bot entrypoint /start + callback, restart v? conflict | PASS_ISOLATED; kh?ng ch?ng nh?n Telegram LIVE online |
| F03 | Worker thi?u mode/token/key, handlers=0 nh?ng log ready chung | Map ENV, ki?m capability/config, key inventory, independent heartbeat + health CLI | factory regression, P08/P09/P16/P17, ten-worker, Docker purchase?encrypted ZIP ACK qua adapters | PASS_ISOLATED; enabled ch? sau operator review/backlog/provider gates |
| F05 | Admin container thi?u key; ZIP ch? ??c current version | Server-only exact-version keyring, Compose mount, gi? ownership/session/grant/CSRF/private ACK | P10 server-only negatives; browser 1440/390 t?i ZIP V1/V2 b?ng production Next/container | PASS_ISOLATED; missing/wrong key v?n fail-closed |
| F09 | Liveness b? d?ng l?m rollout readiness; Worker kh?ng health | DB/schema/permission manifest check, API/Admin readiness, Worker progress/lag/TTL, sanitized idle pool error handlers | thi?u0027/bad0026/timeout/DB outage + recovery; long-job/fence/stall tests | PASS_ISOLATED; production alert/soak c?n A01 |
| F10 | Runtime ch? c?p current key, d? li?u c? ch?n startup | Shared versioned key loader, dual-read, current-write, retained-key duplicate-entitlement protection | V1/V2/current rollback, missing/wrong/AAD, Worker recovery, PostgreSQL dump/restore | PASS_ISOLATED; ch?a rotate/re-encrypt/retire key production |

## Ki?m th? ?? th?c thi

- `pnpm test`: **369 PASS, 0 FAIL, 0 SKIP** trong l??t cu?i; g?m 317 Node test cases v? 52 Vitest cases. Kh?ng d?ng s? 361 c?a audit c? l?m s? m?i.
- `pnpm typecheck`, `pnpm lint`, `pnpm build`: exit 0. Lint root kh?ng bao ph? to?n b? Admin, xem [07](07_COMMANDS_AND_EVIDENCE.md).
- Docker build frozen-lockfile v? production Compose acceptance: k?t qu?/tag/digest/timestamps xem [commands](07_COMMANDS_AND_EVIDENCE.md) v? [JSON](evidence/compose-acceptance.json). Kh?ng ch? ki?m YAML.
- Browser th?c s? ch?y **YES**: actual Admin login ? BFF orders 200; P10 one-time redeem ? detail/reload ? POST ZIP 200 cho V1 v? V2 t?i 1440px v? 390px. 4 ZIP downloads, c?ng checksum m?i version qua hai viewport, kh?ng page error/overflow quan s?t; CSRF thi?u tr?403. Kh?ng claim to?n b? Admin buttons/filters ?? ki?m th? trong task n?y.
- API m?t DB: health200, ready503; schema sai503; DB/schema h?i ph?c ready200. Worker health nonzero trong outage v? h?i ph?c; Bot/Worker restart kh?ng t?ng purchase/ZIP writes.
- Docker provider I/O ??u t?i TLS adapters tr?n network internal: m?t supplier POST, ba Telegram messages v? m?t document; paymentWrites0, deleteWebhook0, unexpected0. **Kh?ng ph?i real supplier/Telegram delivery proof.**

## Ranh gi?i an to?n v? release

Kh?ng thay .env th?t, historical migration, production DB/DNS/nginx/webhook, kh?ng push/deploy hay rotate key th?t. Kh?ng bypass verifier/refund/unknown/ACK/payment ownership gates. LIVE REFUNDED v?n **NO** khi ch?a c? TrustedRefundVerifier; Bot supplier lookup th?c v?n **NO**, local state only. Customer refund request kh?c ti?n ?? ho?n.

Kh?ng th? tuy?n b? zero external attempt cho to?n phi?n: m?t harness s?m c? th? ?? gi? fetch g?c v? g?i supplier b?ng **test credential kh?ng h?p l?**; kh?ng c? real secret v? kh?ng c? b?ng ch?ng purchase/money movement th?nh c?ng. ?? s?a injection v? d?ng m?ng Docker internal cho acceptance. Phi?n dev LIVE c? s?n ?? ???c d?ng ?? tr?nh hot reload I/O; side effects c?a phi?n ?? kh?ng ???c ch?ng nh?n b?ng b? ??m test. Chi ti?t [09](09_REMAINING_BLOCKERS_AND_HANDOFF.md).

Ba file login UI c? s?n c?a agent kh?c ???c gi? ngo?i commit backend; image/browser ? worktree hi?n t?i c? c?c thay ??i ?y. C?n clean release build sau khi UI ???c ch?t, kh?ng d?ng digest n?y l?m b?ng ch?ng clean checkout c?a commit backend. Kh?ng redesign giao di?n. [01](01_FILES_CHANGED_AND_RATIONALE.md) ghi danh s?ch source; [08](08_DEPLOY_OPERATOR_RUNBOOK.md) ghi c?c b??c operator ch?a th?c thi.
