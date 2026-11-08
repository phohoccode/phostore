# Commands v? b?ng ch?ng th?c thi

Ng?y 08/11/2026. Timestamp UTC d??i ??y +7 gi? = gi? Vi?t Nam. Node22.13.1, pnpm10.34.5, Windows + Docker Linux. Baseline361 tests kh?c k?t qu?369 tests sau s?a. [commands.json](evidence/commands.json) gi? m?i l??t ghi nh?n, kh?ng ch? l??t xanh.

## L??t cu?i sau s?a

| Command | B?t ??u ? k?t th?c UTC | Exit / k?t qu? | Evidence |
|---|---|---|---|
| `pnpm typecheck` | 2026-11-08T07:56:58.509Z ? 2026-11-08T07:57:12.736Z | 0 / PASS | [typecheck.txt](evidence/typecheck.txt) |
| `pnpm lint` | 2026-11-08T07:57:12.737Z ? 2026-11-08T07:57:17.079Z | 0 / PASS | [lint.txt](evidence/lint.txt) |
| `pnpm build` | 2026-11-08T07:57:17.080Z ? 2026-11-08T07:57:43.057Z | 0 / PASS | [build.txt](evidence/build.txt) |
| `pnpm test` | 2026-11-08T07:57:43.058Z ? 2026-11-08T07:59:36.540Z | 0 / 369 PASS, 0FAIL, 0SKIP | [test.txt](evidence/test.txt) |
| `docker build --target runtime --tag sumistore-deploy-fix:2026-11-08 .` | 2026-11-08T07:57:46.783Z ? 2026-11-08T08:00:27.260Z | 0 / PASS frozen-lockfile image | [log](evidence/docker-build-release.txt), [metadata](evidence/docker-build-release.json) |
| `node tests/deploy/compose-acceptance.mjs` | 2026-11-08T08:00:41.741Z ? 2026-11-08T08:02:25.253Z | 0 / PASS_ISOLATED | [JSON](evidence/compose-acceptance.json), [service logs](evidence/compose-services.txt) |
| `git diff --check` | cu?i l??t | 0 | ki?m l?i trong verify-handoff |

Image ?? ???c ki?m tra: `sha256:edb4c3ffb8a8c087818ca689bf9d0842c63c3de9b2a797e6217d68252f40f62c`; c?ng ID tr??c/sau Compose acceptance. Image ???c build t? worktree c? UI login edits c? s?n ch?a commit; kh?ng t? coi ??y l? clean-release provenance. [Image/source check](evidence/image-source-match.json) ??i chi?u c?c file runtime source/package/config thu?c task. Dockerfile/.dockerignore/Compose/secret override l? host/build inputs, kh?ng c? trong COPY /app runtime; ???c version-control theo fingerprint ri?ng.

## Ph?n b? tests

| Package | PASS |
|---|---|
| security | 5 |
| config | 10 |
| payos | 10 |
| sumistore | 27 |
| admin-server | 15 |
| database | 9 |
| catalog | 14 |
| customer | 10 |
| payments | 19 |
| fulfillment | 42 |
| bot | 54 |
| admin | 52 |
| api | 58 |
| worker | 44 |

T?ng369 = 317 Node test cases (bao g?m nested cases) +52 Vitest cases. Bao g?m P08/P09/P16/P17, P09 ten-worker, P17D leased-row contention/unknown/crash, historical-key protection v? long-job heartbeat. Kh?ng ch?y soak100 v?ng/24gi?; kh?ng suy production delivery proof t? m?t suite pass. Root lint qu?t API/Bot/Worker/packages/tests, kh?ng c? full Admin ESLint gate; Admin typecheck/test/build ?? th?c thi. Kh?ng th?m lint waiver ?? l?m xanh.

## Compose + browser th?c t?

