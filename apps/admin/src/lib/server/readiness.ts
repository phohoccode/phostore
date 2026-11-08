import { createRuntimePool } from '@sumistore/database/pool';
import { createDatabaseReadiness } from '@sumistore/database/readiness';
import { loadFulfillmentKeyring } from '@sumistore/security';
import { customerFrontendOrigin } from '@sumistore/customer';
let check: ReturnType<typeof createDatabaseReadiness> | undefined;
function createCheck() {
  const pool = createRuntimePool(process.env, {
    connectionTimeoutMillis: 1500,
    query_timeout: 1500,
    allowExitOnIdle: true,
  });
  pool.on('error', () =>
    console.error(JSON.stringify({ service: 'admin', code: 'DB_UNAVAILABLE' })),
  );
  return createDatabaseReadiness(pool, { timeoutMs: 1500, role: 'admin' });
}
export async function adminReadiness() {
  try {
    check ??= createCheck();
    await check();
    const response = await fetch(
      new URL('/ready', process.env.ADMIN_API_ORIGIN || process.env.INTERNAL_API_BASE_URL),
      { signal: AbortSignal.timeout(2000), cache: 'no-store' },
    );
    if (!response.ok) throw new Error();
    if (
      !process.env.ADMIN_SESSION_ENCRYPTION_KEY_BASE64 ||
      !process.env.SUPABASE_URL ||
      !process.env.SUPABASE_SERVICE_ROLE_KEY
    )
      throw new Error();
    customerFrontendOrigin(process.env.CUSTOMER_WEB_BASE_URL);
    const sessionKey = process.env.ADMIN_SESSION_ENCRYPTION_KEY_BASE64;
    if (Buffer.from(sessionKey, 'base64').length !== 32 && !/^[a-f0-9]{64}$/i.test(sessionKey))
      throw new Error();
    const configured = Boolean(
      process.env.FULFILLMENT_KEYRING_FILE || process.env.FULFILLMENT_ENCRYPTION_KEY_BASE64,
    );
    if (configured) loadFulfillmentKeyring(process.env);
    return Response.json(
      {
        status: 'ready',
        service: 'admin',
        capabilities: { p10Zip: configured ? 'CONFIGURED' : 'DISABLED' },
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return Response.json(
      { status: 'not_ready', service: 'admin' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
