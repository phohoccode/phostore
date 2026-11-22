# Fastify V1 Redis rate limiting

## P2.1 Route audit

The V1 API starts in `apps/api/src/index.ts` and registers encapsulated routes in `server.ts`. Rate limiting is separate from authorization. The existing Phase 1 Redis connection can support atomic counters with its 40 ms command deadline and five-second reconnect cooldown. Redis is already private to the Compose cache network.

| Method and route | Identity and load | Proposed requests / 60 s | Wiring and exceptions |
| --- | --- | --- | --- |
| GET `/catalog/products?q=…` or `?search=…` | Anonymous, typed search at 300 ms debounce, NAT possible | 60 per verified source | `catalog-public-routes.ts`. Existing PostgreSQL rate and lease guards stay in place. BFF and TLS ingress attribution require verification. |
| GET `/catalog/home`, `/catalog/categories`, `/catalog/products` without search, `/catalog/products/:slug` | Anonymous, home refresh every 30 s, multiple tabs | Exempt | Preserve public read and Phase 1 cache behavior. Existing catalog guard still applies. |
| POST `/checkout/quote` | Verified customer ID, burst from cart and supplier preflight | 20 per customer | `checkout-routes.ts`, after auth and input validation, before quote work. |
| POST `/checkout` | Verified customer ID, payment/QR or wallet debit | 10 new attempts per customer | Admission only in the new order branch, after authoritative replay, active QR, and safety fences. Existing transactions and payment handlers retain ownership of financial decisions. |
| POST `/customer/wallet/topups` | Verified customer ID, QR creation | 5 new attempts per customer | Admission after the existing idempotency lookup. PostgreSQL already limits new top-ups to 5 per minute. |
| GET `/checkout/:token`, `/customer/wallet/topups/:id`, `/customer/orders/:id` | Verified customer, Website checkout polls every 1 s and wallet top-up every 3 s | Exempt | Reopening and polling preserve the existing authorization and status handler. |
| GET `/admin/*` registered Admin reads | Verified Admin subject; page fan-out and refresh | 120 per subject | `admin-routes.ts` after verification. Exempt payment detail/health, fulfillment health/metrics and status reads. |
| POST/PATCH/DELETE/PUT `/admin/*` registered mutations | Verified Admin subject, manual bursts | 30 per subject | Group distinct from reads. Owner-only wallet refund, order resolution and supplier reconciliation reference keep existing protections and are exempt from this baseline. |
| POST `/api/customer/auth/login`, `/api/admin/auth/login` | Actual Next.js BFF routes, passwords to Supabase | Existing BFF limits | Exempt from Fastify. Customer has a DB-backed auth limit, Admin has a local auth limit. A future source plus hashed account policy belongs at the credential entry point. |
| GET `/api/customer/auth/{google,telegram}/start`, `/auth/callback`, `/api/customer/auth/session`, `/api/admin/auth/session` | Next.js OIDC/PKCE and session refresh | Exempt | Callbacks and refresh keep their existing BFF state, CSRF, session and auth guards. |
| POST `/webhooks/payos`, `/webhooks/telegram`, GET `/payment/success`, `/payment/cancel`, `/health`, `/ready` | Provider, browser redirect and probes | Exempt | Existing payOS and Telegram verification/guards stay in place. Worker and Bot polling use their service/database paths, including Bot aliases for QR reopen and status. |

The repository's Nginx examples overwrite `X-Forwarded-For`. The VPS-specific shared proxy file is external to this repo, so its effective chain and any CDN limits require operator verification. With `RATE_LIMIT_CATALOG_TRUST_INGRESS=true`, the Next.js catalog BFF selects the source from the verified ingress suffix configured by `CUSTOMER_AUTH_TRUSTED_PROXY_HOPS` and signs it. The API ignores unsigned forwarding headers. Unattributed production searches keep the existing catalog guard and bypass the new quota to avoid a shared Redis bucket for the entire BFF. Authenticated quotas use the verified principal across networks. Fastify's global proxy handling and existing payOS guard keep their current settings.

Baseline values are candidates. There is no production traffic sample in this audit. Start with observe and verify route rates, mobile/shared-IP behavior, auth and UI polling before selecting enforcement groups.

## Phase checklist

