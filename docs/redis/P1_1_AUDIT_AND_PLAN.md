# Redis Cache Phase 1.1 Audit

## Scope

Redis is an optional, fail-open cache for Fastify API V1. PostgreSQL, supplier adapters, and the existing catalog read models remain authoritative. No NestJS V2 file is changed.

## Runtime findings

- Fastify boot is `apps/api/src/index.ts`, which builds `CatalogRepository` from the PostgreSQL pool and registers public and admin catalog routes.
- Public catalog routes are in `apps/api/src/catalog-public-routes.ts`.
- Public catalog reads are implemented by `packages/catalog/src/public-catalog-read.ts` and return PostgreSQL projections from `store_products`, `catalog_supplier_projection`, `categories`, and supplier status.
- Admin catalog reads are implemented by `packages/catalog/src/catalog-admin-read.ts` and are authenticated and scope-sensitive.
- Checkout quote and payment code are in `packages/payments`. They must keep PostgreSQL and supplier validation as the source of truth.
- No Redis client or cache abstraction exists in the current V1 workspace.

## Endpoint decision table

| Endpoint | Source and update cadence | Access / sensitivity | Stale-data risk | Phase 1 decision | TTL | Invalidation |
| --- | --- | --- | --- | --- | --- | --- |
| `GET /catalog/categories` | PostgreSQL public projection, updates on edits and syncs | Anonymous / public | Category counts and names | Cache public projection | 600 s | Product/category changes and sync |
| `GET /catalog/home` | PostgreSQL repeatable-read snapshot, updates on edits and availability observations | Anonymous / public | Stock freshness and displayed prices | Cache whole snapshot | 10 s | Catalog product/category changes and sync |
| `GET /catalog/products` | PostgreSQL public projection, updates on edits and availability observations | Anonymous / public | Stock freshness and displayed prices | Cache eligible nonempty pages (pages 1–3, limits 12/24/48, no free text or availability filter) | 10 s | Catalog changes and sync |
| `GET /catalog/products/:slug` | PostgreSQL public projection, updates on edits and availability observations | Anonymous / public | Stock freshness and displayed prices | Cache successful public details | 10 s | Catalog changes and sync |
| `GET /admin/catalog/offers` | PostgreSQL supplier-offer projection, updates on sync | Admin / operational | Provider prices and offer freshness | Use existing live read model | None | N/A |
| `GET /admin/catalog/products/stats` | PostgreSQL aggregate, updates on edits, syncs and freshness transitions | Admin/owner / aggregate counts | Counts may change with time-based freshness | Cache unfiltered counts by authenticated role | 15 s | Catalog changes and sync |
| Admin orders, customers, overview, revenue | PostgreSQL | Sensitive | High | Do not cache | None | N/A |
| Checkout quote, checkout, payment status, payOS webhook/reconciliation | PostgreSQL/provider | Financial/correctness-critical | Unsafe | Never cache | None | N/A |
| Customer wallet balance, ledger, topups, payments | PostgreSQL | Financial/private | Unsafe | Never cache | None | N/A |
| Fulfillment, supplier purchase, delivery, secrets, admin writes | PostgreSQL/supplier | Sensitive/correctness-critical | Unsafe | Never cache | None | N/A |

## Baseline

NOT MEASURED. Use the same authorized staging catalog dataset and request mix in both runs. Measure per-route p50/p95, error rate and database query count/time at the API, and supplier calls at the adapters. Use `redis.cache.metrics` to derive hit rate during the enabled run. Compare warm and cold paths separately. The existing public catalog database lease and the revision lookup still run on hits.

## Safety decisions

- Cache keys will use `phostore:v1:<environment>:<namespace>:<version>:<normalized-params>`.
- Cache values are public read DTOs and unfiltered Admin product counts. The cache schema excludes auth headers, customer identifiers, payment data, secrets and fulfillment payloads.
- Redis failure, timeout, malformed JSON, or oversized values will fall back to PostgreSQL.
- Cache will be opt-in with `REDIS_CACHE_ENABLED=false` by default and use `REDIS_URL` only.
- Production Compose will keep Redis private on the internal network with no host port.

## P1.1 status

PASS. This document is the audit baseline. Runtime cache integration starts only after this scope decision.
