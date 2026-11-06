# QA P09

2026-11-07. PostgreSQL local port 54329, mỗi suite tự tạo schema test_<UUID>, chạy toàn bộ migrations và tự dọn schema. Không migrate database runtime. Supplier/Telegram/payOS HTTP đều intercepted, dummy keys, không production credentials. Không chạy giao dịch thật.

Các lệnh PowerShell từ repo root:

```powershell
$env:TEST_DATABASE_URL='postgresql://sumistore:sumistore_dev_only@127.0.0.1:54329/sumistore'
$env:NODE_ENV='test'
$env:PURCHASE_RUNTIME_MODE='disabled'
pnpm typecheck
pnpm lint
pnpm build
pnpm -r --no-bail --if-present test
pnpm --filter @sumistore/fulfillment --filter @sumistore/worker --filter @sumistore/api test
python tests/p09-zip-reader.py
pnpm audit --prod --json
git diff --check
```

| Kiểm tra | Kết quả | Bằng chứng |
|---|---|---|
| Workspace typecheck | PASS | .qa-p09-typecheck.log |
| Workspace lint | PASS | .qa-p09-lint.log |
| Workspace build | PASS | .qa-p09-build.log, gồm Admin Next build |
| Full regression | PASS 273/273 | .qa-p09-tests.log; trước tối ưu chỉ dựng ZIP lúc document và thêm 1 test packaging-invalid |
| Final impacted suites | PASS 93/93 | .qa-p09-final-targeted.log: fulfillment 20, API 36, worker 37; sau tối ưu và test bổ sung |
| Các suite khác | PASS | security 3, config 9, admin-server 11, payos 10, database 8, supplier 24, catalog 13, admin 43, customer 9, payments 18, bot 33 |
| Signed PAID, duplicate webhook, qty 1/2/3/5/10 | PASS | Worker ZIP suite xác nhận 1 POST/order, N exact files, cipher không plaintext, hai kind/ACKs và DELIVERED |
| JSON/TXT/key/account hỗn hợp + unicode | PASS | unzipSync exact bytes, CRLF, JSON keys/value; Vietnamese unit fixture |
| Metadata và cutover | PASS | Snapshot không sửa được, catalog edit không đổi info; recreate pre-0020 schema với SENT/unknown/active orders rồi migrate, giữ P08/parts/IDs, đơn mới ZIP |
| Validation | PASS | Thiếu/trùng/count >100/control/lone surrogate/entry >64 KiB/path traversal bị từ chối; 100 x 64 KiB vẫn ZIP <8 MiB; transport từ chối >8 MiB trước HTTP |
| Packaging failure | PASS | Encrypted evidence, RECONCILING/DELIVERY_PACKAGING_INVALID, zero outbox/Telegram, 1 POST |
| 429/403/400 | PASS | Info SENT, ZIP known non-send: chỉ retry ZIP, không repurchase; info fail chặn ZIP |
| Timeout/ACK sai/lease/DB commit | PASS | ZIP timeout, ID=0, chat sai, lost lease, simulated ACK commit failure → DELIVERY_UNCERTAIN; owner retry bị từ chối |
| Race/restart | PASS | 10 worker, dispatch CAS; restart giữa info và ZIP; không DELIVERED sớm |
| P08/P05/API regression | PASS | Legacy worker 27 tests vẫn chạy P08; P05 isolated, admin owner-only và redacted DTO giữ nguyên |
| Independent ZIP reader | PASS | python tests/p09-zip-reader.py dùng Python zipfile, CRC hợp lệ, README + 2 dummy files, exact TXT/JSON, STORE; không ghi archive ra disk |
| Dependency audit | FAIL toàn workspace, thư viện ZIP sạch | fflate nâng 0.8.2 → 0.8.3 để vá GHSA-px8p-9vwx-vf98. Audit cuối còn 30 advisories: low 2/moderate 13/high 12/critical 3 ở next/postcss/zod; không sửa unrelated dependencies |
| Diff whitespace | PASS | git diff --check |
| Live paid purchase/Telegram | NOT_RUN | Không có phê duyệt riêng; LIVE_NOT_VERIFIED |

ZIP mẫu kiểm tra có README.txt, account_01.txt='DUMMY_ONLY_1', account_02.json với token DUMMY_ONLY_2. Đây là fixture hoàn toàn giả; script truyền base64 qua pipe trong memory để reader Python xác minh. Không xuất credential thật. Transport live không log response vì Telegram có thể echo text.

Không có lỗi test ngoài phạm vi trong lần chạy này; regression payment maintenance từng được báo P08 hiện PASS 18/18, source guard không bị thay đổi trong P09. Audit dependency tồn đọng là giới hạn còn lại. Không tuyên bố đã kiểm chứng tải Telegram thật, DB outage thật hoặc mọi loại payload supplier ngoài contract P08; các lỗi side-effect được fault-inject trong isolated harness.