| B??c | Quan s?t |
|---|---|
| compose-contract-safe-defaults | PASS @ 2026-11-08T08:00:42.199Z |
| disabled-processes | PASS @ 2026-11-08T08:01:06.290Z |
| enabled-runtime | PASS @ 2026-11-08T08:01:11.261Z |
| login-response | HTTP200 @ 2026-11-08T08:01:14.127Z |
| admin-real-login-bff | PASS @ 2026-11-08T08:01:14.302Z |
| p10-browser-production-build | PASS @ 2026-11-08T08:01:20.776Z |
| readiness-degradation-recovery | PASS @ 2026-11-08T08:01:42.686Z |
| restart-no-duplicate | PASS @ 2026-11-08T08:01:47.147Z |
| fail-closed-config-webhook | PASS @ 2026-11-08T08:01:49.735Z |
| isolated-db-key-restore | PASS @ 2026-11-08T08:01:53.025Z |

DB m?i + schema test_random, synthetic signed fixtures/test keys; network internal:true, external provider DNS t?i TLS adapters c?ng m?ng. Admin ch?y Next production build v? Fastify entrypoint th?t. Browser kh?ng bypass session: UI login t?i BFF r?i Supabase adapter ? I/O boundary; customer one-time redeem/grant/CSRF th?t t?i server-only/DB. Intercept browser ch? chuy?n origin HTTPS v?o local Next, kh?ng tr? component fixture.

| Width | Version | ZIP HTTP | SHA-256 | Overflow / page error |
|---|---|---|---|---|
| 1440 | v1 | 200 | `4ef4e1ecfd02646bb1af989d8740ae24305dc5bb48cffa43ff4c50924486d8ff` | false / 0 |
| 1440 | v2 | 200 | `7e72a9ee1344a3454fe1569825c497bbc295224ac7add49c35d7047be96cb37d` | false / 0 |
| 390 | v1 | 200 | `4ef4e1ecfd02646bb1af989d8740ae24305dc5bb48cffa43ff4c50924486d8ff` | false / 0 |
| 390 | v2 | 200 | `7e72a9ee1344a3454fe1569825c497bbc295224ac7add49c35d7047be96cb37d` | false / 0 |

HTTP request shapes/status theo viewport n?m trong compose-acceptance.json; redeem `{token}` v? POST download kh?ng body + CSRF. Kh?ng l?u one-time token/cookie/ZIP/plaintext entitlement/storage-state ho?c screenshots kh?ch v?o Git. Unit/server-only negatives ki?m foreign/no-grant/replayed/expired/revoked sessions, wrong/missing historical keys; c?c ownership/state/ACK guards hi?n c? ti?p t?c trong P10 regression. Kh?ng claim t?t c? negative cases ?? ?? click qua browser.

API `/health` 200 v? `/ready`503 khi DB down; missing0027/bad0026 ??u503 v? restore recovery200. Worker health fail r?i h?i ph?c. Bot/Worker restart kh?ng th?m supplier purchase/ZIP, webhook conflict kh?ng deleteWebhook. PostgreSQL dump/restore c? l?p decrypt2 ciphertext V1/V2 v? gi? nguy?n financial states. Docker teardown x?a ??ng project/volume/scratch do harness t?o; DB local shop kh?ng reset.

Counters cu?i ch? d?nh cho TLS adapters: `{"supplierPosts":1,"telegramMessages":3,"telegramDocuments":1,"updates":28,"deleteWebhook":0,"paymentWrites":0,"authLogins":1,"unexpected":0,"unexpectedRoutes":[]}`. Kh?ng di?n gi?i supplierPosts1/document1 l? giao d?ch LIVE; kh?ng c? provider egress trong Docker acceptance. [secret-scan](evidence/secret-scan.json) ki?m c?c gi? tr? secret th?t t? ENV file trong source/artifact v? local/image frontend static assets m? kh?ng in material. [verify-handoff](evidence/verify-handoff.mjs) ki?m ??10 docs, s? test, latest command exits, source-image hash v? secrets; [result](evidence/handoff-verification.json).

## C?c failure trung gian v? gi?i h?n

