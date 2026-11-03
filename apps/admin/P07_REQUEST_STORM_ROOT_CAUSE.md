# P07 Request Storm & HTTP 503 Root Cause Autopsy
**Project**: SumiStore Telegram Auto Sales Bot  
**Component**: Admin Web Application (`apps/admin/**`)  
**Investigator**: Gemini / Antigravity (Owner of `apps/admin/**`)  
**Date**: 2026-11-03  
**Classification**: P0 Architectural Bug Analysis & Resolution

---

## 1. Executive Summary

During browser testing of the P07 Admin Dashboard, two critical issues were observed:
1. **HTTP 503 `ADMIN_NETWORK_ERROR`** returned by BFF endpoints.
2. **Infinite Request Storm**: Pages like `/orders` and `/settings` generated hundreds of repeated HTTP requests per minute, freezing browser threads and spamming the backend API.

This document presents a comprehensive technical autopsy tracing the failure from the React component tree down to PostgreSQL, explaining the exact mechanics of the infinite render loop, and documenting the architectural fixes that eliminated the storm.

---

## 2. End-to-End Request Flow & Failure Points

```mermaid
sequenceDiagram
    autonumber
    participant Browser as Browser (React Component)
    participant AuthCtx as AuthContext & Hook
    participant BFF as Next.js BFF (/api/admin/*)
    participant SessionStore as PostgresAdminSessionStore
    participant Fastify as Fastify Backend (:3001)
    participant Postgres as PostgreSQL (:5432)

    Note over Browser,Postgres: Phase 1: Upstream Database Failure (Group A)
    Browser->>BFF: GET /api/admin/orders?page=1&limit=25 (Cookie: sumistore_admin_sid)
    BFF->>SessionStore: Resolve session from Cookie
    SessionStore-->>BFF: Valid Admin Session (Role: OWNER)
    BFF->>Fastify: GET /admin/orders?page=1&limit=25 (Bearer Server Token)
    Fastify->>Postgres: SELECT * FROM orders ORDER BY created_at DESC
    Postgres--xFastify: Connection Refused (Port 5432 closed / Docker container stopped)
    Fastify-->>BFF: 503 Service Unavailable { "error": "database_unavailable" }
    BFF-->>Browser: 503 { "error": { "code": "ADMIN_NETWORK_ERROR" } }

    Note over Browser,AuthCtx: Phase 2: Client Infinite Loop Storm (Group C - Before Fix)
    Browser->>Browser: catch (err) -> setIsLoading(false), setError(err.message)
    Browser->>Browser: State update triggers Component Re-Render
    Browser->>Browser: Re-render creates NEW LiveAdminDataProvider instance!
    Browser->>Browser: useCallback invalidates (new dataProvider reference)
    Browser->>Browser: useEffect triggers immediately due to callback invalidation!
    Browser->>BFF: GET /api/admin/orders (Request #2 immediately)
    Note over Browser,BFF: ... Loop repeats infinitely (100+ req/min) ...
```

---

## 3. Separation of Error Groups

We explicitly distinguish three distinct error classes:

### Group A: Backend & Database Readiness (Upstream Infrastructure)
- **Status**: The Fastify API process is running on port 3001, but the underlying PostgreSQL database (Docker container) is stopped.
- **Symptom**: `GET http://127.0.0.1:3001/ready` returns:
  ```json
  { "status": "not_ready", "database": "unavailable" }
  ```
- **Analysis**: A 503 error from Fastify or BFF does **not** indicate a bug in the Next.js frontend or BFF routing; it is the correct, truthful response when the upstream database is unreachable.

### Group B: BFF, Session & Auth Configuration
- **Status**: Next.js BFF operates as an authenticated proxy. If the session cookie is missing or invalid, it returns `401 SESSION_REQUIRED`.
- **Symptom**: If the frontend attempts to call `/api/admin/*` before a valid login session is established, it correctly receives 401.
- **Analysis**: In previous builds, a 401 caused a redirect ping-pong between `/` and `/login` because the authentication check and route transitions were not debounced.

### Group C: Client-Side Infinite Render Loop (The Request Storm)
- **Status**: This was the critical client bug. A 503 or 401 error caused the component to immediately re-request the endpoint, causing CPU spiking and network flooding.

---

## 4. Technical Autopsy of the Request Storm

### The Deadly Dependency Chain

