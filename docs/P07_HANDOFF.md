# P07 handoff

## Delivered by Codex

- Real PostgreSQL admin read routes: `/admin/orders`, `/admin/customers`, `/admin/overview`, `/admin/settings`, with bounded queries, stable sorting, null-aware DTOs, no-store, request IDs, safe errors and inherited admin authorization.
- Shared contracts in `packages/contracts/src/admin.ts` and matching methods in `@sumistore/admin-server`.
- Server-owned session primitives in `packages/admin-server/src/session.ts`: opaque HttpOnly cookie, encrypted access/refresh tokens, persisted-store adapter, TTL, revocation, rotation and mutation CSRF/origin protection.
- Additive `supabase/migrations/0008_admin_sessions.sql`.
- QA and handoff documents listed in the P07 requirements.

## Import contract

```ts
import {
  createAdminServerClient,
  createAdminSessionManager,
  PostgresAdminSessionStore,
} from '@sumistore/admin-server';
```

Use `docs/P07_CONTRACT_READY.md` and `docs/P07_AUTH_BFF_CONTRACT.md` as the single wiring contract. The Next layer must inject the Supabase SSR exchange and `PostgresAdminSessionStore`; it must not implement a second auth protocol.

## Current state

Backend local read model: **IMPLEMENTED and TESTED LOCALLY**. Live supplier/payment/Telegram transaction: **NO_GO**. Browser secure SSR/BFF: **BLOCKED pending Gemini**. Production Docker/deploy: **BLOCKED**. No real secret, remote migration or payment was run.

## Next owner actions

Gemini must resolve the concrete findings in `docs/P07_GEMINI_SECURITY_FIX_REQUEST.md`, publish browser traces, and rerun the Admin matrix. Codex can then perform the final security review and E2E matrix rerun without editing the admin tree. `P07_GEMINI_FIX_REQUEST.md` remains an earlier summary.
