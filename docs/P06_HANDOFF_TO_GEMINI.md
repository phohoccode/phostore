
# P06 handoff to Gemini

## Read first

1. docs/P06_ADMIN_CROSSCHANNEL_AUDIT.md
2. docs/P06_ADMIN_INTEGRATION_API_CONTRACT.md
3. docs/P06_ADMIN_API_INVENTORY.md and docs/P06_AUTH_SECURITY.md
4. packages/contracts/src/admin.ts and packages/admin-server/src/index.ts
5. apps/api/src/admin-read-routes.ts and apps/api/src/admin-read-model.ts
6. apps/admin/src/app/api/admin/[...path]/route.ts and P07 reports

## Route impact

The Orders BFF forwards optional channel and dateField fields. channel is TELEGRAM_QR, TELEGRAM_STARS, WEBSITE or UNKNOWN. dateField is createdAt or paidAt. The DTO now includes nullable paidAt. Existing callers remain compatible because createdAt is the default. Use URLSearchParams and let the API validate values; do not implement client-side filtering or mock totals.

## UI rules

- Render TELEGRAM, WEBSITE and UNKNOWN from server values; ALL means omit channel.
- Render paidAt=null as missing confirmation, never as createdAt.
- Keep TEST/LIVE/UNKNOWN and stale/error/no-access states distinct.
- Show action controls only when returned capabilities enable them.
- Customer session, linked Telegram identity and browser role headers never grant Admin access.
- Keep no-store, same-origin BFF and CSRF behavior.
- Never put bearer tokens, service-role keys or private DTOs in Client Component props, HTML, browser storage or analytics.

## Codex-owned files

- packages/contracts/src/admin.ts: paidAt and channel alias
- packages/admin-server/src/index.ts: typed order query fields
- apps/api/src/admin-read-routes.ts: query validation
- apps/api/src/admin-read-model.ts: channel/date predicates and paidAt mapping
- apps/admin/src/app/api/admin/[...path]/route.ts: forward fields
- apps/api/src/admin-read.test.ts: isolated regression

Do not redesign or overwrite the Gemini-owned customer UI changes currently in the worktree:

- apps/admin/src/components/customer-auth/account-overview.tsx
- apps/admin/src/components/customer-auth/account-shell.tsx
- apps/admin/src/components/customer-auth/customer-header.tsx
- apps/admin/src/app/account/**
- apps/admin/src/lib/customer-dashboard-client.ts

## QA after UI work

Use approved isolated fixtures only. Run login/session/logout, dashboard, orders channel/date filters, payment/fulfillment reads, customer identity redaction, catalog version conflict, desktop/mobile, 401/403/503 and navigation across /, /account/* and /admin/*. Capture redacted Browser/DevTools Network evidence. Browser and live-provider PASS must not be claimed without actual execution.
