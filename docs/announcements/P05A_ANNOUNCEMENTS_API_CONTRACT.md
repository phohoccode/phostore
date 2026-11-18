# PhoStore P05A announcements API contract

Implemented on Fastify API V1. The public endpoint is anonymous; Admin endpoints require the existing Supabase Auth session, backend `admin_users` membership and OWNER/ADMIN role. Admin BFF mutations additionally require same-origin and session-bound CSRF.

## Endpoints

`GET /public/announcements?placement=BAR|CENTER|MODAL&limit=25&cursor=...`

Response envelope:

```json
{"data":{"items":[{"id":"uuid","title":"Bảo trì","body":"...","kind":"MAINTENANCE","placements":["BAR","CENTER"],"priority":10,"startsAt":"2026-11-18T00:00:00.000Z","endsAt":null,"ctaLabel":"Xem sản phẩm","ctaUrl":"/products","revision":1,"createdAt":"2026-11-17T00:00:00.000Z","publishedAt":"2026-11-17T00:00:00.000Z"}],"nextCursor":null,"serverTime":"2026-11-18T00:00:00.000Z"},"requestId":"..."}
```

Only `PUBLISHED` rows with `starts_at <= now()` and no future `ends_at` are returned. Ordering is `priority DESC, published_at DESC, starts_at DESC, id DESC`; the cursor is opaque and bounded to 100 rows. The API sets `Cache-Control: no-store`.

The shared Next app also exposes `GET /api/announcements` as a no-store public proxy for the customer UI; it forwards the same query and response envelope.

Admin routes:

- `GET /admin/announcements?page=1&limit=25&status=&kind=&placement=&search=`
- `GET /admin/announcements/:id`
- `POST /admin/announcements` creates a DRAFT. Body follows `AnnouncementInput`.
- `PATCH /admin/announcements/:id` updates content and requires `{revision}`. A stale revision returns `409 ANNOUNCEMENT_CONFLICT`; visible edits increment `revision`.
- `POST /admin/announcements/:id/publish` publishes immediately or schedules by the existing `startsAt`.
- `POST /admin/announcements/:id/archive` hides it immediately without deleting history.

Admin DTO adds `status`, computed `computedState` (`DRAFT`, `SCHEDULED`, `ACTIVE`, `EXPIRED`, `ARCHIVED`), `updatedAt`, `createdBy`, and `updatedBy`.

`kind` is `INFO | PROMOTION | MAINTENANCE | IMPORTANT`; `placements` is a non-empty subset of `BAR | CENTER | MODAL`. Title is 1–160 chars, body 1–10000 chars, priority -1000..1000. CTA label and URL are paired; URL must be an internal absolute path beginning with one `/` and cannot contain a scheme or protocol-relative prefix.

| Stored status | Time condition | Computed state | Public |
|---|---|---|---|
| DRAFT | any | DRAFT | no |
| PUBLISHED | starts in future | SCHEDULED | no |
| PUBLISHED | active window | ACTIVE | yes |
| PUBLISHED | end reached | EXPIRED | no |
| ARCHIVED | any | ARCHIVED | no |

BAR, CENTER and MODAL share one row and revision. Client dismissal/read state is local (`announcement:{id}:v{revision}`); the backend does not store receipts. The UI can request each placement using the same endpoint. MODAL selection and payment-modal collision handling remain client responsibilities.

Migrations: `supabase/migrations/0056_announcements.sql`, `0057_announcements_constraints.sql`, and `0058_announcements_publish_invariant.sql` (forward-only; not run against production by this change).

Files added/changed: migration, contracts DTOs, API service/routes/registration, Admin server SDK, Admin BFF read/mutation branches, audit and tests. Validation run: contracts, API, Admin server and Admin app typechecks pass; announcement schema tests are included. No production migration/deploy or live supplier/payment operation was performed.
