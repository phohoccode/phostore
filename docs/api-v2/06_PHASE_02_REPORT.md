# Báo cáo Phase 2 — read-only catalog, supplier và wallet

Ngày: 2026-11-20. Phase 2 bổ sung read-only trên process Nest V2; V1, consumer, migration và production routing giữ nguyên.

## Đã triển khai

- Catalog public: danh mục, danh sách và chi tiết sản phẩm dưới `/api/v2/catalog/*`.
- Supplier Admin: danh sách nguồn và freshness snapshot dưới `/api/v2/admin/suppliers`.
- Wallet Admin: snapshot số dư theo nguồn dưới `/api/v2/admin/suppliers/:supplierId/wallet`.
- Database read boundary: mọi truy vấn nghiệp vụ chạy trong transaction `REPEATABLE READ READ ONLY`, giới hạn concurrency, timeout pool và kiểm tra DB role không có quyền ghi.
- Auth boundary: Admin token được xác minh qua Supabase `/auth/v1/user`; membership được query lại mỗi request từ `admin_users` (`OWNER`/`ADMIN`, active). Không tin header role và không cache quyền.

## Tác dụng và giới hạn

V2 có thể đọc dữ liệu thật mà không cạnh tranh quyền ghi với V1. Catalog giữ đúng gate public của V1, chuẩn hóa giá VND và stock freshness, chống wildcard/search/pagination quá sâu. Wallet dùng snapshot đã lưu nên không phát sinh gọi API supplier hoặc thay đổi số dư; nguồn thứ tư được liệt kê mà không bị fallback về nguồn cũ, còn capability chưa có trả lỗi rõ ràng.

Wallet chưa hỗ trợ refresh, giao dịch, purchase hay bất kỳ mutation nào. V2 cũng chưa đọc order/checkout/payment/fulfillment. Cấu hình Supabase của V2 là allowlist riêng (`API_V2_SUPABASE_URL`, `API_V2_SUPABASE_ANON_KEY`), không tự đọc `.env` V1.

## Kiểm chứng

| Kiểm tra                       | Kết quả                                                                                                                                                                    |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V2 build/lint/typecheck        | PASS                                                                                                                                                                       |
| Typecheck workspace18 projects | PASS                                                                                                                                                                       |
| V2 unit/HTTP/DB/isolation      | 14/14 PASS                                                                                                                                                                 |
| Catalog gate ba nguồn          | Legacy SumiStore và native CanBoSo/Vuavia được kiểm tra trên PostgreSQL thật                                                                                               |
| Stock parity                   | 11 tình huống so với hàm reconcileStock V1: stale/future/empty/unknown/preflight mới/cũ                                                                                    |
| Admin auth                     | Bearer được GET Supabase xác minh; provider trong test bị intercept, membership đọc từ DB thật; revoke/inactive/SUPPORT/allowlist/timeout failure/oversize đều fail-closed |
| Wallet ba nguồn                | VND integer, thiếu snapshot, ngoại tệ/decimal, stale/error và redaction PASS                                                                                               |
| Nguồn thứ tư                   | Registry hiển thị nguồn mới; wallet chưa có adapter trả409, không fallback                                                                                                 |
| DB đọc                         | Chặn DELETE, role superuser, giới hạn concurrency; rollback rồi request sau vẫn hoạt động                                                                                  |
| V1 regression                  | Build PASS, 133/133 tests PASS                                                                                                                                             |
| V1 smoke                       | 11 GET checks PASS                                                                                                                                                         |
| V1 preservation                | 17 protected paths và toàn bộ lock graph/scripts V1 giữ nguyên so với d5c12bd                                                                                              |

PostgreSQL local ban đầu bị ngắt do Docker Desktop dừng; đã khởi động lại Docker + service postgres của compose.yml và chạy fixture isolated schema/role thành công. Lần chạy V1 đầu thiếu env test nên bị các guard `ISOLATED_TEST_REQUIRED`/`P05_FIXTURE_PRODUCTION_FORBIDDEN` chặn (113/133, rồi129/133); sau khi dùng đúng môi trường như scripts/test-isolated.mjs (`NODE_ENV=test`, `APP_ENV=test`, purchase/payment disabled), toàn bộ133 pass. Không sửa V1, bỏ test hoặc nới guard để làm test xanh.

Các lệnh chính: `pnpm test:api-v2`, `pnpm --filter @sumistore/api-v2 lint`, `pnpm typecheck`, `pnpm verify:api-v2-isolation`, `pnpm --filter @sumistore/api test` với env test nói trên, `node tests/smoke.mjs`, Docker build V2 riêng và Compose local config validation. Evidence local ignored: `.qa-artifacts/api-v2/phase02-*`; không commit credential hay logs.

## File và ranh giới thay đổi

Thêm auth guard/identity store, catalog DTO/SQL/read service/controller/module, supplier read service/controller/module và integration tests trong `apps/api-v2`. Sửa composition root, config allowlist, read-only DB boundary, safe409 error, logger redaction, test scripts và Compose/env local **của V2**. Không thêm dependency hay thay lockfile.

Tài liệu architecture/roadmap/contract/local run được cập nhật. Báo cáo Phase1 vẫn giữ làm bằng chứng lịch sử. V1/Admin UI/BFF/Bot/Worker/shared packages/migrations/production Compose/nginx không đổi; `supabase/.temp/` có sẵn được giữ nguyên và không commit.

## Điều kiện vận hành tiếp

- Cần DBA provision role SELECT riêng + RLS policy đúng schema trước staging/production; business endpoint chủ động trả503 nếu dùng role writable. Health/ready không đủ chứng minh schema/grants đã sẵn sàng. Chưa thực hiện provisioning hay migration production.
- Cấu hình auth V2 cùng Supabase project và Admin UUID allowlist của V1 nếu V1 dùng allowlist; threshold/freshness phải đặt khớp policy V1/UI khi so sánh. V2 không tự đọc config/secret supplier từ V1.
- DTO V2 là contract đọc riêng; chưa cung cấp ảnh, instructions, warranty hoặc purchase requirements của public V1. Không chuyển UI sang V2 và không tuyên bố feature parity toàn bộ.
- Vuavia snapshot cũ còn `UNVERIFIED` không tự coi là VND; dùng refresh V1 được phép để lưu snapshot mới. Không tự đổi tiền hay thực hiện refresh trong V2.
- Quyền Admin được đánh giá tại snapshot transaction của request; request mới sau revoke sẽ bị403. Không khóa hàng Admin hoặc tạo audit write trong Phase2.
- Rate limit và admission control hiện theo process/socket. Chưa benchmark tốc độ production; dùng chung PostgreSQL vẫn chia sẻ tài nguyên với V1, cần theo dõi pool/query plan khi staging.
- Không production deploy, proxy rule, mua hàng, payment, Telegram, refresh supplier hoặc consumer cutover. Dừng sau Phase2.
