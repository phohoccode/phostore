# Login and shared auth shell

Status: PASS_ACTIONS_ONLY; live-provider and full RBAC acceptance remain open.

## Inventory

| Control | Selector | Handler / request | Current evidence |
| --- | --- | --- | --- |
| Email | #email | form state, POST /api/admin/auth/login | Real account entered; login 200 |
| Password | #password | form state, same login POST | Real credential entered without saving trace |
| Show/hide password | button accessible name | input type toggle | PASS: browser interaction verified |
| Remember session | checkbox | local state only | PASS: persistent and session cookie behavior verified |
| Submit | button: Dang nhap he thong (Vietnamese) | login POST, redirect | OWNER login succeeds; local redirect validation verified |
| Help | Can tro giup? / dialog close / understood | modal state | PASS: close, Escape and confirmation verified |
| Session restore | reload / new tab | GET /api/admin/auth/session | PASS: same context and second tab verified |
| Logout | user menu | POST /api/admin/auth/logout | PASS: same context and second tab verified |
| Notifications / search / mobile menu | header controls | shared state/navigation | PASS: same context and second tab verified |

## Reproduction and mini-plan

1. Browser evidence confirms both session-cookie and persistent-cookie behavior without exposing credentials or token storage.
2. Keep the validated remember preference in the BFF contract while preserving server expiry, HttpOnly cookies and CSRF protections.
3. Restrict redirect to app-local paths and reject schemes, protocol-relative URLs, backslashes and login loops; browser coverage verifies this boundary.
4. No database schema change is required; cookie persistence and post-login navigation are covered by focused tests and browser runs.
5. Evidence stores only redacted request metadata and screenshots; raw HAR, storageState, cookies and credentials are excluded.

Current browser evidence: eleven action groups passed for login controls, session reload/new-tab behavior, safe external redirect rejection, both persistence states, logout and no token storage. Browser evidence is redacted in `.qa-artifacts/sequential-route-qa/auth/evidence.json` (ignored by Git). Expiration/rotation and a second RBAC account remain external acceptance gaps; provider fault recovery is covered as TEST_ONLY. Development StrictMode and rapid navigation cause aborted requests; counts are recorded.

AUTH-03: intermittent real login returned 403 ADMIN_ACCESS_DENIED (request 55fb2da8-b222-4017-bdf1-2be2acb9101b). API verifier collapsed provider timeout/errors into null/401, then BFF mapped these to access denied. Fault-injection integration tests prove provider 429/5xx, timeout and malformed data now fail closed as 503; genuine 401/403 remain denied. After API restart, browser login passed with both cookie persistence settings. Exact external cause of the original transient failure is not available from prior logs.

AUTH-04: provider outage handling now retains the authenticated cookie and surfaces a bounded retry state; browser fault injection and recovery passed as TEST_ONLY.
