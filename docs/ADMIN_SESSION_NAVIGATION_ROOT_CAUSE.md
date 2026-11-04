# Admin session navigation root cause

## Source-level finding

`AdminAuthProvider` starts the `/api/admin/auth/session` cookie probe asynchronously, while `AdminShell` previously allowed protected page children to mount during `status === 'loading'`. Those pages could begin BFF GETs before the browser session probe completed. A real cookie should still authorize the request, but an expired/rotated cookie or a concurrent bootstrap failure could produce `ADMIN_AUTH_REQUIRED`; `handleAuthError` immediately changed the provider to unauthenticated and navigated to login. Multiple page requests could therefore trigger competing redirects. This explains why a hard reload could appear to repair the state by rerunning the bootstrap in a new render lifecycle.

The browser trace requested by the audit could not be collected in this environment because an authenticated browser session was unavailable. The finding above is based on the source race and existing BFF/session tests; it is not reported as a browser E2E PASS.

## Fixes

- `handleAuthError` ignores a 401 while the initial session probe is still `loading`, allowing the authoritative cookie probe to settle the state.
- Redirects are single-flight through `authRedirectingRef` and use `router.replace`, avoiding redirect/history loops. Login also relies on the authenticated state transition for one replacement navigation instead of issuing a second push.
- The session endpoint now returns a redacted 503 `AUTH_DATABASE_UNAVAILABLE` when its session store fails. It no longer converts infrastructure failure into `{ authenticated: false }` and a misleading login redirect.
- `getSession` only treats an absent/invalid session as anonymous; session-store/configuration failures propagate to the route handler and remain fail-closed.

## Security invariants retained

The browser never receives an access or refresh token. BFF requests still use the HttpOnly session cookie, server-side bearer forwarding, `no-store`, Origin/CSRF checks for mutations, active database membership and the existing 401/403 distinction. No reload workaround, browser bearer injection, local/session storage, role self-assertion or fake session was added.
