# Báo cáo Phase 0 + Phase 1 — PhoStore API V2

Ngày: 2026-11-20. Baseline V1: `d5c12bd`. Dừng tại Phase1; Phase2 chưa được triển khai.

## Kết quả triển khai

- App riêng `apps/api-v2`, NestJS12.6.0 + FastifyAdapter/Fastify5.12.8, global prefix `/api/v2`, bootstrap/AppModule/HealthModule/config/logger/validation/errors/DB singleton/shutdown riêng.
- Hai route GET `/api/v2/health`, `/api/v2/ready` (HEAD tự động). Health không đọc DB. Readiness chỉ transaction READ ONLY + SELECT1; thiếu/lỗi DB trả503 generic.
- Không Admin/business route, session/cookie mutation, supplier HTTP, payment SDK/runtime, Telegram, worker, queue consumer, outbox hay scheduler trong dependency graph V2 trực tiếp. Không fake runtime.
- Logger metadata-only, canonical UUID requestId, no-store/nosniff; query strict-empty; cấm mutation trước body parsing; 64KiB body cap, socket-IP rate limit, không trust forwarded identity.
- Dockerfile V2 và Compose local riêng, port3002/host13002, rootfs readonly/non-root/caps dropped; không sửa container/runtime/proxy production V1.

## Files thêm/sửa

Thêm:

- `apps/api-v2/package.json`, `tsconfig.json`, `eslint.config.mjs`, `.env.example`, `Dockerfile`, `compose.local.yml`.
- `src/main.ts`, `bootstrap.ts`, `app.module.ts`.
- `src/common/config/config.ts`, `database/database.service.ts`, `logging/logger.ts`, `filters/http-errors.ts`, `pipes/validation.ts`, `runtime.module.ts`.
- `src/modules/health/health.controller.ts`, `health.module.ts`.
- `test/unit.test.mjs`, `http.test.mjs`, `database.test.mjs`, `isolation.test.mjs`, `verify-v1-preserved.mjs`.
- Sáu tài liệu `docs/api-v2/00_AUDIT.md` đến `05_PHASE_01_REPORT.md`.

Sửa có chủ đích: root `package.json` chỉ thêm năm script V2; `pnpm-lock.yaml` chỉ bổ sung dependency graph V2. Các entry importers/packages/snapshots V1 giữ nguyên và được test so sánh với baseline.

Không sửa: `apps/api`, Admin/UI, Worker/Bot, packages dùng chung, migration/schema, root Dockerfile, Compose production, nginx production, scripts/tests V1. `supabase/.temp/` untracked có sẵn được giữ nguyên và không commit.

## Kiểm chứng

| Kiểm tra                                  | Kết quả                                                                     |
| ----------------------------------------- | --------------------------------------------------------------------------- |
| V1 baseline build/test                    | Build PASS;133 tests PASS                                                   |
| V2 build/typecheck/lint                   | PASS                                                                        |
| V2 unit/HTTP/DB/isolation                 | 11 tests PASS, gồm PostgreSQL local và hai process độc lập                  |
| V1 bảo toàn source/deploy/shared packages | verifier PASS, so sánh17 protected paths với baseline                       |
| Lock graph V1                             | tất cả entry importers/packages/snapshots cũ không đổi                      |
| Prefix collision                          | V1 `/api/v2/health`404, V2 route200; V2 `/health`404                        |
| V1 khi V2 đóng/restart                    | kiểm thử socket và process PASS                                             |
| Read-only DB, single-flight, close pool   | kiểm thử DB local PASS; V1 default transaction vẫn writable                 |
| Secrets/log/error                         | kiểm thử credential fixtures, malformed query/requestId và config fail PASS |
| Production side effects                   | Không thực hiện                                                             |

Lệnh chính: `pnpm install --frozen-lockfile`, V1 build/test trước và sau, `pnpm --filter @sumistore/api-v2 build/typecheck/lint/test`, `verify:v1`, `docker build -f apps/api-v2/Dockerfile`, local Compose config và Docker smoke.

Nghiệm thu cuối:

- V1 sau khi thêm V2: build PASS, **133/133 tests PASS**, `node tests/smoke.mjs` PASS cho11 GET, gồm health/readiness và Admin denial.
- V2 final: **11/11 tests PASS**, lint PASS, workspace typecheck (18 projects) PASS; frozen install PASS.
- V2 route tree thực tế chỉ có `/api/v2/health` và `/api/v2/ready` (GET/HEAD). Không mount business module.
- Docker `phostore-api-v2:phase01-final` build PASS. Smoke với network `none`, non-root UID100, read-only rootfs, caps ALL dropped, no-new-privileges: health200, ready503 không DB, route V1 trên V2 trả404. Restart riêng container PASS; container test đã được xóa sau kiểm thử.
- Local Compose config hợp lệ; không có V1 `depends_on` hoặc production override.
- `pnpm audit` toàn workspace:0 advisory. Verifier xác nhận toàn bộ source/deploy V1 và mọi entry locked importer/package/snapshot cũ giữ nguyên.
- Không có baseline test failure. Có warning install `esbuild` build script bị pnpm bỏ qua từ dependency graph sẵn có; build/test đã chạy thành công, không bật script approval toàn workspace.

Logs raw nằm trong `.qa-artifacts/api-v2/` ignored, không commit secret hoặc database URL.

## Rủi ro / giới hạn

- Dùng chung DATABASE_URL tạo thêm pool tối đa3 connection. Readiness không chứng minh toàn bộ schema/permission nghiệp vụ; Phase2 cần dedicated read role và DTO policy được duyệt.
- Rate limit local theo process/socket; proxy/multiple replica cần policy riêng khi deploy. Chưa cấu hình reverse proxy.
- Nếu thêm mutation trong phase sau phải đổi read-only barrier/pool theo ownership được duyệt; hiện không có quyền chuyển nghiệp vụ từ V1.
- Baseline preservation test pin commit này cho đợt migration. Khi V1 được thay đổi có chủ ý trong công việc khác, cần review/update baseline riêng; không bỏ verifier để làm test xanh.
- Không có chứng nhận production: chưa deploy VPS, không thay nginx live, không gọi POST supplier/payOS/Telegram, không có migration mới.

## Cần duyệt tiếp

Chỉ sau khi người dùng duyệt: Phase2 read-only module cụ thể (đề xuất catalog/supplier status trước wallet). Mọi consumer cutover, Admin/business endpoint và deployment là quyết định riêng. V1 tiếp tục tồn tại; không có kế hoạch xóa V1.
