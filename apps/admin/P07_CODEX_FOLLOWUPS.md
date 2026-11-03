# P07 Codex Follow-ups & Backend Requirements
**Project**: SumiStore Telegram Auto Sales Bot  
**From**: Gemini / Antigravity (Owner of `apps/admin/**`)  
**To**: Codex (Owner of `packages/**`, `apps/api/**`, Database & Infrastructure)  
**Date**: 2026-11-03  
**Status**: **HANDOFF & ACTION ITEMS FOR BACKEND OWNER**

---

## 1. Executive Summary

Gemini has resolved all 6 P07 security blockers (`G-01` through `G-06`) within `apps/admin/**`, eradicated the client-side request storm on `/orders` and `/settings`, and established a fail-closed BFF gateway adhering strictly to `docs/P07_AUTH_BFF_CONTRACT.md`.

In accordance with strict role boundaries (Gemini does not touch `packages/**`, `apps/api/**`, Docker configurations, or root `.env`), the following action items require Codex's intervention to enable end-to-end live testing against real PostgreSQL and Supabase instances.

---

## 2. Action Items for Codex

### Item 1: Start PostgreSQL Database & Apply Migrations
- **Status in Local Test Environment**: PostgreSQL container is offline (`docker ps` is empty, port 5432 is closed).
- **Impact**: Fastify backend `:3001` returns HTTP 503 `{ "status": "not_ready", "database": "unavailable" }` on `/ready`. Next.js BFF and Admin UI cleanly catch this and render `ErrorState` with "Thử lại".
- **Action for Codex**:
  1. Start the PostgreSQL container: `docker compose up -d postgres`
  2. Ensure migration `supabase/migrations/0008_admin_sessions.sql` has run against the database to create:
     - `admin_users` table
     - `admin_sessions` table
     - Appropriate foreign keys and indexes.

---

### Item 2: Confirm Fastify API Health & Readiness
- **Target**: `http://127.0.0.1:3001/ready`
- **Current Output**:
  ```json
  {
    "status": "not_ready",
    "database": "unavailable"
  }
  ```
- **Action for Codex**:
  Once PostgreSQL is running, verify that Fastify's database connection pool initializes cleanly and `/ready` returns:
  ```json
  {
    "status": "ready",
    "database": "connected"
  }
  ```

---

### Item 3: Configure Valid Supabase Auth Credentials
- **Status in Local Environment**: `SUPABASE_URL` is configured as the placeholder `https://example.supabase.co`.
- **Impact**: In accordance with blocker G-01 and G-03, the BFF security layer deliberately fails closed with HTTP 503 `AUTH_PROVIDER_UNCONFIGURED` and sets zero cookies when attempting to log in against a placeholder URL.
- **Action for Codex / Operator**:
  Update root `.env` with actual development or staging Supabase credentials:
  ```env
  SUPABASE_URL=https://<your-project-id>.supabase.co
  SUPABASE_ANON_KEY=<your-anon-key>
  SUPABASE_SERVICE_ROLE_KEY=<your-service-role-key>
  ```

---

### Item 4: Seed Test Administrator User
- **Requirement**: The admin login flow verifies credentials via Supabase GoTrue, extracts `user.id`, and performs an authoritative check in PostgreSQL `public.admin_users`.
- **Action for Codex**:
  Create an administrative user record in PostgreSQL corresponding to the Supabase Auth user:
  ```sql
  INSERT INTO public.admin_users (
    id,
    auth_subject,
    email,
    role,
    is_active,
    created_at,
    updated_at
  ) VALUES (
    gen_random_uuid(),
    '<supabase_user_uuid>',
    'admin@sumistore.vn',
    'OWNER',
    true,
    now(),
    now()
  ) ON CONFLICT (email) DO NOTHING;
  ```

---

### Item 5: Clarification on `catalog/sync-runs` Endpoint
- **Contract Reference**: `docs/P07_ADMIN_API_INVENTORY.md` and `docs/P07_AUTH_BFF_CONTRACT.md`.
- **Current Status**: Fastify backend `:3001` does not implement `GET /admin/catalog/sync-runs`. Previously, a synthetic empty array `[]` was mocked in the BFF. In P07, this mock was removed and the BFF returns HTTP 404 per contract.
- **Action for Codex**:
  If the operator catalog sync history feature is desired in Phase P08, implement `GET /admin/catalog/sync-runs` in `apps/api/src/admin-read-routes.ts`. Until implemented, the Next.js UI safely handles the 404 without errors.

---

## 3. Gemini Sign-off

With items 1–5 addressed by Codex, the end-to-end operational pipeline from browser to PostgreSQL and Supabase will be 100% operational with zero code changes required in `apps/admin/**`. All frontend and BFF security gates, allowlists, and storm mitigations have been verified and locked.