- [x] P2.1 Audit routes, identity, existing guards and deployment boundaries.
- [x] P2.2 Redis store, flags, identity attribution and atomic integration tests.
- [x] P2.3 Route wiring, replay and 429 contract tests.
- [x] P2.4 Observability and runbook.
- [x] P2.5 Local regression, concurrency and benchmark.

## P2.2 Mechanism

- One Redis client per API process serves Phase 1 and Phase 2. The feature flags work independently. The shared connection uses the existing 250 ms connection deadline, 40 ms command deadline, bounded queue and five-second retry cooldown.
- One atomic Lua invocation increments a counter, sets the TTL when the window starts and returns the remaining time. Redis supplies the TTL across instances. A fixed window is cheap and starts with the first request for each key, spreading key creation naturally. Bursts can straddle two windows. Fixed windows do not provide a strict sliding-minute ceiling.
- Keys follow `phostore:v1:rl:<environment>:<namespace>:<policy>:<window-seconds>:<hmac>`. HMAC uses the shared secret, with separate domain labels for the signed source header and counters. IPv4-mapped IPv6 shares the IPv4 bucket. Other IPv6 sources share a /64 bucket. Customer and Admin quotas use verified IDs from their own auth hooks.
- Redis failure lets commerce continue with its existing authorization, lease, transaction and idempotency controls. For enforced Admin groups, a 4,096-entry per-process fallback applies the same policy to authenticated subjects. On saturation, new fallback identities continue through existing auth. Quotas can reset across process restarts, Redis recovery or cache eviction. Redis uses `allkeys-lfu` and 64 MiB maxmemory, so timing and monitoring matter during spikes.
- New-attempt admission runs after PostgreSQL checks for reusable payment attempts and before creating new rows. The Redis deadline is bounded inside the existing owner transaction. Checkout's existing supplier preflight runs earlier. Quote limiting protects the quote/preflight entry point, and the checkout-create group controls new order creation.

## P2.3 Client contract

Over quota, V1 replies with HTTP 429, `Cache-Control: no-store`, `Retry-After` in whole seconds, and `RateLimit-Limit`, `RateLimit-Remaining`, and `RateLimit-Reset` (seconds). The response retains the existing error envelope.

```json
{
  "error": {
    "code": "RATE_LIMIT_EXCEEDED",
    "message": "Bạn gửi quá nhiều yêu cầu. Vui lòng thử lại sau.",
    "retryAfterSeconds": 10
  },
  "requestId": "request-id"
}
```

Catalog, checkout and top-up BFF routes pass the response body and `Retry-After`. Admin BFF uses its existing typed upstream error handling and preserves the retry delay. Clients should honor the delay and retain the same idempotency key for a retry. Polling and reopening an existing QR use the existing read routes. Existing rate guards can still return their own codes.

## P2.4 Rollout and operations

1. Start the existing Redis service with the `redis-cache` profile. Use the same Compose files and project as the stack. Verify `redis-cli ping` from the service. No host port is needed.
2. In the deployment secret store, set `RATE_LIMIT_KEY_SECRET` to a random value of at least 32 characters and share it between API instances and the catalog BFF. Start with `RATE_LIMIT_ENABLED=true`, `RATE_LIMIT_MODE=observe`, and empty `RATE_LIMIT_ENFORCE_GROUPS`. Keep the existing `REDIS_URL`. `REDIS_CACHE_ENABLED` separately controls Phase 1.
3. Use `nginx -T` in the deployed proxy and the Compose network/bind configuration to verify that each trusted hop overwrites or appends the transport peer correctly and rejects direct internet access to Next.js. Verify two different source clients and repeat with an injected forwarded header. Enable `RATE_LIMIT_CATALOG_TRUST_INGRESS=true` only after validation. When observing, check source attribution and potential NAT bursts before enabling catalog enforcement.
4. Compare route p95, observed would-block counts, retries and Redis errors during normal and peak traffic. Review reverse proxy/CDN limits independently. Set `RATE_LIMIT_MODE=enforce` and add selected groups to `RATE_LIMIT_ENFORCE_GROUPS` one at a time. Any group omitted from the list continues observing. Override baselines with `RATE_LIMIT_POLICIES_JSON`, for example `{"checkout-quote":{"limit":30,"windowSeconds":60}}`. Keep namespace and policy configuration consistent across instances.
5. To roll back enforcement, set `RATE_LIMIT_MODE=observe`. To remove Phase 2 from the request path, set `RATE_LIMIT_ENABLED=false`. Recreate the API with the original production Compose invocation, preserving its `--env-file`, `-f` and profile flags, then use `up -d --no-deps --no-build --force-recreate --wait api`. Recreate Admin separately if changing its trusted ingress flag or signing secret. Existing Redis keys expire automatically.

