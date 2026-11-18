# P05A current state audit

- API: Fastify V1 in `apps/api`; public routes are registered by `registerPublicRoutes`, admin routes are under `/admin` and protected by `verifyAdmin` (Supabase Auth subject + `admin_users` OWNER/ADMIN).
- Database: PostgreSQL migrations are additive files in `supabase/migrations`, applied by `packages/database/src/migrate.ts`; migration `0055_supplier_sales_switch.sql` is the current latest migration.
- Admin settings/content patterns: settings use JSONB rows with server-side env fallback and owner-only writes; bot content has a repository/service and Admin BFF allowlist branches. `packages/admin-server` is the server-only typed SDK.
- Security: API sets `no-store`; Admin BFF uses HttpOnly session, exact Origin and session-bound CSRF for mutations, body limits and explicit route branches. API admin routes derive role from backend membership, never client input.
- Similar modules reviewed: `settings`, `bot-content`, catalog supplier routes. There is no existing global announcement/notice model; customer notices are fulfillment-specific and are not reusable for this global feature.
- Planned files: migration `0056_announcements.sql`; `packages/contracts/src/announcements.ts` and export; `apps/api/src/announcements.ts`, `announcements-routes.ts`, server/index registration; `packages/admin-server/src/index.ts`; Admin BFF read/mutation branches; tests and API contract docs.
- Scope boundary: no production migration/deploy, no payment/supplier/order changes, no runtime mock data. Public visibility will be computed by PostgreSQL time predicates and the public route will return only safe DTO fields.
