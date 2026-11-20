import { createRuntimePool } from '@sumistore/database/pool';
import { createDatabaseReadiness } from '@sumistore/database/readiness';
import { loadFulfillmentKeyring } from '@sumistore/security';
import { customerFrontendOrigin } from '@sumistore/customer';
import './workspace-env';
let check: ReturnType<typeof createDatabaseReadiness> | undefined;
function readinessTimeoutMs() {
  const parsed = Number(process.env.READY_TIMEOUT_MS ?? 5000);
  return Number.isSafeInteger(parsed) && parsed >= 100 && parsed <= 10000 ? parsed : 5000;
}
function createCheck() {
  const timeoutMs = readinessTimeoutMs();
  const pool = createRuntimePool(
    process.env,
    {
      connectionTimeoutMillis: timeoutMs,
      query_timeout: timeoutMs,
      allowExitOnIdle: true,
    },
    'admin',
  );
  pool.on('error', () =>
    console.error(JSON.stringify({ service: 'admin', code: 'DB_UNAVAILABLE' })),
  );
  return createDatabaseReadiness(pool, { timeoutMs, role: 'admin' });
}
export async function adminReadiness() {
  try {
    check ??= createCheck();
    await check();
    const response = await fetch(
      new URL('/ready', process.env.ADMIN_API_ORIGIN || process.env.INTERNAL_API_BASE_URL),
      {
        signal: AbortSignal.timeout(Math.min(10000, readinessTimeoutMs() + 2000)),
        cache: 'no-store',
      },
    );
    if (!response.ok) throw new Error();
    if (
      !process.env.ADMIN_SESSION_ENCRYPTION_KEY_BASE64 ||
      !process.env.SUPABASE_URL ||
      !(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)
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
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    const errorCode =
      error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
        ? error.code
        : undefined;
    console.error(
      JSON.stringify({
        service: 'admin',
        code: 'READINESS_FAILED',
        reason:
          errorCode ||
          ([
            'DB_SCHEMA_NOT_READY',
            'SELF_SIGNED_CERT_IN_CHAIN',
            'ECONNREFUSED',
            'ETIMEDOUT',
          ].includes(message)
            ? message
            : 'unavailable'),
      }),
    );
    return Response.json(
      { status: 'not_ready', service: 'admin' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