Use the deployment's Compose prefix and run `logs --since 15m api`. Filter on `rate_limit.metrics` for per-policy 60-second deltas and `redis.cache.unavailable` for connection/timeout failures. Sum counts per minute across API instances and divide `rate_limit_blocked_total` by the sum of allowed and blocked for the enforced quota's rejection rate. `rate_limit_would_block_total` estimates impact in observe. Redis timing buckets (`redis_le_1ms` through `redis_le_40ms`) and `redis_attempt_total` show the distribution, including short-circuited attempts when Redis is unavailable. Compare end-to-end p95 by route and status using existing API `durationMs` request logs.

Investigate sudden 429 spikes, Redis errors, unassigned catalog requests, unexplained login/payment spikes and new eviction activity before expanding. For 429 debugging, use the request ID and returned code to distinguish this quota from database, proxy and existing auth limits. Check `redis-cli INFO memory` and `INFO stats` for memory and evictions. In a Redis outage, observe fallback/error metrics and confirm checkout/status still responds. No credentials, identifiers, forwarded header or IP are included in the new counter metrics.

## P2.5 Local evidence

| Check | Result |
| --- | --- |
| API integration with Redis 7.4.12 | 19/19 passed. Two API instances admitted exactly 6 of 24 simultaneous requests. All 18 rejections were 429. Redis retained one expiring counter and the first request after expiry succeeded. Phase 1 cache hit on the same connection. |
| Redis timeout and recovery | Real Redis behind a local TCP stall. Customer quote continues, one warning is emitted, the connection recovers after the cooldown, and subsequent requests enforce quota. |
| Observability | Per-policy metrics test verified allowed, blocked and Redis error counts plus the absence of principal values. |
| Financial and payment flows | 10/10 checkout-safety and wallet integration tests passed. A new attempt was denied after a valid QR/top-up had been created. Same-key and reusable QR requests remained available. Signed webhook replay passed with the limiter enabled and made zero limiter calls. |
| Website and Admin | 37/37 targeted tests passed across the BFF, catalog attribution, auth, OIDC state and session refresh. External Google and Telegram providers were represented by local tests. |
| Worker, Bot, catalog/supplier | 64/64 Worker, 19/19 targeted Bot, and 12/12 targeted catalog/supplier tests passed. |
| Benchmark | 300 in-process Fastify quote requests per mode, interleaved with a fixture handler and real local Redis. Final p95 was 1.189 ms disabled and 3.633 ms in observe (+2.444 ms), with zero 429. An earlier same-size run measured 0.520 ms and 2.218 ms. |
| Production | Endpoint latency, actual settings file and trusted proxy/CDN topology still require validation during rollout. |

Example local QA commands from the workspace root (PowerShell):

```powershell
$env:ENV_FILE = (Resolve-Path -LiteralPath .env.example).Path
$env:APP_ENV = 'test'
$env:NODE_ENV = 'test'
$env:PAYMENT_RUNTIME_MODE = 'disabled'
$env:PURCHASE_RUNTIME_MODE = 'disabled'
docker run --rm --name phostore-rate-qa -d -p 127.0.0.1:56382:6379 redis:7.4.12-alpine
$env:REDIS_QA_URL = 'redis://127.0.0.1:56382'
$env:RATE_LIMIT_QA_BENCHMARK = 'true'
pnpm --filter @sumistore/api exec tsx --test --test-concurrency=1 src/rate-limit-service.test.ts src/cache-service.test.ts src/payment.test.ts src/website-checkout-auth.test.ts
docker rm -f phostore-rate-qa
pnpm --filter @sumistore/payments exec tsx --test --test-concurrency=1 src/checkout-safety.test.ts src/wallet.integration.test.ts
pnpm typecheck
pnpm --filter @sumistore/api lint
```
