# P05 Website Fulfillment QA Results

Ngày 2026-11-14. Mọi test dưới đây chạy trên PostgreSQL cô lập/local Docker với provider intercepted/fake. Không có supplier POST, payOS live transaction hay Telegram thật.

## Commands và kết quả

| Command                                                                                                         | Kết quả     |
| --------------------------------------------------------------------------------------------------------------- | ----------- |
| `pnpm --filter @sumistore/api typecheck`                                                                        | PASS        |
| `pnpm --filter @sumistore/api exec tsx --test src/website-checkout-auth.test.ts src/customer-dashboard.test.ts` | PASS, 5/5   |
| `$env:NODE_ENV='test'; $env:PURCHASE_RUNTIME_MODE='disabled'; pnpm --filter @sumistore/fulfillment test`        | PASS, 47/47 |
| `pnpm --filter @sumistore/customer test`                                                                        | PASS, 14/14 |
| `$env:NODE_ENV='test'; $env:PURCHASE_RUNTIME_MODE='disabled'; pnpm --filter @sumistore/worker test`             | PASS, 52/52 |

API test mới chứng minh: thiếu bearer trả 401; download đúng owner trả ZIP binary với `application/zip`, `Content-Disposition`, `Cache-Control:no-store`, `nosniff`; review trả 409; order không tồn tại trả 404; body không rỗng trả 400. Existing customer dashboard test giữ IDOR 404 và filter/channel ownership.

Worker/fulfillment evidence bao phủ signed PAID gate, webhook replay dedupe, one purchase, lease/restart/concurrency, timeout/5xx UNKNOWN không POST lại, partial/duplicate/contradictory supplier payload, Unicode/multiline/JSON/bundle/quantity, AES-GCM/AAD/key rotation, ZIP validation, Telegram ACK/429/403/timeout và no-secret DTO/log.

## Security matrix

| Check                            | Evidence                                                                               | Result |
| -------------------------------- | -------------------------------------------------------------------------------------- | ------ |
| Forged `customer_id`/IDOR        | server verifier + SQL owner predicate + dashboard tests                                | PASS   |
| Unauthenticated/expired session  | Fastify customer hook                                                                  | PASS   |
| Payment gate                     | P04 signed webhook receipt required by shared engine                                   | PASS   |
| Supplier UNKNOWN/timeout         | reconciliation state, no blind POST retry tests                                        | PASS   |
| Download cache/headers           | API route test and global hooks                                                        | PASS   |
| Plaintext/key/ciphertext leakage | redacted DTO/log assertions, encrypted fulfillment tests                               | PASS   |
| Old Telegram identity            | verified identity/link + retained artifact predicate                                   | PASS   |
| CSRF                             | Next BFF enforces CSRF for browser POST; API bearer route is read-only artifact access | PASS   |
| Source URL/binary unsupported    | normalizer/ZIP rejection tests                                                         | PASS   |

## Verdict

**Isolated: CONDITIONAL GO.** Backend contract and isolated tests pass. **Production: NO-GO** until owner approves supplier live/history contract, payment/channel policy, key custody/retention/backup, and migration/readiness evidence on the real target database. Browser E2E remains pending Gemini UI integration and must use isolated fixtures.

No migration was added or applied by this P05 change. No production data was reset, migrated, purchased, delivered or exposed.
