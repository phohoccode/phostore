# Redis Cache Phase 1.5 QA and Rollout

## Scope

This report covers the optional Redis cache for Fastify API V1. Redis remains a non-authoritative read cache. PostgreSQL and supplier integrations remain authoritative. NestJS API V2, checkout correctness, payOS, wallets, fulfillment, customer data, admin order data, and payment flows are not cached.

## Status

| Area | Status | Evidence |
| --- | --- | --- |
| Redis-off fallback | PASS | `apps/api/src/cache-service.test.ts` |
| Redis handshake and stalled read | PASS | Local TCP stall with a real Redis upstream. The read returned source data after its deadline, then Redis recovered after the 5 s cooldown. |
| Redis stop and restart | PASS | A dedicated Redis 7.4.12 container with persistence disabled was stopped and started. The same Fastify instance returned HTTP 200 using the source during the outage, then refilled Redis and served a hit. |
| Cache key isolation | PASS | `apps/api/src/cache-service.test.ts` |
| Concurrent cold-miss coalescing | PASS | `apps/api/src/cache-service.test.ts` |
| Corrupt entry fallback and replacement | PASS | `apps/api/src/cache-service.test.ts` |
| TTL expiry and replacement | PASS | `apps/api/src/cache-service.test.ts` |
| Catalog revision invalidation across API instances | PASS | Warm shared entry, price edit, category rollback and commit, and supplier stock update. |
| Admin role isolation | PASS | `apps/api/src/cache-service.test.ts` |
| Financial paths bypass cache | PASS | `apps/api/src/cache-service.test.ts` |
| Workspace typecheck | PASS | `pnpm typecheck` |
| API lint | PASS | `pnpm --filter @sumistore/api lint` |
| Catalog regression tests | PASS | 72/72, with test file concurrency set to 1. |
| Fastify API regression tests | PASS | 136 passed. The three real-Redis tests skipped in this run passed in the dedicated Redis run (4/4). |
| Payments, wallet, order and checkout regression tests | PASS | 98/98 in the initial Payments run. A rerun with local `.env` failed one coupon-policy test. The targeted rerun with `.env.example` passed 10/10, including the coupon-policy case. |
| Worker regression tests | PASS | 64/64, with test file concurrency set to 1. |
| Redis Compose health and eviction | PASS | Redis 7.4.12, 3,000 synthetic 64 KiB writes, 2,004 evictions, 0 Redis error replies, 66,246,704 bytes used with a 67,108,864-byte maxmemory setting. |
| Endpoint p50/p95, hit rate, DB queries and supplier calls at scale | NOT MEASURED | Staging workload with the same dataset and traffic mix for both runs is pending. The eviction test measures Redis writes only. |
| Production rollout | BLOCKED | Requires production approval and canary measurements. |

## Reproducible QA commands

Start a dedicated local Redis instance without changing shared Redis databases:

```powershell
docker run -d --rm --name phostore-redis-phase1-qa -p 127.0.0.1:56379:6379 redis:7.4.12-alpine redis-server --save '' --appendonly no
$env:REDIS_QA_URL = 'redis://127.0.0.1:56379'
$env:ENV_FILE = (Resolve-Path -LiteralPath .env.example).Path
$env:APP_ENV = 'test'
$env:NODE_ENV = 'test'
pnpm --filter @sumistore/api exec tsx --test --test-concurrency=1 src/cache-service.test.ts
docker rm -f phostore-redis-phase1-qa
Remove-Item Env:REDIS_QA_URL
```

Run the standard checks:

```powershell
pnpm typecheck
pnpm --filter @sumistore/api lint
pnpm --filter @sumistore/catalog exec tsx --test --test-concurrency=1 'src/*.test.ts'
pnpm --filter @sumistore/payments exec tsx --test --test-concurrency=1 'src/*.test.ts'
pnpm --filter @sumistore/worker exec tsx --test --test-concurrency=1 'src/*.test.ts'
pnpm --filter @sumistore/api exec tsx --test --test-concurrency=1 'src/*.test.ts'
git diff --check
```

