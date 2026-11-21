# Kiến trúc đích NestJS V2 độc lập

Tài liệu này là thiết kế sau bước kiểm kê trong [V1_TO_V2_PARITY_MATRIX.md](./V1_TO_V2_PARITY_MATRIX.md). Mục tiêu là để NestJS V2 sở hữu domain, transaction, side effect và lifecycle của chính nó. `LegacyRuntimeModule` chỉ là cầu chuyển tiếp, không phải composition root đích.

## Nguyên tắc

1. Controller chỉ nhận request, chạy validation/authorization và gọi application service.
2. Application service điều phối use case; domain service giữ policy/state machine; repository giữ SQL/transaction.
3. Provider ngoài hệ thống đi qua port (`PaymentProvider`, `SupplierAdapter`, `TelegramTransport`, `ArtifactStorage`). Không import bootstrap V1 hoặc `create*Runtime` từ app V1.
4. Mọi mutation side effect có idempotency key, revision/CAS, audit event và reconciliation record tương ứng.
5. Worker, HTTP và Telegram dùng cùng application services; không gọi lẫn nhau qua runtime singleton.
6. Database schema/migration là nguồn contract duy nhất. V2 chỉ thêm migration additive khi thật sự cần, không tạo bảng song song cho cùng aggregate.
7. Ownership được kiểm tra ở application boundary và database lease; mặc định V1 owner vẫn fail-closed.

## Native V2 module map

| Bounded context           | Module đích                                   | Thành phần phải sở hữu                                                                                         |
| ------------------------- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Identity/security         | `modules/identity`, `common/auth`             | Supabase verification, admin/customer membership, owner gate, session, CSRF/origin, audit actor                |
| Catalog/pricing           | `modules/catalog`                             | public/admin projection, categories, cost/sale price, image, approval, sync orchestration, supplier projection |
| Supplier                  | `modules/suppliers`                           | registry, capability, SumiStore/CanBoSo/Vuavia adapters, balance, sales control, sync, funding gate            |
| Checkout                  | `modules/checkout`                            | quote, stock hold, discount reservation, purchase inputs, idempotency, order snapshot                          |
| Payment                   | `modules/payments`                            | intent state machine, PayOS port, webhook inbox, expiration, cancellation, reconciliation, notification outbox |
| Refund/order resolution   | `modules/refunds`, `modules/order-resolution` | request, review, CAS transition, evidence, ledger, provider/manual refund, supplier conflict                   |
| Fulfillment               | `modules/fulfillment`                         | eligibility, purchase, evidence, settlement, delivery, artifact, retry, customer access                        |
| Telegram                  | `modules/telegram`                            | webhook/polling adapter, update claim, command/callback handlers, navigation, payment/delivery ACK             |
| Worker                    | `modules/worker`                              | lease/fencing, job queue, scheduler, retry/dead-letter, recovery consumers, metrics                            |
| Admin/customer/public BFF | `modules/*/controllers`                       | V1 route contracts over native services, error mapping and permission checks                                   |

## Extraction rules from V1

- `apps/api/src/index.ts` and `server.ts` are composition references only; business behavior moves to providers/services.
- `apps/bot/src/index.ts` and `bot.ts` are transport references; handlers become `TelegramUpdateApplicationService` dependencies.
- `apps/worker/src/index.ts` and `runner.ts` are lifecycle references; jobs become Nest worker processors.
- `packages/catalog`, `payments`, `customer`, `fulfillment`, `sumistore`, `security` can remain shared only after they are runtime-neutral: no process-global bootstrap, no V1 app imports, explicit ports, and contract tests at package boundaries.
- Copied files under `modules/legacy-compat` must be moved into their native bounded context or deleted after the native implementation is wired.

## Dependency order

### A. Foundation

- Define V2 domain IDs, error codes, actor context, transaction runner, outbox/audit event interfaces.
- Make repositories injectable and bind them to the V2 pool/write roles.
- Add a provider registry that does not import `LegacyRuntimeModule`.

### B. Catalog and supplier

- Port catalog projection/read/write and supplier projection first because checkout/payment snapshots depend on them.
- Port each supplier adapter behind the native registry; preserve supplier-specific schemas and fail-closed capability checks.
- Port sync/balance/sales-control with durable run state and ownership gates.

### C. Checkout/payment/refund

- Port checkout transaction and stock reservation.
- Port payment state machine and provider ports.
- Port refund/order-resolution transaction and reconciliation before enabling any mutation route.

### D. Fulfillment/customer access

- Port purchase claim/process/evidence/settlement.
- Port delivery/ACK/artifact/keyring and customer download authorization.

### E. Worker/Telegram

- Port worker jobs and scheduler against native application services.
- Port Telegram handlers as adapters over the same checkout/payment/order/fulfillment services.

### F. Route cutover

- Replace compatibility controllers with native controllers one bounded context at a time.
- Remove corresponding V2 module exclusions from `AppModule`.
- Remove `LegacyRuntimeModule` only after the matrix has no `Compatibility`, `Partial`, `Missing` or `Legacy Runtime Dependency` rows.

## Definition of independent parity

A row can become `Native` only when:

- V2 source contains the application/domain/repository implementation.
- No production request path imports or injects `LegacyRuntimeModule`.
- No worker or Telegram path invokes a V1 runtime facade.
- Transactions, CAS/revision, idempotency, retries, evidence, audit and error mapping are present.
- Static analysis can trace the route to a native provider without crossing `apps/api`, `apps/bot`, `apps/worker` bootstrap code.

## Current checkpoint

The repository is **not yet architecturally independent**. The native composition provider now supplies catalog/payment/customer engines without injecting `LegacyRuntimeModule` into checkout, order reads, refunds or worker code. `AppModule` still registers the transitional compatibility module for the remaining routes, and the parity matrix deliberately records those domains as incomplete. No ownership, live provider, migration production, commit or push is performed by this implementation step.
