# Login and shared auth shell

Status: IN_PROGRESS.

## Inventory

| Control | Selector | Handler / request | Current evidence |
| --- | --- | --- | --- |
| Email | #email | form state, POST /api/admin/auth/login | Real account entered; login 200 |
| Password | #password | form state, same login POST | Real credential entered without saving trace |
| Show/hide password | button accessible name | input type toggle | Pending dummy-value interaction |
| Remember session | checkbox | local state only | FAIL: login body omits preference; persistent cookies always issued |
| Submit | button: Dang nhap he thong (Vietnamese) | login POST, redirect | OWNER login succeeds; redirect validation pending |
| Help | Can tro giup? / dialog close / understood | modal state | Pending complete interaction |
| Session restore | reload / new tab | GET /api/admin/auth/session | Pending |
| Logout | user menu | POST /api/admin/auth/logout | Pending |
| Notifications / search / mobile menu | header controls | shared state/navigation | Pending |

## Reproduction and mini-plan

1. Browser login request 42 returned 200. Sanitized inspection: rememberMe absent, Max-Age present, HttpOnly present. Source confirms checkbox only changes local React state.
2. Pass a validated boolean through UI, auth context and BFF. For unchecked preference, omit cookie Max-Age while keeping server expiry and all authentication/CSRF protections. Keep checked behavior and configured TTL.
3. Restrict redirect to app-local paths; reject schemes, protocol-relative URLs, backslashes and login loops. Add focused tests and browser checks using a harmless external destination.
4. Risk: cookie persistence and post-login navigation. No database schema change required. Roll back only these changes if regression occurs.
5. Add repeatable browser evidence capture with safe request metadata only. No raw HAR, storageState, cookies or credentials on disk.

Current browser evidence: nine action groups passed for login controls, session reload/new-tab behavior, safe external redirect rejection, both persistence states, logout and no token storage. Browser evidence is redacted in `.qa-artifacts/sequential-route-qa/auth/evidence.json` (ignored by Git). This is not full route acceptance: expiration/rotation, RBAC accounts, fault recovery and complete shared controls remain outstanding. Development StrictMode and rapid navigation cause aborted requests; counts are recorded, with no idle polling claim yet.

AUTH-03: intermittent real login returned 403 ADMIN_ACCESS_DENIED (request 55fb2da8-b222-4017-bdf1-2be2acb9101b). API verifier collapsed provider timeout/errors into null/401, then BFF mapped these to access denied. Fault-injection integration tests prove provider 429/5xx, timeout and malformed data now fail closed as 503; genuine 401/403 remain denied. After API restart, browser login passed with both cookie persistence settings. Exact external cause of the original transient failure is not available from prior logs.

AUTH-04: source inspection found session bootstrap treats service errors as logged out. Mini-plan: retain error state, show existing ErrorState with bounded manual retry; do not clear a valid server cookie or redirect on 503. Test browser fault interception separately as TEST_ONLY, then recover through the real session endpoint.
