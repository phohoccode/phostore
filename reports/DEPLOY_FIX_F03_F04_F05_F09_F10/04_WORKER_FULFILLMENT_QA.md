# F03 — Worker capability và fulfillment

Root cause: Compose không chuyển purchase mode/token/key, runtime đăng ký 0 fulfillment handler nhưng log chung ready. Đã map ENV, validate mode/config/key/version/schema, tách capability purchase/delivery/recovery/catalog và bổ sung health CLI. Disabled là trạng thái process có thể sống và DB healthy, không phải purchase-enabled.

## Luồng được kiểm tra

Compose → `apps/worker/dist/index.js` → `createCatalogRuntime` → `createFulfillmentRuntime` → registry PURCHASE/DELIVERY + recovery consumer → generic runner claim/lease → FulfillmentEngine CAS/dispatch → supplier HTTPS boundary → encrypted fulfillment → PRODUCT_INFO_MESSAGE + CREDENTIAL_ZIP_DOCUMENT → private ACK → DELIVERED. Registry giữ liveFulfillmentOnly/cutover/backlog fence. Không sửa migration 0026/0027, tiền hoặc customer identity để tạo PASS.

Docker acceptance có hai đơn paid: đơn V1 chuẩn bị bằng engine ở fixture cô lập, đơn V2 do **Worker entrypoint thật** mua và giao qua TLS adapters. Metrics provider chỉ có một supplier POST cho đơn V2; DB có hai fulfillment V1/V2 và các part SENT. Một đơn pending payment không được mua. Xem [JSON](evidence/compose-acceptance.json); không đồng nhất provider fixture với LIVE proof.

## Regression

- `deploy-runtime.test.ts`: configured factory, V1 delivery qua V2 current, ghi mới V2, rollback giữ ring, restart/recover không tăng posts/sends, thiếu key/wrong key và test mode không có harness bị chặn.
- Rotation giữ chống credential trùng: legacy V1 fingerprint không bị mất khi current là V2. Replay entitlement không sinh fulfillment/ZIP thứ hai, giữ dispatch ở quarantine/recovery hiện hữu.
- `fulfillment-runtime.test.ts`: signed capture, unknown/timeout/partial/error, recovery notices, missing migration/previous evidence key, private sends và unchanged P08/P16 invariants.
- `zip-delivery.test.ts`: quantities 1/2/3/5/10, mixed contents, ACK/unknown/crash/lease/commit failure; **ten-worker contention** và P17D leased-row contention chạy trong full suite. Không claim stress 100 lần nếu chỉ chạy suite một lượt cuối.
- `runner.test.ts` và catalog scheduler tests: claim/stop/restart, durable jobs, schedule coalescing và DB behavior. Phần queue financial semantics không bị đổi; chỉ thêm onProgress observation cho heartbeat.
- Docker disabled Worker có capability DISABLED và không provider writes. Enabled thiếu key trả error code; không biến fail precondition thành success. Docker restart kiểm no extra supplier POST/ZIP.

## Giới hạn

Supplier idempotency/no-debit/lookup chính thức vẫn UNVERIFIED (F07). Credential/token trong harness là test-only, isolated transports; không mở backlog, scheduler hay Worker production. Một harness sớm có fetch capture sai được ghi riêng tại [09](09_REMAINING_BLOCKERS_AND_HANDOFF.md), không dùng làm acceptance.