- commands.json gi? c?c l??t typecheck exit2, lint/build/test exit1 tr??c khi s?a xong. Log txt ???c chu?n h?a UTF-8/trailing whitespace ?? commit v? runner ghi ?? theo l??t m?i nh?t; kh?ng c? ?? raw log m?i failure c?, n?n kh?ng suy m?i l??t tr??c ??u pass. Acceptance d?ng l??t m?i nh?t sau s?a v? kh?ng che failure b?ng s? audit c?.
- L??t image c? ng?t DB l?m l? idle PG pool error ch?a handle v? process crash. ?? th?m sanitized error handlers ? API/Worker/Admin pools; image cu?i ch?ng minh alive/readiness/degrade/recovery. Bot khi m?t advisory lock v?n d?ng ?? kh?ng c? hai consumer.
- M?t source test harness s?m c? th? ?? gi? fetch g?c v? g?i supplier request b?ng test credential kh?ng h?p l?. Kh?ng c? b?ng ch?ng purchase/ti?n th?nh c?ng; kh?ng tuy?n b? zero external attempt to?n phi?n. S?a injection v? Docker isolation nh? [09](09_REMAINING_BLOCKERS_AND_HANDOFF.md). Phi?n root dev LIVE c? s?n ?? ???c d?ng; side effects c?a n? kh?ng n?m trong counter test.
- R? cu?i b? sung ch?n reuse c?ng key bytes d??i encoding hex/base64; regression ch?y l?i c? suite v? image acceptance, kh?ng ch? unit crypto.
- Security advisory F08 kh?ng ???c s?a/rerun dependency audit ?? ??ng trong scope n?y; base tags v?n mutable. Public deploy NO_GO.
- NOT_RUN / ACCESS_REQUIRED: VPS/TLS/production DB/rights/session pooler, production migration, real Telegram update/ZIP, payOS payment/refund, supplier debit/lookup proof, trusted refund evidence, production backup/PITR/restore/soak. Full Admin UI A01?A20 kh?ng thu?c task s?a5 finding n?y.

## Tái chạy với packaging hiện hành

Dockerfile tại `4d04364` đã tách `api`, `admin`, `bot`, `worker` và target `qa` dành riêng cho test; target `runtime` trong log lịch sử phía trên không còn tồn tại. Hai script `evidence/run-checks.mjs` và `evidence/verify-handoff.mjs` cạnh báo cáo này là harness lịch sử của `ff620db`, không dùng để chứng nhận packaging mới. Các command và image cũ được giữ làm evidence, không phải hướng dẫn vận hành hiện tại.

Dùng clean checkout của commit được duyệt, Docker local và DB local đã xác nhận; giữ nguyên mọi thay đổi chưa commit. [Runbook VPS](../../deploy/README_VPS.md) và [bằng chứng packaging](../../docs/deploy-audit/02_TEST_EVIDENCE.md) là đường dẫn hiện hành. Chưa có quyền chạy production hoặc mở bán từ báo cáo này.

```powershell
node tests/deploy/run-validation.mjs
docker compose --env-file docs/deploy-audit/evidence/compose-synthetic.env -f compose.production.yml --profile bot config --quiet
docker compose --env-file docs/deploy-audit/evidence/compose-synthetic.env -f compose.production.yml --profile bot build --no-cache
docker build --target qa -t sumistore-qa:deploy-local-20261108 .
node tests/deploy/compose-acceptance.mjs
node deploy/inspect-images.mjs --release=deploy-local-20261108
node tests/deploy/image-security.mjs
```

Tên release ở đây chỉ dành cho harness cục bộ, không push image `qa`. Runner hiện hành loại credential provider kế thừa, dùng DB local/schema test và tắt payment/purchase/polling/consent/bootstrap; chỉ build Next dùng NODE_ENV production. Compose acceptance tự tạo test credentials, isolated DB và TLS adapters trên internal network; không đọc `.env` thật để cấu hình provider. Các script sinh/ghi lại evidence, vì vậy lưu kết quả cũ trước một lần nghiệm thu mới. Chúng không phải read-only audit và không chạy nhằm kiểm tra cú pháp tài liệu.

Lần completion audit chỉ đối chiếu source/commit/evidence và chạy lại Compose config cùng image filesystem inspection không có network; không chạy lại suite/browser/build hay provider. Kết quả và giới hạn: [10_COMPLETION_AUDIT.md](10_COMPLETION_AUDIT.md).
