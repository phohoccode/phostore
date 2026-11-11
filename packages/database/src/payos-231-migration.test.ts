import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isolatedTestDatabase } from './testing.js';

test('0032 upgrades existing payment rows and advances a behind sequence', async () => {
  const db = await isolatedTestDatabase({ throughMigration: '0031_catalog_sync_env_default.sql' });
  try {
    const customer = (
      await db.pool.query(
        "INSERT INTO customers(telegram_user_id) VALUES('migration-test') RETURNING id",
      )
    ).rows[0]!.id;
    const order = (
      await db.pool.query(
        "INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd) VALUES('MIGRATION-ORDER',$1,1,25000) RETURNING id",
        [customer],
      )
    ).rows[0]!.id;
    const payment = (
      await db.pool.query(
        "INSERT INTO payments(order_id,provider,payos_order_code,amount_vnd,status) VALUES($1,'PAYOS',1000000042,25000,'PENDING') RETURNING id",
        [order],
      )
    ).rows[0]!.id;
    await db.pool.query(
      "INSERT INTO payment_intents(order_id,payment_id,idempotency_key,callback_token,product_token,mode,order_code) VALUES($1,$2,'migration-idempotency','migration-callback','migration-product','TEST',1000000042)",
      [order, payment],
    );

    const migration = await readFile(
      new URL('../../../supabase/migrations/0032_payos_order_code_authority.sql', import.meta.url),
      'utf8',
    );
    await db.pool.query(migration);

    const old = (
      await db.pool.query(
        'SELECT order_code,create_outcome,merchant_fingerprint FROM payment_intents WHERE order_code=1000000042',
      )
    ).rows[0]!;
    assert.equal(String(old.order_code), '1000000042');
    assert.equal(old.create_outcome, 'LEGACY');
    assert.equal(old.merchant_fingerprint, null);
    const reserved = (
      await db.pool.query("SELECT reserve_payos_order_code($1,'TEST') AS code", ['a'.repeat(64)])
    ).rows[0]!.code;
    assert.equal(String(reserved), '1000000043');
    await assert.rejects(
      db.pool.query("SELECT reserve_payos_order_code($1,'TEST')", ['b'.repeat(64)]),
      /PAYOS_MERCHANT_AUTHORITY_MISMATCH/,
    );
    await assert.rejects(
      db.pool.query(
        "INSERT INTO payment_intents(order_id,payment_id,idempotency_key,callback_token,product_token,mode,order_code) VALUES($1,$2,'unsafe-idempotency','unsafe-callback','unsafe-product','TEST',9007199254740992)",
        [order, payment],
      ),
      /payment_intents_order_code_safe/,
    );
  } finally {
    await db.close();
  }
});

test('0032 never lowers an ahead sequence; safe integer maximum allocates once then fails closed', async () => {
  for (const start of ['1000000099', '9007199254740991']) {
    const db = await isolatedTestDatabase({
      throughMigration: '0031_catalog_sync_env_default.sql',
    });
    try {
      await db.pool.query(`ALTER SEQUENCE payos_order_code_seq RESTART WITH ${start}`);
      const migration = await readFile(
        new URL(
          '../../../supabase/migrations/0032_payos_order_code_authority.sql',
          import.meta.url,
        ),
        'utf8',
      );
      await db.pool.query(migration);
      const result = (
        await db.pool.query("SELECT reserve_payos_order_code($1,'LIVE') AS code", ['a'.repeat(64)])
      ).rows[0]!.code;
      assert.equal(String(result), start);
      assert.ok(Number.isSafeInteger(Number(result)));
      if (start === '9007199254740991')
        await assert.rejects(
          db.pool.query("SELECT reserve_payos_order_code($1,'LIVE')", ['a'.repeat(64)]),
          /maximum value/,
        );
    } finally {
      await db.close();
    }
  }
});

test('0032 rolls back on an already exhausted sequence', async () => {
  const db = await isolatedTestDatabase({ throughMigration: '0031_catalog_sync_env_default.sql' });
  try {
    await db.pool.query("SELECT setval('payos_order_code_seq',9007199254740991,true)");
    const client = await db.pool.connect();
    try {
      await assert.rejects(
        client.query(
          await readFile(
            new URL(
              '../../../supabase/migrations/0032_payos_order_code_authority.sql',
              import.meta.url,
            ),
            'utf8',
          ),
        ),
        /PAYOS_ORDER_CODE_EXHAUSTED/,
      );
      await client.query('ROLLBACK');
      assert.equal(
        (
          await client.query(
            "SELECT count(*)::int n FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='payment_intents' AND column_name='create_outcome'",
          )
        ).rows[0]!.n,
        0,
      );
    } finally {
      client.release();
    }
  } finally {
    await db.close();
  }
});
