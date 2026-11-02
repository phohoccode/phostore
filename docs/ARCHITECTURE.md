# Architecture - P00

## System

```text
apps/bot       grammY: menu, catalog, order lookup, support, notifications
apps/admin     Next.js App Router: admin UI, public catalog, checkout and webhooks
apps/worker    durable purchase, delivery and reconciliation workers
packages/database         migrations and typed repositories
packages/sumistore-client server-only Partner API v1 adapter
packages/payment-adapters payOS website adapter and Telegram Stars abstraction
packages/order-engine      state transitions and invariants
packages/shared            Zod schemas, types, constants and redaction
PostgreSQL/Supabase        source of truth and durable queue
```

```mermaid
flowchart LR
 C[Customer browser] --> A[Next.js website/API]
 T[Telegram user] --> B[grammY bot]
 A --> P[payOS website adapter]
 A --> DB[(Supabase PostgreSQL)]
 B --> DB
 W[Worker] --> DB
 W --> S[SumiStore Partner API v1]
 W --> D[Owned website delivery + Telegram private chat]
 AD[Admin browser] --> A
```

PostgreSQL `worker_jobs` is the durable queue. Claims use `FOR UPDATE SKIP LOCKED`, a lease, heartbeat and short transactions. Redis/Kafka are excluded until measured throughput or fan-out requires them.

Next.js Route Handler receives payOS webhooks and only verifies plus enqueues; it never calls the supplier in the request. A separate worker owns supplier I/O. Long polling is the local grammY default; production uses HTTPS webhook. Local development and integration use the real provider URLs from .env for read-only GET smoke tests. Production uses managed Postgres and secrets. No fake supplier or payment provider is part of the intended integration path.

Invariants: verified payment is required for `PAID`; one order has one intent; one intent has one stable `partner_ref`; provider IDs and payOS order codes are unique; no DB lock spans supplier HTTP; `SUPPLIER_RECONCILING` blocks blind POST retry.
