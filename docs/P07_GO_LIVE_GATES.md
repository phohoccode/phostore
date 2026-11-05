# P07 Go-Live Gates

Date: 2026-11-03

| Gate | Status | Blocking condition | Responsible completion |
|---|---|---|---|
| A — Admin authentication and authorization | **FAIL / CRITICAL** | Password-anything/token fallback, role inferred from email, session-store/membership fail-open in `apps/admin/**` | Gemini removes G-01..G-03; operator supplies a real Supabase test account and active local `admin_users`; Codex reruns API/browser matrix |
| B — Runtime mock removal | **FAIL** | Synthetic sync list, demo action handlers, fabricated bot ONLINE/time/default badges | Gemini removes G-04..G-05; Codex reruns source/bundle audit |
| C — API/Admin/Bot/Worker E2E | **PARTIAL / BLOCKED** | Backend TEST suites and live GET pass; Admin tests 7/10; no approved product, live Telegram, payOS or supplier fulfillment proof | Gemini fixes UI; operator approves one product and a private Telegram test; separate provider approvals remain required |
| D — Docker/VPS readiness | **PARTIAL / BLOCKED** | Production image/Compose/nginx scaffold builds and interpolates, but complete runtime smoke, real secret injection, backup/rollback drill and deployment sign-off are missing | Platform/operator validates the stack and rollback path; no remote deployment is authorized by this audit |

## Commerce release gates

- Telegram digital-goods payment remains `PLATFORM_COMPLIANCE_BLOCKED` until the channel/payment decision is approved.
- `PAYMENT_RUNTIME_MODE`, `PURCHASE_RUNTIME_MODE` and live supplier POST remain disabled.
- A live GET is connectivity evidence only. It does not authorize payment, supplier purchase, refund or Telegram secret delivery.
- Before a commercial launch, record a reviewed migration/backup/rollback plan, provider idempotency/history guarantees, resale rights, monitoring and an operator-approved transaction window.

## Operator checklist after fixes

1. Provision secrets through a secret manager; never commit or paste them into logs.
2. Configure Supabase Auth test account and active `admin_users` membership.
3. Run the Admin browser matrix and capture redacted HTTP/DB evidence.
4. Approve exactly one local catalog product through versioned PATCH; verify bot preview uses shop price and no supplier fields.
5. Run only intercepted TEST payment/fulfillment scenarios unless a separate written approval authorizes a real transaction.
6. Validate the production Compose/reverse proxy stack, `/health`, `/ready`, graceful restart, backup and rollback.
7. Have the operator sign off each gate; this document must remain NO-GO while any blocker is open.
