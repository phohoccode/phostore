/** No provider calls or DB writes. Output is restricted to schema/permission flags and aggregate counts. */
import { createHash } from 'node:crypto';
import { loadEnvFile } from '../packages/config/src/index.js';
import {
  createRuntimePool,
  runtimeDatabaseUrl,
  databaseTarget,
} from '../packages/database/src/pool.js';
import { loadFulfillmentKeyring, decryptUtf8 } from '../packages/security/src/index.js';
import {
  normalizePurchase,
  normalizeCanonicalPurchase,
} from '../packages/sumistore/src/purchase.js';
import { AdminReadRepository } from '../apps/api/src/admin-read-model.js';

async function main() {
  loadEnvFile();
  const pool = createRuntimePool();
  const client = await pool.connect().catch(async (error: unknown) => {
    await pool.end();
    throw error;
  });
  const output: Record<string, unknown> = {
    event: 'purchase.audit.read_only',
    inspectedAt: new Date().toISOString(),
  };
  const safeCode = (error: unknown) => {
    const code = (error as { code?: unknown })?.code;
    return typeof code === 'string' && /^[A-Z0-9]{5}$/.test(code) ? code : 'UNVERIFIED';
  };
  async function probe(name: string, call: () => Promise<unknown>) {
    await client.query('SAVEPOINT audit_probe');
    try {
      output[name] = await call();
    } catch (error) {
      await client.query('ROLLBACK TO SAVEPOINT audit_probe');
      output[name] = { status: 'UNVERIFIED', sqlState: safeCode(error) };
    }
    await client.query('RELEASE SAVEPOINT audit_probe');
  }
  try {
    const url = runtimeDatabaseUrl();
    const target = databaseTarget(
      url,
      (process.env.APP_ENV || 'development') as 'development' | 'test' | 'production',
    );
    output.databaseKind = target.kind;
    output.targetFingerprint = createHash('sha256')
      .update(url.replace(/:[^:@/]+@/, ':REDACTED@'))
      .digest('hex')
      .slice(0, 16);
    await client.query('BEGIN READ ONLY');
    await client.query("SET LOCAL statement_timeout='5000ms'");
    await probe('runtimeContext', async () => {
      const row = (
        await client.query(
          `SELECT current_user AS role,current_schema() AS schema,current_setting('search_path') AS search_path`,
        )
      ).rows[0]!;
      return {
        roleFingerprint: createHash('sha256').update(String(row.role)).digest('hex').slice(0, 16),
        schema: row.schema,
        searchPath: row.search_path,
      };
    });
    await probe(
      'cryptoPermissions',
      async () =>
        (
          await client.query(`SELECT n.nspname AS schema,
      has_schema_privilege(current_user,n.oid,'USAGE') AS can_use_schema,
      has_function_privilege(current_user,to_regprocedure(format('%I.gen_random_bytes(integer)',n.nspname)),'EXECUTE') AS can_execute
      FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace WHERE e.extname='pgcrypto'`)
        ).rows,
    );
    await probe(
      'allocator',
      async () =>
        (
          await client.query(`SELECT
    p.oid IS NOT NULL AS installed, NOT p.prosecdef AS security_invoker,
    has_function_privilege(current_user,p.oid,'EXECUTE') AS can_execute,
    p.prosrc LIKE '%gen_random_bytes%' AS uses_crypto,
    p.prosrc LIKE '%e.extnamespace%' AS resolves_extension_schema,
    to_regprocedure('gen_random_bytes(integer)') IS NOT NULL AS unqualified_crypto_visible,
    (SELECT n.nspname FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace WHERE e.extname='pgcrypto') AS crypto_schema
    FROM pg_proc p WHERE p.oid=to_regprocedure('reserve_payos_order_code(text,text)')`)
        ).rows,
    );
    await probe(
      'permissions',
      async () =>
        (
          await client.query(`SELECT table_name,
    to_regclass(table_name) IS NOT NULL AS present,
    has_table_privilege(current_user,to_regclass(table_name),'SELECT') AS can_read,
    has_table_privilege(current_user,to_regclass(table_name),'INSERT') AS can_insert,
    has_table_privilege(current_user,to_regclass(table_name),'UPDATE') AS can_update
    FROM unnest(ARRAY['payos_code_authority','payment_intents','payments','orders','fulfillments','purchase_attempts']) AS t(table_name)`)
        ).rows,
    );
    await probe('migrations', async () => {
      const local = (
        await client.query("SELECT to_regclass('schema_migrations') IS NOT NULL AS present")
      ).rows[0]!.present;
      return local
        ? (
            await client.query(
              "SELECT version FROM schema_migrations WHERE version ~ '^[0-9]{4}_[a-z0-9_]+[.]sql$' ORDER BY version DESC LIMIT 8",
            )
          ).rows
        : (
            await client.query(
              "SELECT version,name FROM supabase_migrations.schema_migrations WHERE version ~ '^[0-9]+$' AND name ~ '^[a-z0-9_]+$' ORDER BY version DESC LIMIT 8",
            )
          ).rows;
    });
    await probe(
      'nativeMigrationColumns',
      async () =>
        (
          await client.query(
            "SELECT column_name,data_type FROM information_schema.columns WHERE table_schema='supabase_migrations' AND table_name='schema_migrations' ORDER BY ordinal_position",
          )
        ).rows,
    );
    await probe(
      'requiredColumns',
      async () =>
        (
          await client.query(`SELECT expected.table_name,expected.column_name,
    EXISTS(SELECT 1 FROM information_schema.columns c WHERE c.table_schema=current_schema() AND c.table_name=expected.table_name AND c.column_name=expected.column_name) AS present
    FROM (VALUES ('payment_intents','attempt_no'),('payment_intents','superseded_by'),('payment_intents','cancellation_state'),('orders','canceled_at'),('purchase_attempts','evidence_ciphertext')) expected(table_name,column_name)`)
        ).rows,
    );
    await probe(
      'orderStates',
      async () =>
        (
          await client.query(`SELECT payment_mode,payment_state,purchase_state,fulfillment_state,count(*)::int AS orders
    FROM orders GROUP BY 1,2,3,4 ORDER BY 1,2,3,4`)
        ).rows,
    );
    await probe(
      'attemptReasons',
      async () =>
        (
          await client.query(`SELECT a.http_status,
    CASE WHEN s.last_error_code ~ '^[A-Z0-9_]{1,80}$' THEN s.last_error_code ELSE 'REDACTED' END AS reason,
    a.outcome,count(*)::int AS attempts FROM purchase_attempts a JOIN supplier_purchases s ON s.id=a.supplier_purchase_id
    GROUP BY 1,2,3 ORDER BY 1,2,3`)
        ).rows,
    );
    await probe(
      'deliveryParts',
      async () =>
        (
          await client.query(
            `SELECT state,part_kind,count(*)::int AS parts FROM fulfillment_delivery_parts GROUP BY 1,2 ORDER BY 1,2`,
          )
        ).rows,
    );
    await probe('encryptedEvidenceShapes', async () => {
      const { keyring } = loadFulfillmentKeyring(process.env);
      const rows = (
        await client.query(`SELECT a.*,s.order_id,s.customer_owner_snapshot,s.supplier_product_id,s.quantity,s.partner_ref,s.unit_price_snapshot_vnd
      FROM purchase_attempts a JOIN supplier_purchases s ON s.id=a.supplier_purchase_id
      WHERE a.evidence_ciphertext IS NOT NULL ORDER BY a.finished_at DESC NULLS LAST LIMIT 100`)
      ).rows;
      const counts: Record<string, number> = {};
      const bump = (key: string) => {
        counts[key] = (counts[key] ?? 0) + 1;
      };
      for (const row of rows) {
        try {
          const key = keyring[row.evidence_key_version];
          if (!key) {
            bump('KEY_UNAVAILABLE');
            continue;
          }
          const body = JSON.parse(
            decryptUtf8(
              {
                ciphertext: row.evidence_ciphertext.toString('base64'),
                nonce: row.evidence_nonce.toString('base64'),
                authTag: row.evidence_auth_tag.toString('base64'),
                keyVersion: row.evidence_key_version,
              },
              key,
              `${row.order_id}:${row.customer_owner_snapshot}`,
            ),
          ) as Record<string, unknown>;
          const input = {
            productId: row.supplier_product_id,
            quantity: row.quantity,
            partnerRef: row.partner_ref,
            unitCostVnd: Number(row.unit_price_snapshot_vnd),
          };
          const canonical =
            row.response_metadata?.evidenceFormat === 'CANONICAL_V1' ||
            (row.response_metadata?.reason === 'DELIVERY_PACKAGING_INVALID' &&
              body.kind === 'CONFIRMED');
          const normalized = canonical
            ? normalizeCanonicalPurchase(input, body)
            : normalizePurchase(input, Number(row.http_status), body);
          bump(
            canonical
              ? 'CANONICAL_ESCROW'
              : body.kind === 'CONFIRMED'
                ? 'LEGACY_CANONICAL_UNCLASSIFIED'
                : body.data
                  ? 'DATA_ENVELOPE'
                  : body.order
                    ? 'ORDER_ENVELOPE'
                    : 'UNKNOWN_ENVELOPE',
          );
          bump(normalized.kind);
          if (normalized.kind === 'CONFIRMED')
            for (const item of normalized.items) {
              try {
                const value = JSON.parse(item) as unknown;
                bump(
                  Array.isArray(value)
                    ? 'JSON_ARRAY_TEXT'
                    : value && typeof value === 'object'
                      ? 'JSON_OBJECT_TEXT'
                      : 'JSON_SCALAR_TEXT',
                );
              } catch {
                bump(/[\r\n\t]/.test(item) ? 'MULTILINE_TEXT' : 'SINGLE_LINE_TEXT');
              }
            }
        } catch {
          bump('DECRYPT_OR_VALIDATION_UNAVAILABLE');
        }
      }
      return { sampledAttempts: rows.length, sampleLimit: 100, counts };
    });
    const repository = new AdminReadRepository(
      client as unknown as ConstructorParameters<typeof AdminReadRepository>[0],
    );
    await probe('adminOrders', async () => {
      const page = await repository.listOrders({ page: 1, limit: 1 });
      return { status: 'PASS', total: page.total };
    });
    await probe('adminOverview', async () => {
      const now = new Date();
      await repository.overview({
        from: new Date(now.getTime() - 86400000).toISOString(),
        to: now.toISOString(),
      });
      return { status: 'PASS' };
    });
    await client.query('ROLLBACK');
    console.log(JSON.stringify(output, null, 2));
  } finally {
    await client.query('ROLLBACK').catch(() => {});
    client.release();
    await pool.end();
  }
}
await main().catch((error: unknown) => {
  const code = (error as { code?: unknown })?.code;
  console.log(
    JSON.stringify({
      event: 'purchase.audit.read_only',
      status: 'UNVERIFIED',
      sqlState: typeof code === 'string' && /^[A-Z0-9]{5}$/.test(code) ? code : null,
      connectionCode:
        typeof code === 'string' &&
        [
          'ENOTFOUND',
          'ETIMEDOUT',
          'ECONNREFUSED',
          'SELF_SIGNED_CERT_IN_CHAIN',
          'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
          'CERT_HAS_EXPIRED',
          'DEPTH_ZERO_SELF_SIGNED_CERT',
        ].includes(code)
          ? code
          : null,
    }),
  );
  process.exitCode = 2;
});
