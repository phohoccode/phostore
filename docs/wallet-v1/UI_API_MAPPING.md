# PhoStore V1 Customer Wallet — UI to API Mapping

## 1. Customer Endpoints Mapping (Next.js BFF -> Fastify API V1)

| UI Component | Next.js BFF Route | Fastify V1 Endpoint | Method | Auth / Headers | Error Codes Handled |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `WalletBalanceCard` | `/api/customer/wallet` | `/customer/wallet` | `GET` | Bearer Token (Session Cookie) | `CUSTOMER_AUTH_REQUIRED`, `WALLET_DISABLED` |
| `WalletTransactionsTable` | `/api/customer/wallet/transactions` | `/customer/wallet/transactions?limit=&cursor=` | `GET` | Bearer Token | `INVALID_WALLET_QUERY` |
| `WalletTopupModal` (List) | `/api/customer/wallet/topups` | `/customer/wallet/topups?limit=` | `GET` | Bearer Token | `INVALID_WALLET_QUERY` |
| `WalletTopupModal` (Create) | `/api/customer/wallet/topups` | `/customer/wallet/topups` | `POST` | Bearer Token + CSRF | `INVALID_TOPUP_REQUEST`, `INVALID_TOPUP_AMOUNT` |
| `WalletTopupModal` (Polling) | `/api/customer/wallet/topups/[id]` | `/customer/wallet/topups/:id` | `GET` | Bearer Token | `TOPUP_NOT_FOUND`, `INVALID_TOPUP_ID` |
| `WalletPaymentsTable` | `/api/customer/wallet/payments` | `/customer/wallet/payments?limit=` | `GET` | Bearer Token | `INVALID_WALLET_QUERY` |
| `CheckoutView` | `/api/checkout` | `/checkout` | `POST` | Bearer Token + CSRF | `INSUFFICIENT_BALANCE`, `WALLET_DISABLED`, `QUOTE_CHANGED` |

## 2. Admin Endpoints Mapping (Next.js BFF -> Fastify API V1)

| UI Tab / Action | Next.js BFF Route | Fastify V1 Endpoint | Method | Role / RBAC | Error Codes Handled |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Top-up Log Table | `/api/admin/wallets?limit=&status=` | `/admin/wallets` | `GET` | Admin Session | `INVALID_QUERY`, `WALLET_ADMIN_UNAVAILABLE` |
| Ledger Audit Table | `/api/admin/wallet-transactions?limit=` | `/admin/wallet-transactions` | `GET` | Admin Session | `INVALID_QUERY`, `WALLET_ADMIN_UNAVAILABLE` |
| Reconciliation Cases | `/api/admin/wallet-reconciliation` | `/admin/wallet-reconciliation` | `GET` | Admin Session | `WALLET_RECONCILIATION_UNAVAILABLE` |
| Wallet Order Refund | `/api/admin/wallet/orders/:id/refund` | `/admin/wallet/orders/:id/refund` | `POST` | Owner Only (`owner`) | `OWNER_REQUIRED`, `INVALID_WALLET_REFUND`, `REFUND_NOT_ELIGIBLE` |
