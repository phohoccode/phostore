# V1 -> NestJS V2 port checkpoint

Ngày kiểm kê: 2026-11-22  
Nhánh kiểm kê: `feature/nestjs-v2`  
Phạm vi xác minh: đọc mã nguồn, đối chiếu tĩnh với V1, build/lint/typecheck/static audit. Không chạy functional, integration hoặc E2E test.

Tài liệu này là checkpoint để tiếp tục port. `Native` dưới đây chỉ có nghĩa là đã tìm thấy đường dẫn implementation V2 độc lập và đã đối chiếu tĩnh. Chưa có xác minh runtime.

## Native đã có implementation độc lập

Các mục sau có sub-capability Native trong `docs/V1_TO_V2_PARITY_MATRIX.md`.

- Bootstrap và lifecycle API, request ID, Supabase bearer verification và customer identity resolution.
- PayOS webhook route/error contract và payment webhook inbox processing.
- Health/readiness với các nhánh `not_configured`, `available`, `unavailable`.
- Admin order detail projection và validation/error contract.
- Admin catalog product CRUD, website image validation/storage.
- Admin payment read projection và payment health policy.
- Fulfillment detail/read actions, query validation và route validation.
- Announcements error contract và public announcements.
- Admin discount CRUD, scope, revision, duplicate-code, authorization và usage projection.
- Customer profile/dashboard, customer order read, customer order action, delivery status và refund status error/projection contracts.
- Anonymous catalog traffic/cache, catalog repository/read/write, public stock classification, categories/stats/offers.
- Catalog scheduler enqueue/dedupe checks. Stale `catalog_sync_runs` recovery vẫn thiếu và không được tính hoàn tất parent row.
- Local reservation expiry, payment maintenance lookup/review, pending-link provider lookup.
- Website checkout cancellation, customer order cancellation, cancellation reservation/fence và cancellation-to-fulfillment race fence.
- Historical customer refund request và refund request eligibility.
- Admin refund action capabilities, order-resolution input/error contract và refund recovery-notice projection.
- Discount reservation lifecycle.
- Supplier polling terminal branch, balance freshness/funding gate, supplier sales control và supplier read input/error contract.
- Telegram stale checkout recovery, quantity stock/error recovery, payment handoff và payment callback recovery.
- Native customer artifact download.
- Admin membership/owner gate và admin settings error contract.

Mỗi mục trên vẫn giữ trạng thái parent `Partial` nếu còn nhánh lịch sử, provider, auth/session, ownership hoặc production cutover chưa được port đầy đủ.

## Partial còn thiếu, theo nhánh xử lý

- HTTP boundary còn thiếu envelope/status/hook ordering chính xác cho body limit, headers và rate limit. Admin session/bootstrap, customer OAuth/session/BFF và CSRF/origin/cookie contract chưa độc lập.
- Admin read còn thiếu DTO tổng hợp overview/settings đầy đủ và route-error parity ngoài các subrow đã đóng. Admin catalog còn supplier projection và provider-consent sync. Admin payment còn historical merchant reconciliation và provider-owned health signals.
- Admin fulfillment còn historical queue reconciliation, timeline/action reason đầy đủ và manual-review transitions cho queue lịch sử.
- Checkout còn live creation gate, supplier purchase input branches, historical status reconciliation và website/payment handoff đầy đủ.
- Payment còn historical cancellation mutation, provider recovery/reconciliation và merchant-history reconciliation. Không được thêm wrapper để ghi các bảng V1 bị khóa ownership.
- Refund còn external bank-feed ingestion, historical V1 verification DTO parity và provider-backed refund/cancellation callback.
- Supplier còn provider-specific schema/reconciliation của CanBoSo và Vuavia. CanBoSo variant price verification hiện phải trả `CANBOSO_VARIANT_PRICE_UNVERIFIED`. Vuavia full schema/status/reconciliation và ambiguous POST recovery chưa đóng.
- Fulfillment còn historical purchase/delivery queue states, unsupported legacy delivery jobs, artifact/keyring/ZIP failure branches và operator reconciliation.
- Telegram còn command audit, persistent navigation/screen parity, full cart-invalid-input parity, historical order action routing, persistent delivery queue, provider-backed refund/cancellation callbacks và production polling/ownership handoff.
- Worker còn full lease transitions, stale-run recovery, queue lag/error metrics, ownership/canary/rollback và operator reconciliation.
- Auth/security/database còn admin BFF lifecycle, OAuth/session lifecycle, complete route permission matrix, audit parity, full schema 0001-0067, RLS/grants/triggers/constraints và deployment ownership.

## Git diff trong checkpoint

- Business implementation thực tế tập trung ở `apps/api-v2/src/**` và các domain package `packages/*/src/**`. Hiện có 119 path thay đổi trong nhóm này, gồm cả file xóa runtime/compatibility cũ.
- SQL additive migration nằm ở `apps/api-v2/sql/phase05-checkout.sql` và `phase11` đến `phase29`. Các file này mới được ghi vào repository, chưa chạy production.
- Compatibility/runtime diff gồm `apps/api-v2/src/common/runtime.module.ts` và các file `native-domain`/`legacy-parity` bị xóa. Đây là wiring hoặc dọn facade, không tự tạo thành business parity.
- Tài liệu và báo cáo gồm `docs/V1_TO_V2_PARITY_MATRIX.md`, `docs/V2_INDEPENDENT_ARCHITECTURE.md`, `docs/api-v2/*` và `audit-balance.md`.
- Config/build/test diff gồm `.env.example`, Docker/compose, package manifests, lockfile, tsconfig và `apps/api-v2/test/http.test.mjs`.

## Kiểm tra và giới hạn

- Chỉ chấp nhận build, lint, typecheck, dependency/static audit và `git diff --check`.
- Kết quả checkpoint này: `pnpm --filter @sumistore/api-v2 build` PASS, `pnpm --filter @sumistore/api-v2 lint` PASS, `pnpm run typecheck` PASS, `node scripts/audit-v2-legacy-dependencies.mjs` PASS và `git diff --check` PASS.
- Không chạy functional/integration/E2E test, migration production, live payment, supplier purchase, ownership handoff hoặc thao tác dữ liệu production.
- Không đánh dấu parent capability `Native Complete` khi còn bất kỳ nhánh Partial ở trên.

## Tiếp tục port

Ưu tiên đóng từng Partial có thể tách độc lập, bắt đầu từ route-specific error/DTO branches hoặc Telegram cart-invalid branches có thể đối chiếu tĩnh mà không cần provider hay production ownership. Sau mỗi slice phải cập nhật matrix bằng đường dẫn implementation cụ thể và ghi rõ static-only verification.