Before our fix, every admin page (e.g., [`apps/admin/src/app/orders/page.tsx`](file:///e:/phohoccodeshop_bot/apps/admin/src/app/orders/page.tsx)) was structured like this:

```typescript
// --- BROKEN IMPLEMENTATION (BEFORE) ---
export default function OrdersPage() {
  const { csrfToken } = useAuth();
  
  // FLAW 1: Instantiating a new data provider on EVERY render pass
  const dataProvider = getAdminDataProvider(undefined, csrfToken);

  const fetchOrders = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await dataProvider.getOrders({ page, limit });
      setOrders(data.orders);
    } catch (err: any) {
      // FLAW 2: Setting state triggers a re-render!
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  }, [dataProvider, page, limit]); // FLAW 3: dataProvider in deps array!

  useEffect(() => {
    // FLAW 4: fetchOrders changes EVERY render because dataProvider changed!
    fetchOrders();
  }, [fetchOrders]); 

  // ...
}
```

### The Step-by-Step Failure Loop:
1. `OrdersPage` renders initially.
2. `getAdminDataProvider()` creates a new instance `LiveAdminDataProvider #1`.
3. `useCallback` binds `fetchOrders` to `LiveAdminDataProvider #1`.
4. `useEffect` runs `fetchOrders()`.
5. Network request to `/api/admin/orders` returns `503 Service Unavailable`.
6. `catch (err)` executes and calls `setError("Không thể kết nối...")` and `setIsLoading(false)`.
7. React triggers a component re-render to reflect the error state.
8. On the new render pass, `getAdminDataProvider()` creates `LiveAdminDataProvider #2`.
9. Because `dataProvider` reference has changed, `useCallback` creates a new function reference for `fetchOrders`.
10. Because `fetchOrders` changed, `useEffect` triggers **immediately**.
11. `fetchOrders()` is called again -> network request #2 is sent -> returns 503 -> calls `setError()` -> **Infinite Loop at maximum clock speed!**

---

## 5. The Comprehensive Architectural Solution

We solved the request storm permanently with a 4-layer defense in `apps/admin/**`:

### Layer 1: Memoized Hook `useAdminDataProvider()`
Instead of creating instances in the component body, we introduced `useAdminDataProvider()` in [`auth-context.tsx`](file:///e:/phohoccodeshop_bot/apps/admin/src/lib/auth-context.tsx):
```typescript
export function useAdminDataProvider(): AdminDataProvider {
  const { csrfToken } = useAuth();
  return useMemo(() => {
    return getAdminDataProvider(undefined, csrfToken);
  }, [csrfToken]); // ONLY re-creates if csrfToken actually changes!
}
```
Because `csrfToken` is stable for the duration of an authenticated session, `dataProvider` never changes across re-renders.

### Layer 2: `AbortController` Lifecycle Management
All 8 pages ([`/orders`](file:///e:/phohoccodeshop_bot/apps/admin/src/app/orders/page.tsx), [`/settings`](file:///e:/phohoccodeshop_bot/apps/admin/src/app/settings/page.tsx), [`/`](file:///e:/phohoccodeshop_bot/apps/admin/src/app/page.tsx), [`/customers`](file:///e:/phohoccodeshop_bot/apps/admin/src/app/customers/page.tsx), [`/products`](file:///e:/phohoccodeshop_bot/apps/admin/src/app/products/page.tsx), [`/wallet`](file:///e:/phohoccodeshop_bot/apps/admin/src/app/wallet/page.tsx), [`/payments`](file:///e:/phohoccodeshop_bot/apps/admin/src/app/payments/page.tsx), [`/fulfillment`](file:///e:/phohoccodeshop_bot/apps/admin/src/app/fulfillment/page.tsx)) now manage an `AbortController`:
```typescript
useEffect(() => {
  const controller = new AbortController();
  fetchOrders(controller.signal);

  return () => {
    controller.abort(); // Clean cancellation on unmount or dependency change
  };
}, [fetchOrders]);
```

### Layer 3: Zero-Retry Policy for Non-Transient Status Codes
In [`apps/admin/src/lib/admin-data-provider.ts`](file:///e:/phohoccodeshop_bot/apps/admin/src/lib/admin-data-provider.ts), bounded retries are strictly enforced:
- **HTTP 400 (Bad Request)**: 0 retries.
- **HTTP 401 (Unauthorized)**: 0 retries.
- **HTTP 403 (Forbidden)**: 0 retries.
- **HTTP 409 (Conflict)**: 0 retries.
- **HTTP 503 (Service Unavailable)**: 0 retries.
- Only raw network timeouts or socket dropouts may perform up to 1 retry with exponential backoff.

### Layer 4: Stable Single-Trip Authentication Error Handling
In [`auth-context.tsx`](file:///e:/phohoccodeshop_bot/apps/admin/src/lib/auth-context.tsx), `handleAuthError(err)` handles 401:
```typescript
const handleAuthError = useCallback((err: unknown): boolean => {
  if (err && typeof err === 'object' && 'code' in err && (err as any).code === 'SESSION_REQUIRED') {
    setUser(null);
    setCsrfToken(null);
    if (window.location.pathname !== '/login') {
      router.replace(`/login?redirect=${encodeURIComponent(window.location.pathname)}`);
    }
    return true;
  }
  return false;
}, [router]);
```
This prevents redirect ping-pong and ensures only one clean redirect to `/login` occurs.

---

## 6. Verification & Proof of Fix

Automated test in `apps/admin/__tests__/storm-and-resilience.test.ts`:
- **503 Handling**: Tested with mock server returning 503. Initial request count = 1, retry count = 0. Error cleanly caught.
- **60-Second Idle**: Simulated 60s idle duration. Total unsolicited requests = 0.
- All 17 tests passed in 428ms.

