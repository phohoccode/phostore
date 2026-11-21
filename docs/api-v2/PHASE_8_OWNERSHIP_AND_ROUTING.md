# Phase 8 — Ownership và routing

## Runtime boundaries

- V1 Fastify: `apps/api`, current ports/routes, Admin BFF, customer checkout/payment, PayOS webhook, worker, Telegram and supplier POST. V1 source/deploy/schema are protected by `verify-v1-preserved.mjs`.
- V2 Nest/Fastify: separate process/container, global prefix `/api/v2`, local port `3002` and Docker image `phostore-api-v2`. No shared HTTP listener.
- Current routing: local V2 only through `apps/api-v2/compose.local.yml` on `127.0.0.1:13002`. No production Nginx rule has been added. A proxy must match `/api/v2/` exactly once; avoid double prefix from Nest `setGlobalPrefix('api/v2')` plus proxy rewrite.

## Side-effect ownership

| Side effect                              | Current owner                                     | V2 state                                                                                                                              |
| ---------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| PayOS production webhook / payment order | V1 public `/webhooks/payos` + `packages/payments` | V2 evidence endpoint is isolated and disabled; never copy production webhook                                                          |
| Payment link/QR                          | V1 payment engine                                 | V2 `CREATE_LINK` outbox is permanently `BLOCKED`                                                                                      |
| Supplier POST/purchase                   | V1 worker + fulfillment adapters                  | V2 purchase intent/evidence only; no supplier transport                                                                               |
| Delivery/Telegram/ZIP                    | V1 worker/bot/fulfillment                         | V2 may decrypt its own sealed evidence for bounded customer ZIP; retry is blocked or sandbox-only; V1 artifact/Telegram remains owner |
| Queue lease/scheduler                    | V1 worker                                         | V2 has isolated operational lease/job tables, but timer/consumer is disabled while owner is V1                                        |
| V2 DB migrations                         | DBA/manual runbook                                | No app startup migration; V2 SQL is additive and not production-applied                                                               |

## Rules for a future handover

1. Select one owner for the entire side effect before enabling a V2 write flag. Do not dual-consume or dual-write to compare results.
2. Freeze the old owner at a recorded cutover time, drain/reconcile in-flight records, then enable the new owner. Keep V1 source and rollback route available.
3. Verify idempotency namespace, provider merchant fingerprint, operation key and delivery evidence before routing any live event.
4. For DB changes use expand/contract: additive table/column/index, backfill and verify, then switch reads, and only remove old schema in a separately approved change.
5. A failed handover disables the V2 flag and restores the previous route/consumer. Do not delete orders, payments, evidence or audit rows.

No production handover, proxy reload, secret change, migration or live flag was performed in Phase 8.
