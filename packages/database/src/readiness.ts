import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { CHECKOUT_DRAFT_CHECKSUM, checkoutSchemaCompatibilitySql } from './checkout-schema.js';

let manifest: Promise<Array<{ version: string; checksum: string }>> | undefined;
function migrationManifest() {
  return (manifest ??= (async () => {
    let root = process.cwd();
    while (!existsSync(join(root, 'pnpm-workspace.yaml')) && dirname(root) !== root)
      root = dirname(root);
    const dir = pathToFileURL(join(root, 'supabase', 'migrations') + '/');
    return Promise.all(
      (await readdir(dir))
        .filter((n) => n.endsWith('.sql'))
        .sort()
        .map(async (version) => ({
          version,
          checksum: createHash('sha256')
            .update(await readFile(new URL(version, dir)))
            .digest('hex'),
        })),
    );
  })());
}

function migrationVersionName(version: string): { version: string; name: string } {
  const match = /^(\d{4})_(.+)\.sql$/.exec(version);
  if (!match) throw new Error('DB_SCHEMA_NOT_READY');
  return { version: match[1]!, name: match[2]! };
}

/** Read-only, scoped to the selected schema, bounded and single-flight. No migrations at startup. */
export function createDatabaseReadiness(
  pool: Pool,
  options: {
    timeoutMs?: number;
    cacheMs?: number;
    role?: 'api' | 'worker' | 'bot' | 'admin';
    onMetrics?: (metrics: { fullChecks: number }) => void;
  } = {},
) {
  const timeoutMs = options.timeoutMs ?? 1500;
  const cacheMs = options.cacheMs ?? 60_000;
  let validatedUntil = 0;
  let pending: Promise<void> | undefined;
  let fullChecks = 0;
  let metricsAt = Date.now();
  async function check() {
    if (Date.now() < validatedUntil) {
      await pool.query('SELECT 1');
      return;
    }
    const c = await pool.connect();
    try {
      await c.query('BEGIN READ ONLY');
      await c.query("SELECT set_config('statement_timeout',$1,true)", [`${timeoutMs}ms`]);
      await c.query('SELECT 1');
      if (Date.now() >= validatedUntil) {
        fullChecks += 1;
        if (Date.now() - metricsAt >= 60_000) {
          try {
            options.onMetrics?.({ fullChecks });
          } catch {
            // Metrics must never make readiness fail.
          }
          fullChecks = 0;
          metricsAt = Date.now();
        }
        const required = await migrationManifest();
        const schema = (await c.query('SELECT current_schema() AS name')).rows[0]?.name as string;
        if (!schema || !/^[A-Za-z0-9_]+$/.test(schema)) throw new Error();
        const publicLedger = (
          await c.query(
            `SELECT to_regclass(format('%I.schema_migrations', $1::text)) IS NOT NULL AS present`,
            [schema],
          )
        ).rows[0]?.present;
        if (publicLedger) {
          const rows = (await c.query(`SELECT version,checksum FROM "${schema}".schema_migrations`))
            .rows;
          for (const file of required) {
            const actual = rows.find((r) => r.version === file.version)?.checksum;
            let historical =
              file.version === '0026_p17_order_resolution.sql' &&
              actual === '1892268ea5909f0d712d9baa596ad4eb3eff8cc2e335b8f80e19ab5f53f606a0';
            if (file.version === '0046_checkout_safety.sql' && actual === CHECKOUT_DRAFT_CHECKSUM)
              historical = (await c.query(checkoutSchemaCompatibilitySql)).rows[0]?.ok === true;
            if (actual !== file.checksum && !historical) throw new Error();
          }
        } else {
          // Supabase Dashboard/CLI records applied migrations in its native
          // ledger. Accept that ledger after validating the complete ordered
          // version/name set; no migration SQL is rerun at startup.
          const nativeLedger = (
            await c.query(
              `SELECT to_regclass('supabase_migrations.schema_migrations') IS NOT NULL AS present`,
            )
          ).rows[0]?.present;
          if (!nativeLedger) throw new Error();
          const rows = (
            await c.query(
              'SELECT version,name FROM supabase_migrations.schema_migrations ORDER BY version',
            )
          ).rows;
          if (rows.length !== required.length) throw new Error();
          for (const [index, file] of required.entries()) {
            const expected = migrationVersionName(file.version);
            const actual = rows[index];
            if (
              String(actual?.version ?? '').padStart(4, '0') !== expected.version ||
              actual?.name !== expected.name
            )
              throw new Error();
          }
        }
        const invariant = (
          await c.query(`SELECT
          to_regclass(format('%I.refund_request_events',current_schema())) IS NOT NULL
          AND to_regprocedure(format('%I.p17_resolution_state(text,text,text,text,text)',current_schema())) IS NOT NULL
          AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='orders' AND column_name='order_resolution_state')
          AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='orders' AND column_name='canceled_at')
          AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='payment_intents' AND column_name='cancellation_lease_token')
          AND EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname=current_schema() AND p.proname='guard_order_transition' AND p.prosrc LIKE '%PAYMENT_CANCELED%')
          AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='refund_requests' AND column_name='revision')
          AND EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname=current_schema() AND p.proname='guard_p17_refund_request' AND p.prosrc LIKE '%P17_REFUND_EVIDENCE_REQUIRED%' AND p.prosrc LIKE '%btrim%')
          AND EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname=current_schema() AND p.proname='guard_p17_order_resolution' AND p.prosrc LIKE '%NEW.refund_state%')
          AND EXISTS(SELECT 1 FROM pg_trigger t WHERE t.tgrelid=to_regclass(format('%I.refund_requests',current_schema())) AND t.tgname='refund_requests_guard' AND t.tgenabled='O')
          AND EXISTS(SELECT 1 FROM pg_trigger t WHERE t.tgrelid=to_regclass(format('%I.orders',current_schema())) AND t.tgname='orders_p17_resolution_guard' AND t.tgenabled='O')
          AS ok`)
        ).rows[0];
        if (!invariant?.ok) throw new Error();
        const readable = [
          'admin_users',
          'store_products',
          'orders',
          'payments',
          'worker_jobs',
          'fulfillments',
          'fulfillment_delivery_parts',
          'refund_requests',
          'refund_request_events',
          'recovery_notifications',
          'settings',
          'customer_wallets',
          'wallet_ledger_entries',
          'wallet_topups',
          'wallet_refunds',
        ];
        const writes =
          options.role === 'worker'
            ? {
                worker_jobs: 'INSERT,UPDATE',
                orders: 'UPDATE',
                fulfillments: 'INSERT,UPDATE',
                fulfillment_delivery_parts: 'INSERT,UPDATE',
                recovery_notifications: 'INSERT,UPDATE',
                fulfillment_runtime_control: 'UPDATE',
                purchase_attempts: 'INSERT,UPDATE',
                supplier_purchases: 'INSERT,UPDATE',
              }
            : options.role === 'admin'
              ? {
                  admin_sessions: 'INSERT,UPDATE',
                  customer_web_sessions: 'INSERT,UPDATE',
                  customer_order_links: 'UPDATE',
                  customer_order_grants: 'INSERT',
                  audit_logs: 'INSERT',
                  customer_wallets: 'INSERT,UPDATE',
                  wallet_ledger_entries: 'INSERT',
                  wallet_topups: 'INSERT,UPDATE',
                  wallet_refunds: 'INSERT',
                }
              : options.role === 'bot'
                ? {
                    telegram_updates: 'INSERT',
                    customers: 'INSERT,UPDATE',
                    bot_quantity_drafts: 'INSERT,UPDATE,DELETE',
                    refund_requests: 'INSERT',
                    refund_request_events: 'INSERT',
                    orders: 'INSERT,UPDATE',
                  }
                : {
                    orders: 'INSERT,UPDATE',
                    payments: 'INSERT,UPDATE',
                    worker_jobs: 'INSERT',
                    refund_requests: 'INSERT,UPDATE',
                    refund_request_events: 'INSERT',
                    audit_logs: 'INSERT',
                    customer_wallets: 'INSERT,UPDATE',
                    wallet_ledger_entries: 'INSERT',
                    wallet_topups: 'INSERT,UPDATE',
                    wallet_refunds: 'INSERT',
                  };
        const requiredPrivileges = [
          ...readable.map((table) => [table, 'SELECT']),
          ...Object.entries(writes).flatMap(([table, privileges]) =>
            privileges!.split(',').map((privilege) => [table, privilege]),
          ),
        ];
        const permissions = (
          await c.query(
            `SELECT bool_and(has_table_privilege(current_user,format('%I.%I',current_schema(),p.table_name),p.privilege)) AS ok FROM unnest($1::text[],$2::text[]) AS p(table_name,privilege)`,
            [requiredPrivileges.map((p) => p[0]), requiredPrivileges.map((p) => p[1])],
          )
        ).rows[0];
        if (!permissions?.ok) throw new Error();
        validatedUntil = Date.now() + cacheMs;
      }
      await c.query('COMMIT');
    } catch {
      validatedUntil = 0;
      await c.query('ROLLBACK').catch(() => {});
      throw new Error('DB_SCHEMA_NOT_READY');
    } finally {
      c.release();
    }
  }
  return () =>
    (pending ??= check().finally(() => {
      pending = undefined;
    }));
}
