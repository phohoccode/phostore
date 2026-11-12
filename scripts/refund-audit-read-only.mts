/** Aggregate-only runtime DB audit. No providers, writes or sensitive values. */
import { createHash } from 'node:crypto';
import { loadEnvFile } from '../packages/config/src/index.js';
import { createRuntimePool, runtimeDatabaseUrl, databaseTarget } from '../packages/database/src/pool.js';
import { verifiedCapturedPaymentSql } from '../packages/customer/src/refund-request.js';

loadEnvFile();
const pool = createRuntimePool();
const c = await pool.connect();
const url = runtimeDatabaseUrl();
const report: Record<string, unknown> = {
  inspectedAt: new Date().toISOString(),
  targetKind: databaseTarget(url, (process.env.APP_ENV || 'development') as 'development' | 'test' | 'production').kind,
  targetFingerprint: createHash('sha256').update(url.replace(/:[^:@/]+@/, ':REDACTED@')).digest('hex').slice(0, 16),
};
try {
  await c.query('BEGIN READ ONLY');
  await c.query("SET LOCAL statement_timeout='5000ms'");
  for (const [key, sql] of Object.entries({
    cases: `SELECT r.status,o.payment_state,o.purchase_state,o.fulfillment_state,o.refund_state,count(*)::int AS count
      FROM refund_requests r JOIN orders o ON o.id=r.order_id GROUP BY 1,2,3,4,5 ORDER BY 1,2,3,4,5`,
    evidenceRisks: `SELECT count(*) FILTER(WHERE status='PENDING_CONFIRMATION' AND (evidence_reference IS NULL OR evidence_hash IS NULL))::int AS missing_pending_evidence,
      count(*) FILTER(WHERE status='REFUNDED' AND (verified_by IS NULL OR verified_at IS NULL))::int AS unverified_terminal,
      (SELECT count(*)::int FROM (SELECT lower(btrim(evidence_reference)) FROM refund_requests WHERE evidence_reference IS NOT NULL GROUP BY 1 HAVING count(*)>1) d) AS duplicate_reference_groups FROM refund_requests`,
    capturedCases: `SELECT r.status,(pay.amount_vnd IS NOT NULL) AS capture_verified,count(*)::int AS count FROM refund_requests r JOIN orders o ON o.id=r.order_id LEFT JOIN LATERAL (${verifiedCapturedPaymentSql}) pay ON true GROUP BY 1,2`,
    notifications: `SELECT event,state,count(*)::int AS count FROM recovery_notifications WHERE event LIKE 'P17_REFUND_%' GROUP BY 1,2 ORDER BY 1,2`,
    schema: `SELECT column_name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='refund_requests' ORDER BY ordinal_position`,
  })) {
    await c.query('SAVEPOINT refund_probe');
    try { report[key] = (await c.query(sql)).rows; }
    catch (error) {
      await c.query('ROLLBACK TO SAVEPOINT refund_probe');
      const code = (error as { code?: string }).code;
      report[key] = { status: 'UNVERIFIED', sqlState: code && /^[A-Z0-9]{5}$/.test(code) ? code : 'UNKNOWN' };
    }
    await c.query('RELEASE SAVEPOINT refund_probe');
  }
  await c.query('ROLLBACK');
  console.log(JSON.stringify(report, null, 2));
} finally { await c.release(); await pool.end(); }
