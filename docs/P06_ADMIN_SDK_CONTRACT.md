# P06 Admin server SDK contract

Status: v0, Codex-owned backend contract. The package is server-only and does not modify or import `apps/admin/**`.

## Install and import

The workspace package is already linked by `pnpm install`:

```ts
import {
  AdminServerAuthError,
  AdminServerApiError,
  createAdminServerClient,
  type AdminSessionSource,
} from '@sumistore/admin-server';
```

The package depends only on `@sumistore/contracts`. It has no Next, React, Supabase service-role or browser dependency. Do not import it from a Client Component. `createAdminServerClient` throws if evaluated in a browser runtime.

## Session boundary

The SDK accepts a small adapter so the app can choose its installed Supabase SSR version without coupling this package to Next. The adapter must read a Supabase user session from an HttpOnly, Secure, SameSite cookie-backed server session:

```ts
const session: AdminSessionSource = {
  async getAccessToken() {
    const { data: { session } } = await supabaseServer.auth.getSession();
    return session?.access_token
      ? { accessToken: session.access_token, expiresAt: session.expires_at }
      : null;
  },
  async refresh() {
    const { data: { session } } = await supabaseServer.auth.refreshSession();
    return session?.access_token ? { accessToken: session.access_token, expiresAt: session.expires_at } : null;
  },
  async signOut() { await supabaseServer.auth.signOut(); },
};
```

`getAdminSession(source)` only validates a safe bearer-token shape. `requireAdmin(source)` only proves a session token is present. `client.requireAdmin()` additionally calls `/admin/catalog/health`; the API's Supabase verification plus active `admin_users` OWNER/ADMIN membership is the authority. Never infer role from email, `user_metadata`, a browser header or a UI mode. Never put the service-role key or access token in client HTML/localStorage/sessionStorage.

## Client construction and methods

```ts
const admin = createAdminServerClient({
  apiOrigin: process.env.ADMIN_API_ORIGIN ?? 'http://127.0.0.1:3001',
  session,
  timeoutMs: 5000,
  maxGetRetries: 1,
});

await admin.requireAdmin();
const products = await admin.getCatalogProducts({ page: 1, limit: 25 });
const updated = await admin.updateCatalogProduct(productId, {
  version: products.items[0].version,
  salePriceVnd: 50000,
  isPublished: false,
});
const start = await admin.startCatalogSync({ kind: 'FULL' });
let run = await admin.getCatalogSyncRun(start.id);
```

Exact public methods:

| Group | Exports |
|---|---|
| Session | `getAdminSession`, `requireAdmin`, `signOutAdmin`, `AdminServerClient.getAdminSession`, `.requireAdmin`, `.signOut` |
| Catalog | `getCatalogCategories`, `getCatalogProducts`, `getCatalogProduct`, `updateCatalogProduct`, `startCatalogSync`, `getCatalogSyncRun`, `getWallet`, `getCatalogHealth` |
| Payments | `listPayments`, `getPayment`, `getPaymentHealth`, `getPaymentMetrics`, `getPaymentReconciliation` |
| Fulfillment | `listFulfillments`, `getFulfillment`, `getFulfillmentHealth`, `getFulfillmentMetrics`, `getFulfillmentReconciliation` |
| P07 reads | `listOrders`, `getOrder`, `listCustomers`, `getCustomer`, `getOverview`, `getSettings` |

The path and DTO for the P06 methods are listed in [P06_ADMIN_API_INVENTORY.md](P06_ADMIN_API_INVENTORY.md); P07 read methods are specified in [P07_CONTRACT_READY.md](P07_CONTRACT_READY.md). There are still no SDK methods for refund, force-paid, supplier POST retry, delivery retry, acknowledge or decrypt.

## Transport and errors

The SDK sends `Authorization: Bearer <session access token>`, `Accept: application/json`, a request ID, `cache: 'no-store'` and `redirect: 'error'`. The API origin must be an explicit local HTTP origin or HTTPS origin; credentials/query/hash in the origin are rejected. GET may retry at most the configured 0–2 times for network/429/5xx responses, with a bounded `Retry-After`; PATCH/POST are never retried. A GET may refresh the server session once after 401. A PATCH/POST 401 stops immediately.

Errors are safe `AdminServerApiError { code, statusCode, requestId }` or `AdminServerAuthError { code:'ADMIN_AUTH_REQUIRED', statusCode:401, requestId }`. Provider bodies, SQL, credentials and response payloads are never copied into an exception. A 409 `STALE_PRODUCT_VERSION` must refetch and ask the operator to resolve the conflict; the SDK never overwrites blindly. A sync POST's 202 only means `RUNNING`; callers must poll the returned ID and inspect `SUCCEEDED`/`FAILED`.

## Next integration contract

Gemini should keep `/app/api/**` as a same-origin BFF only if it uses server cookies and forwards a server-read access token. Each private page must be dynamic/no-store and server-guarded before rendering private data. A mutation Server Action must validate the exact Zod patch, enforce same-origin `Origin`/CSRF protection, call the SDK with the current `version`, and return only a safe DTO/error. Do not expose this package's token-returning helpers to Client Components. UI `DEMO`, `LOCAL_REAL_READ` and `TEST_WORKFLOW` labels are presentation modes; they are not authorization or proof of provider connectivity.
