// TEST ONLY. Requires isolated local schema; runtime never imports this script.
import { readFile, writeFile } from 'node:fs/promises';
import { isolatedTestDatabase, createRuntimePool } from '/app/packages/database/dist/index.js';
import {
  isolatedLivePaidFixture,
  syntheticOptions,
} from '/app/packages/fulfillment/dist/testing.js';
import { FulfillmentEngine } from '/app/packages/fulfillment/dist/index.js';
import { CustomerOrderAccess } from '/app/packages/customer/dist/index.js';
process.env.NODE_ENV = 'test';
process.env.APP_ENV = 'test';
process.env.PURCHASE_RUNTIME_MODE = 'live';
const stateFile = '/scratch/state.json';
if (process.argv[2] === 'prepare') {
  const db = await isolatedTestDatabase();
  await db.pool.query(
    `INSERT INTO settings(key,value) VALUES('catalog_sync_interval_seconds','{"seconds":0}') ON CONFLICT(key) DO UPDATE SET value=excluded.value`,
  );
  const keys = JSON.parse(await readFile('/scratch/keyring.json', 'utf8'));
  const old = await isolatedLivePaidFixture(db.pool, 1);
  const engine = new FulfillmentEngine(
    db.pool,
    {
      mode: 'LIVE',
      purchase: async () => ({
        kind: 'CONFIRMED',
        httpStatus: 200,
        supplierOrderCode: 'ISOLATED_OLD',
        items: ['ISOLATED_OLD_ENTITLEMENT'],
      }),
      findHistoricalPurchase: async () => ({ kind: 'NOT_SUPPORTED' }),
    },
    { mode: 'LIVE', sendPrivate: async () => ({ kind: 'SENT', messageId: '101' }) },
    {
      ...syntheticOptions(),
      mode: 'LIVE',
      fixtureTag: 'P08_LIVE',
      currentKeyVersion: 'v1',
      keyring: keys,
    },
  );
  await engine.purchaseTick();
  await engine.deliveryTick();
  await engine.deliveryTick();
  const current = await isolatedLivePaidFixture(db.pool, 2);
  const pending = await isolatedLivePaidFixture(db.pool, 1, false);
  await db.pool.query(
    "INSERT INTO admin_users(auth_subject,role,active) VALUES('00000000-0000-4000-8000-000000000099','OWNER',true)",
  );
  await writeFile(
    stateFile,
    JSON.stringify({
      schema: db.schema,
      codes: {
        old: old.view.publicCode,
        current: current.view.publicCode,
        pending: pending.view.publicCode,
      },
    }),
    { mode: 0o600 },
  );
  await db.pool.end(); // Disposable database/container cleaned by host harness, not shared DB.
  console.log(JSON.stringify({ prepared: true, isolated: true }));
  process.exit(0);
}
const state = JSON.parse(await readFile(stateFile, 'utf8'));
if (!/^test_[a-f0-9]+$/.test(state.schema)) throw new Error('ISOLATED_SCHEMA_REQUIRED');
const url = new URL(process.env.DATABASE_URL);
if (process.argv[2] === 'restorecheck') url.pathname = '/restored';
url.searchParams.set('options', `-c search_path=${state.schema},public`);
process.env.DATABASE_URL = url.toString();
const pool = createRuntimePool(process.env);
try {
  const mode = process.argv[2];
  if (mode === 'links') {
    state.links = await new CustomerOrderAccess(pool, 'https://shop.example.com').issueLinks(
      '101',
      Object.values(state.codes),
    );
    await writeFile(stateFile, JSON.stringify(state), { mode: 0o600 });
  }
  if (mode === 'inspect') {
    const orders = (
      await pool.query(
        'SELECT payment_state,purchase_state,fulfillment_state,refund_state FROM orders ORDER BY created_at',
      )
    ).rows;
    const versions = (
      await pool.query(
        'SELECT key_version,count(*)::int n FROM fulfillments GROUP BY key_version ORDER BY key_version',
      )
    ).rows;
    const updates = (await pool.query('SELECT count(*)::int n FROM telegram_updates')).rows[0].n;
    const jobs = (
      await pool.query('SELECT kind,state,count(*)::int n FROM worker_jobs GROUP BY kind,state')
    ).rows;
    const parts = (
      await pool.query(
        'SELECT part_kind,state,count(*)::int n FROM fulfillment_delivery_parts GROUP BY part_kind,state',
      )
    ).rows;
    console.log(JSON.stringify({ orders, versions, updates, jobs, parts }));
  }
  if (mode === 'restorecheck') {
    const keys = JSON.parse(await readFile('/scratch/keyring.json', 'utf8'));
    const { decryptUtf8 } = await import('/app/packages/security/dist/index.js');
    const before = (
      await pool.query(
        'SELECT payment_state,purchase_state,fulfillment_state,refund_state FROM orders ORDER BY created_at',
      )
    ).rows;
    const rows = (await pool.query('SELECT * FROM fulfillments')).rows;
    for (const row of rows) {
      const value = JSON.parse(
        decryptUtf8(
          {
            keyVersion: row.key_version,
            ciphertext: row.ciphertext.toString('base64'),
            nonce: row.nonce.toString('base64'),
            authTag: row.auth_tag.toString('base64'),
          },
          keys[row.key_version],
          `${row.order_id}:${row.owner_telegram_snapshot}`,
        ),
      );
      if (!Array.isArray(value) || !value.length) throw new Error('RESTORE_DECRYPT_FAILED');
    }
    const after = (
      await pool.query(
        'SELECT payment_state,purchase_state,fulfillment_state,refund_state FROM orders ORDER BY created_at',
      )
    ).rows;
    console.log(
      JSON.stringify({
        restoredCiphertexts: rows.length,
        versions: [...new Set(rows.map((r) => r.key_version))].sort(),
        statesUnchanged: JSON.stringify(before) === JSON.stringify(after),
      }),
    );
  }
  if (mode === 'remove0027')
    await pool.query(
      "UPDATE schema_migrations SET version='missing0027' WHERE version='0027_p17_refund_guards.sql'",
    );
  if (mode === 'restore0027')
    await pool.query(
      "UPDATE schema_migrations SET version='0027_p17_refund_guards.sql' WHERE version='missing0027'",
    );
  if (mode === 'bad0026')
    await pool.query(
      "UPDATE schema_migrations SET checksum='bad' WHERE version='0026_p17_order_resolution.sql'",
    );
  if (mode === 'restore0026')
    await pool.query(
      "UPDATE schema_migrations SET checksum='1892268ea5909f0d712d9baa596ad4eb3eff8cc2e335b8f80e19ab5f53f606a0' WHERE version='0026_p17_order_resolution.sql'",
    );
  if (mode === 'revoke') await pool.query('UPDATE customer_web_sessions SET revoked_at=now()');
  if (mode === 'expire')
    await pool.query(
      "UPDATE customer_web_sessions SET revoked_at=NULL,expires_at=now()-interval '1 second'",
    );
} finally {
  await pool.end();
}
