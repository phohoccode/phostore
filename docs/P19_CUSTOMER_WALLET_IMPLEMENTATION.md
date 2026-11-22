# P19 Customer Wallet V1

## Audit and scope

Fastify V1 currently owns `POST /checkout`, `POST /checkout/quote`, the payOS
webhook inbox and the payment drain. There was no customer-wallet or top-up
ledger before this change. Supplier wallet code remains under the catalog and
supplier adapters. NestJS V2 was not modified.

The implementation adds wallet ownership through the authenticated Supabase to
`customers.id` mapping already used by V1. Telegram identity and email are not
used as wallet principals.

## Database and contracts

- `supabase/migrations/0068_customer_wallet.sql` adds `customer_wallets`,
  append-only `wallet_ledger_entries`, `wallet_topups`, `wallet_refunds`, and
  the `orders.payment_method` field.
- `PAYOS_QR` remains the default checkout method. `WALLET` is additive and is
  accepted only for authenticated Website checkout.
- The production flag `WALLET_ENABLED` defaults to `false`.
- Wallet amounts are bounded integer VND values. Ledger source and idempotency
  constraints prevent duplicate credit, debit and refund operations.

## V1 endpoints

Customer routes use the existing authenticated `/customer` scope.

- `GET /customer/wallet`
- `GET /customer/wallet/transactions?limit=&cursor=`
- `GET /customer/wallet/topups?limit=`
- `POST /customer/wallet/topups` with `{ "amountVnd": 100000, "idempotencyKey": "..." }`
- `GET /customer/wallet/topups/:id`
- `GET /customer/wallet/payments?limit=`
- Existing `POST /checkout` accepts `paymentMethod: "PAYOS_QR" | "WALLET"`. Missing value keeps QR behavior.

Admin read and refund routes are `/admin/wallets`, `/admin/wallet-transactions`,
`/admin/wallet-reconciliation`, and owner-only
`POST /admin/wallet/orders/:id/refund`.

## State and safety

Top-ups use `PENDING`, `PAID_CREDITED`, `EXPIRED`, `FAILED` and
`RECONCILIATION_REQUIRED`. A signed payOS webhook or a verified reconciliation
fact is matched against order code, amount, currency, link, description and
merchant authority before one ledger credit is committed.

Wallet checkout locks the customer wallet in the same PostgreSQL transaction as
the debit ledger, payment row, paid order state, intent state and purchase job.
Insufficient balance rolls back the entire transaction. Supplier calls are not
made inside this transaction.

Wallet refunds append a `WALLET_REFUND` credit referencing the original debit.
They are allowed only for a confirmed purchase failure and never for delivered,
purchasing or uncertain supplier outcomes.

## Verification

- `pnpm typecheck` passes across the workspace.
- Wallet debit unit tests pass for atomic success and insufficient balance.
- Existing API checkout-auth tests and Admin checkout client tests pass.
- Full PostgreSQL integration suites require the repository's local PostgreSQL
  test instance. They were not run when that instance was unavailable.
- No live payOS request, production migration, deployment or real-money transfer
  was performed.

## Remaining rollout decisions

- Keep `WALLET_ENABLED=false` until the owner approves the Vietnam prepaid-balance
  legal, accounting, tax, terms, refund and operational review.
- Run migration and concurrency/webhook integration tests on a disposable DB.
- Confirm the deployed DB role has read/write privileges for the four wallet tables
  before enabling the flag.
