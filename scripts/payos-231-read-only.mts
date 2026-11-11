/** Read-only audit of the one incident code. No create/cancel/refund operation. */
import { createHash } from 'node:crypto';
import { loadEnvFile } from '../packages/config/src/index.js';
import { createRuntimePool } from '../packages/database/src/pool.js';
import {
  liveSdk,
  LiveQrPayosAdapter,
  PayosProviderError,
  payosMerchantFingerprint,
} from '../packages/payos/src/p04.js';

loadEnvFile();
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const code = 1000000001;
const env = process.env;
const baseURL = env.PAYOS_BASE_URL || 'https://api-merchant.payos.vn';
let dbFingerprint: string | null = null;
try {
  const u = new URL(env.DATABASE_URL || '');
  dbFingerprint = digest(
    `database-target:v1:${u.hostname}:${u.port || '5432'}:${u.pathname}:${u.username}`,
  );
} catch {
  /* Only presence and fingerprints leave this tool. */
}
console.log(
  JSON.stringify({
    event: 'payos.audit.runtime_metadata',
    appEnv: env.APP_ENV || 'development',
    paymentRuntimeMode: env.PAYMENT_RUNTIME_MODE || 'disabled',
    dbFingerprint,
    merchantFingerprint: env.PAYOS_CLIENT_ID
      ? payosMerchantFingerprint(baseURL, env.PAYOS_CLIENT_ID)
      : null,
    credentialFingerprint:
      env.PAYOS_CLIENT_ID && env.PAYOS_API_KEY && env.PAYOS_CHECKSUM_KEY
        ? digest(
            `payos-credentials:v1:${env.PAYOS_CLIENT_ID}:${env.PAYOS_API_KEY}:${env.PAYOS_CHECKSUM_KEY}`,
          )
        : null,
    configured: {
      database: Boolean(env.DATABASE_URL),
      clientId: Boolean(env.PAYOS_CLIENT_ID),
      apiKey: Boolean(env.PAYOS_API_KEY),
      checksumKey: Boolean(env.PAYOS_CHECKSUM_KEY),
    },
  }),
);
if (!process.argv.includes('--metadata-only')) {
  let pool: ReturnType<typeof createRuntimePool> | undefined;
  try {
    pool = createRuntimePool(env);
    const c = await pool.connect();
    try {
      await c.query('BEGIN READ ONLY');
      await c.query("SET LOCAL statement_timeout='5000ms'");
      const seq = await c.query(`SELECT last_value::text,is_called,
        (last_value::numeric + CASE WHEN is_called THEN 1 ELSE 0 END)::text AS next_code
        FROM payos_order_code_seq`);
      const maxima = await c.query(`SELECT
        (SELECT max(order_code)::text FROM payment_intents) AS intent_max,
        (SELECT max(payos_order_code)::text FROM payments) AS payment_max`);
      const rows = await c.query(
        `SELECT i.id AS intent_id,i.order_id,i.status,i.mode,
        i.order_code::text,p.payos_order_code::text,p.payos_payment_link_id,
        p.amount_vnd::text,p.status AS payment_status,o.payment_state,
        i.qr_payload IS NOT NULL AS has_qr,i.checkout_url IS NOT NULL AS has_checkout,
        i.created_at FROM payment_intents i JOIN payments p ON p.id=i.payment_id
        JOIN orders o ON o.id=i.order_id WHERE i.order_code=$1 OR p.payos_order_code=$1`,
        [code],
      );
      const events = await c.query(
        `SELECT e.kind,e.previous_status,e.next_status,e.created_at
        FROM payment_events e JOIN payment_intents i ON i.id=e.intent_id
        WHERE i.order_code=$1 ORDER BY e.created_at LIMIT 30`,
        [code],
      );
      const orphanPayments = await c.query(
        `SELECT p.id,p.order_id,p.payos_order_code::text,p.status
        FROM payments p WHERE p.payos_order_code=$1 AND NOT EXISTS
        (SELECT 1 FROM payment_intents i WHERE i.payment_id=p.id)`,
        [code],
      );
      await c.query('COMMIT');
      console.log(
        JSON.stringify({
          event: 'payos.audit.database',
          orderCode: code,
          sequence: seq.rows[0],
          maxima: maxima.rows[0],
          bindings: rows.rows,
          events: events.rows,
          paymentsWithoutIntent: orphanPayments.rows,
        }),
      );
    } finally {
      c.release();
    }
  } catch {
    console.log(
      JSON.stringify({
        event: 'payos.audit.database',
        outcome: 'UNVERIFIED',
        reason: 'READ_ONLY_QUERY_UNAVAILABLE',
      }),
    );
    process.exitCode = 2;
  } finally {
    await pool?.end();
  }
}
if (process.argv.includes('--remote')) {
  try {
    const adapter = new LiveQrPayosAdapter(
      liveSdk({
        clientId: env.PAYOS_CLIENT_ID || '',
        apiKey: env.PAYOS_API_KEY || '',
        checksumKey: env.PAYOS_CHECKSUM_KEY || '',
        baseURL,
        timeoutMs: 5000,
        maxRetries: 0,
      }),
      { timeoutMs: 5000, maxRetries: 0 },
    );
    const remote = await adapter.get(code);
    console.log(
      JSON.stringify({
        event: 'payos.audit.remote_get',
        providerCode: '00',
        orderCode: remote.orderCode,
        amount: remote.linkAmount,
        amountPaid: remote.amount,
        status: remote.status,
        id: remote.linkId,
        createdAt: remote.createdAt,
        trust: 'SDK_ENVELOPE_SIGNATURE_VERIFIED',
        merchantFingerprint: adapter.merchantFingerprint,
      }),
    );
  } catch (error) {
    console.log(
      JSON.stringify({
        event: 'payos.audit.remote_get',
        outcome: 'UNVERIFIED',
        providerCode: error instanceof PayosProviderError ? error.diagnostics.providerCode : null,
        httpStatus: error instanceof PayosProviderError ? error.diagnostics.httpStatus : null,
        failureCategory:
          error instanceof PayosProviderError
            ? error.diagnostics.failureCategory
            : 'CONFIGURATION_UNAVAILABLE',
      }),
    );
    process.exitCode = 2;
  }
}
