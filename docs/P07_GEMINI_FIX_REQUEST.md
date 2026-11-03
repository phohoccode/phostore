# P07 Gemini fix request

These are concrete security blockers found in the current `apps/admin/**` source. Codex does not edit those files.

1. Replace `apps/admin/src/lib/auth-context.tsx` DEMO default and `sessionStorage` token persistence with a server-owned HttpOnly session using `@sumistore/admin-server` `AdminSessionManager`.
2. Replace `apps/admin/src/app/api/admin/[...path]/route.ts` generic proxy. It currently accepts browser `Authorization`, forwards arbitrary path/method, and includes an upstream error detail. Use the allowlisted wrappers in `docs/P07_AUTH_BFF_CONTRACT.md`.
3. Add real Supabase SSR login/callback/refresh/logout and backend membership verification. UI role labels must never authorize access.
4. Add exact Origin/CSRF checks for PATCH/POST, JSON/body limits and no-store dynamic private pages. Do not serialize access/refresh tokens or private DTOs into client HTML.
5. Replace `MockAdminDataProvider`/`mock-dashboard` selection in real mode with the P07 SDK methods. Keep fixtures only behind an explicit, visibly labelled demo/test route.
6. Add browser tests for anonymous 401/redirect, non-admin 403, cookie expiry/revocation, CSRF/origin/path traversal and browser JS token absence. Report redacted traces in `apps/admin/P07_UI_HANDOFF.md`.
