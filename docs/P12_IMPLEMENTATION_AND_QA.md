# P12 implementation and QA

## Changed files

- `packages/contracts/src/bot-content.ts`, `packages/contracts/src/index.ts`: command/content registry, defaults, placeholder and plain-text validation, DTOs.
- `supabase/migrations/0022_bot_content.sql`: forward-only namespaced settings seeds; existing RLS/settings/audit infrastructure is reused.
- `packages/customer/src/bot-content.ts`, `packages/customer/src/index.ts`, `packages/contracts/src/customer.ts`: owner content persistence/cache and bounded owner-filtered order pagination with payment/purchase/fulfillment fields.
- `apps/bot/src/bot.ts`, `apps/bot/src/index.ts`, `apps/bot/src/presenters.ts`: per-update cached copy, scoped command registration, `/orders` paging and lifecycle labels; P10 secure links remain unchanged.
- `apps/api/src/bot-content-routes.ts`, `apps/api/src/server.ts`, `apps/api/src/index.ts`: owner-only Fastify API and Telegram sync verification.
- `packages/admin-server/src/index.ts`, `apps/admin/src/app/api/admin/[...path]/route.ts`: server-client and CSRF-protected BFF mappings. No Admin UI redesign was made.
- Tests: `apps/api/src/bot-content.test.ts`, `apps/bot/src/p03.test.ts`, `apps/bot/src/order-links.test.ts`, `apps/admin/__tests__/bff-security.test.ts`; read-only Telegram audit in `apps/bot/src/command-audit.ts`.

## Evidence

- `pnpm --filter @sumistore/api exec tsx --test src/bot-content.test.ts` — PASS 2/2.
- `pnpm --filter @sumistore/admin exec tsx --tsconfig tsconfig.json --test __tests__/bff-security.test.ts` — PASS 14/14.
- Targeted bot `/orders` + P10 tests — PASS; order list bounded-content test PASS 3/3.
- `$env:NODE_ENV='test'; $env:PURCHASE_RUNTIME_MODE='test'; pnpm --filter @sumistore/api --filter @sumistore/bot --filter @sumistore/customer --filter @sumistore/admin --filter @sumistore/admin-server test` — PASS: API 39/39, Bot 39/39, customer 9/9, Admin 63/63, admin-server 11/11. Fixture schemas are isolated and removed. These overrides affect only test processes, not runtime settings or .env.
- `pnpm typecheck` — PASS after current P12 edits.
- `pnpm lint` — PASS after current P12 edits; `pnpm --filter @sumistore/admin lint` PASS.
- `pnpm build` — PASS across all workspace packages, including Next.js production build.
- `$env:NODE_ENV='test'; $env:PURCHASE_RUNTIME_MODE='test'; pnpm --filter @sumistore/payments --filter @sumistore/fulfillment test` — PASS, including fulfillment 20/20 and existing P08/P09 payment/ZIP regression cases.
- Read-only Telegram API audit — PASS/READ_ONLY: default scope had the 11 source commands; all tested language/chat overrides were empty. No write call was made.
- Live Telegram / real Admin / real website E2E — NOT_RUN. No real payment, supplier purchase, delivery, or Telegram message was sent.

Initial regression failures: command tests expected the old 11-command set after the user's concurrent removal of /nap and /sodu. After explicit confirmation, registry/handlers/tests were aligned at 9 commands and passed. The default API test environment also triggered the existing P05 fixture guard because purchase mode was LIVE; explicit test-process overrides resolved this. No business guard was bypassed. During validation a control-character change briefly rejected newline defaults; corrected to permit CR/LF and verified every default. P11 browser script had an existing bare innerWidth lint error; qualified it as window.innerWidth.

## Acceptance checklist

- [x] Every final source-registered menu command has a handler; aliases remain hidden and tested; `/nap` and `/sodu` are explicitly retired.
- [x] `/orders` uses `ctx.from.id`, bounded pages, newest-first rows, lifecycle labels and P10 owner-bound links.
- [x] P10 access session, one-time link, cross-user denial and ZIP gates remain covered by existing tests.
- [x] Owner-only content read/write, revision conflict, reset confirmation, plain-text validation, audit and cache fallback.
- [x] Save and Telegram command sync are separate; sync failure is persisted and surfaced.
- [ ] Live manual Telegram/Admin/website check — NOT_RUN; requires approved credentials/session.

## Deployment

Apply the forward migration with the existing `pnpm db:migrate`; do not edit old migrations. Build workspace packages before starting dist processes (`pnpm build` or the repository's `pnpm dev` rebuild flow), because Admin aliases `@sumistore/contracts` and `@sumistore/admin-server` to their `dist` outputs. Start only the required services for QA: API, Admin and Bot; do not enable live purchase/payment modes for verification. After deployment, open Admin Bot Content, save copy, verify revision, then explicitly sync commands and inspect the returned sync state. Run `pnpm --filter @sumistore/bot exec tsx src/command-audit.ts` as a read-only remote menu check.

Admin Bot Content UI is intentionally not implemented here; Gemini should build it using P12_BOT_CONTENT_ADMIN_CONTRACT.md. Until then these operations are available through the authenticated BFF/API. No runtime migration, real content update or real menu sync was executed as part of QA. Runtime startup no longer overwrites command descriptions when using the DB content loader; explicit owner sync is required for a new deployment and to remove retired /nap and /sodu remotely. Existing ENV name/support/terms are effective defaults; other defaults are code-owned. No new ENV was added.

## Interactive acceptance checklist (all NOT_RUN)

1. In a private Telegram chat send /start, /menu, /danhmuc, /orders, /donhang, /support, /paysupport, /help and /terms. Expect the correct screens and no secrets. /products and /cancel remain hidden aliases; /nap and /sodu are retired.
2. With an existing buyer, open /orders and next/previous pages. Expect only that buyer's rows, ICT timestamps, immutable totals, and distinct payment/purchase/delivery labels. Another buyer and a group chat must not see those rows. An empty buyer sees the real empty state.
3. Open an existing order's shop link on mobile. Redeem once; reload the authenticated detail; retry the consumed link; try another buyer's order code. Expect owner detail, LINK_EXPIRED for reused token, and no cross-user access. Never put credentials or a public code-only authorization in the URL.
4. On a pending/undelivered order expect no ZIP. On an already delivered eligible ZIP order, verify its existing authorized download; on uncertain/refunded/non-ZIP orders expect denial. Do not create a payment or supplier purchase for this check.
5. After Gemini UI is available, OWNER edits welcome/order text, previews, saves and sees revision advance. After <=15 seconds, a new bot update shows saved text without restart. An ADMIN/non-owner must receive 403; missing CSRF/wrong Origin must fail.
6. Open two editors at the same revision; save in one and attempt the other. Expect 409 and refresh guidance. Reset selected keys only after confirmation; verify defaults and audit actor/time.
7. Explicitly sync commands; verify reported revision/status and Telegram's nine-command menu. A simulated failure in isolated QA must show FAILED and a safe retry action, while saved copy remains intact. Do not claim live sync from an HTTP save alone.