The integration test creates an isolated PostgreSQL schema and applies migrations through `0071_catalog_cache_revision.sql`. Tests use local fixtures for payOS and supplier responses. On this PostgreSQL instance, parallel API and catalog test suites exhausted PostgreSQL's shared lock memory. The sequential commands above completed without that error.

## Redis-off and restart behavior

- `REDIS_CACHE_ENABLED=false` is the safe default. Requests load from the existing source of truth.
- If Redis is unavailable, times out, returns malformed JSON, or rejects a write, the API falls back to the loader and applies a bounded retry backoff.
- The API does not wait for Redis during startup. The first request can bypass Redis while the asynchronous connection is established.
- Restarting Redis can cause cache misses only. Catalog data is reloaded from PostgreSQL and repopulated after the service becomes ready.
- Redis uses an internal Compose network, 64 MiB maxmemory, a 128 MiB container limit, `allkeys-lfu`, disabled persistence and no host-published port. Only the API joins its network.

## Runtime behavior and files

- P1.2 adds the cache client and QA suite in `apps/api/src/cache-service.ts` and `apps/api/src/cache-service.test.ts`. Redis connection and command deadlines are 250 ms and 40 ms respectively. A five-second cooldown bounds retries per API process. A process coalesces identical requests and caps pending distinct keys at 64. JSON values must satisfy the endpoint schema and fit within 256 KiB.
- P1.3 wires the public route cache in `apps/api/src/catalog-public-routes.ts`, its DTO schemas in `apps/api/src/catalog-cache.ts`, and the PostgreSQL revision read in `packages/catalog/src/repository.ts`. Migration `0071_catalog_cache_revision.sql` changes the revision once per committed writer transaction. Old keys expire by TTL.
- P1.4 integrates unfiltered Admin product stats in `apps/api/src/catalog-product-routes.ts` after the existing auth hook and keys by role. Catalog writes invalidate public and Admin keys. Time-based display freshness may lag by up to the server TTL. Checkout continues to validate against its existing sources.
- API setup lives in `apps/api/src/index.ts` and `apps/api/src/catalog-route-context.ts`. The config schema, both env templates, API manifest and lockfile, and `compose.production.yml` declare the optional runtime.

Each eligible hit still performs the PostgreSQL revision lookup. List, detail and stats trade an existing projection query for the revision query and Redis read. The home hit skips the repeatable-read transaction and its projection queries. Public endpoints keep their PostgreSQL traffic guards. Monitor query duration and catalog mutation commit time as well as query counts during the canary. A shared revision is deliberately conservative and can reduce hit rate when catalog writes are frequent.

## Rollout and rollback

1. Apply migration `0071_catalog_cache_revision.sql` through the normal reviewed database migration process. Verify that the API database role can read the singleton revision and that the worker and API catalog writes advance it.
2. Start Redis with the `redis-cache` Compose profile and verify its healthcheck from the private network. Budget the Redis container's 128 MiB memory and 0.25 CPU on the Compose host.
3. Keep `REDIS_CACHE_ENABLED=false` for the initial deployment and verify API readiness, catalog reads, and payment/wallet regression checks.
4. Enable `REDIS_CACHE_ENABLED=true` for a canary API instance with `REDIS_URL=redis://redis:6379`.
5. Compare error rate, database load, request latency, and cache metrics before expanding the rollout.
6. Roll back by setting `REDIS_CACHE_ENABLED=false` and restarting the API. No cache flush and no database rollback is required.

## Production approval checklist

- [ ] Migration reviewed and applied through the approved production migration workflow.
- [ ] Redis is reachable only from the private Compose network.
- [ ] No Redis password, URL credentials, or customer data appears in logs.
- [ ] Canary p50/p95, hit rate, database and supplier counters, and error rates reviewed before extending rollout.
- [ ] Catalog invalidation was verified after product/category/supplier changes.
- [ ] Checkout, payOS, wallet, order, fulfillment, and worker regression suites passed without live transactions.
- [ ] A rollback operator and restart procedure were recorded for the deployment.
