# P06 handoff

## Delivered

Codex added `@sumistore/admin-server` and additive catalog contract types. The package gives Gemini a typed server integration for every implemented P02/P04/P05 admin read route and the reviewed P02 catalog PATCH/sync mutations. It has safe origin validation, timeout, GET-only bounded retry, one GET session refresh, no-store requests, request IDs, safe error mapping, exact DTOs and no browser/service-role dependency.

Read these in order:

1. [P06_PRECHECK.md](P06_PRECHECK.md) — verified/missing/blocked decisions.
2. [P06_ADMIN_API_INVENTORY.md](P06_ADMIN_API_INVENTORY.md) — actual routes and DTOs.
3. [P06_ADMIN_SDK_CONTRACT.md](P06_ADMIN_SDK_CONTRACT.md) — import, session adapter, methods and BFF rules.
4. [P06_ADMIN_DATA_MAPPING.md](P06_ADMIN_DATA_MAPPING.md) — null/TEST/disclosure semantics.
5. [P06_AUTH_SECURITY.md](P06_AUTH_SECURITY.md) — cookie/CSRF requirements and current UI findings.

Minimal server usage:

```ts
import { createAdminServerClient } from '@sumistore/admin-server';
const admin = createAdminServerClient({
  apiOrigin: process.env.ADMIN_API_ORIGIN ?? 'http://127.0.0.1:3001',
  session: supabaseCookieSessionAdapter,
});
await admin.requireAdmin();
const page = await admin.getCatalogProducts({ page: 1, limit: 25 });
```

## Wiring status

`WAITING_FOR_GEMINI_WIRING`: the existing admin tree has a client demo/auth/provider implementation, but it is not accepted as secure SSR integration. Gemini must wire Supabase SSR cookies, server components/actions, origin/CSRF checks and the SDK without putting tokens in browser storage. Codex did not edit `apps/admin/**`, so no UI integration or visual QA is claimed.

The current backend has no Orders/Customers/Settings/overview-finance endpoint. The SDK intentionally does not invent one. Keep those screens in DEMO or show unavailable until a separately reviewed backend contract exists. Existing P04/P05 modes remain TEST and `PLATFORM_COMPLIANCE_BLOCKED`; no live transaction toggle was added.

## Environment and verification

`.env.example` now contains only the safe placeholder `ADMIN_API_ORIGIN=http://127.0.0.1:3001`. `.env` was untouched. Run:

```powershell
pnpm install --frozen-lockfile
pnpm --filter @sumistore/admin-server typecheck
pnpm --filter @sumistore/admin-server build
pnpm --filter @sumistore/admin-server lint
pnpm --filter @sumistore/admin-server test
```

The final local verification also passed API typecheck/lint/tests (15 tests with shared DTO contract assignments), non-admin workspace typecheck/build/lint/format, the workspace regression with `.env` loaded into the child process, `pnpm test:smoke`, `pnpm test:p03:local`, and `git diff --check`. The workspace test scripts need `TEST_DATABASE_URL` or `LOCAL_DATABASE_URL` in the process environment; use Node `--env-file=.env` without printing the file. Do not run remote migrations, supplier POST, payOS live operations or Telegram secret delivery as part of P06.
