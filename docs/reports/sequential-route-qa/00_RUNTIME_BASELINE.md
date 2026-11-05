# Runtime baseline

Date: 2026-11-05 (Asia/Ho_Chi_Minh). Work in progress; no production acceptance.

- Workspace: E:/phohoccodeshop_bot; branch main, HEAD 6336719, two commits ahead of origin/main.
- Pre-existing user edit: apps/admin/src/components/AdminHeader.tsx hides the subtitle and loading badge. Preserve it.
- Local listeners observed: Admin 3000, API 3001, Docker PostgreSQL 54329. PostgreSQL was restarted and test suites rerun successfully.
- Admin typecheck passed after repairing an incomplete Clock import from the preceding work.
- Chrome DevTools page 2, isolated context sequential-route-qa: real UI login succeeded with OWNER role. POST /api/admin/auth/login 200; subsequent overview and order-list GETs 200. No auth bypass used.
- Earlier native browser tool failed URL verification. Current Chrome DevTools can access the explicitly requested localhost app.
- Browser request bodies, cookies, authorization headers, auth response bodies and credentials must not be saved in evidence. Trace/video disabled during authentication.
- Unit/integration test results are separate from browser and live-provider acceptance.

Settings persistence, payment server-side search, customer detail read-back and order sorting are covered by targeted tests and browser evidence. A consented supplier read-only diagnostic completed against products, categories, balance and orders with redacted summaries. Live Telegram, payOS write and supplier-write acceptance remains intentionally unverified.
