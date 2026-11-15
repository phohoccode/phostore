import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isolatedTestDatabase } from './testing.js';
import { createDatabaseReadiness } from './readiness.js';
import { CHECKOUT_DRAFT_CHECKSUM } from './checkout-schema.js';

test('0046 backfills existing live holds without changing payment history and restores a canceled hold on verified PAID', async () => {
  const db = await isolatedTestDatabase({
    throughMigration: '0045_customer_password_credential.sql',
  });
  try {
    const customer = (
      await db.pool.query("INSERT INTO customers(telegram_user_id) VALUES('101') RETURNING id")
    ).rows[0]!.id;
    const supplier = (
      await db.pool.query(
        "INSERT INTO supplier_products(supplier_product_id,name,stock_qty,stock_status) VALUES('legacy','Legacy',10,'IN_STOCK') RETURNING id",
      )
    ).rows[0]!.id;
    const product = (
      await db.pool.query(
        "INSERT INTO store_products(supplier_product_id,display_name) VALUES($1,'Legacy') RETURNING id",
        [supplier],
      )
    ).rows[0]!.id;
    const ids: string[] = [];
    for (const [n, status] of [
      'PENDING',
      'CREATE_UNKNOWN',
      'PAYMENT_REVIEW',
      'CANCELED',
      'EXPIRED',
    ].entries()) {
      const order = (
        await db.pool.query(
          `INSERT INTO orders(public_code,customer_id,store_product_id,quantity,sale_price_snapshot_vnd,
        product_title_snapshot,product_version_snapshot,effective_sellable_snapshot,owner_telegram_snapshot,total_snapshot_vnd,
        payment_expires_at,payment_mode,sales_channel,payment_provider,payment_currency)
        VALUES($1,$2,$3,1,10000,'Legacy',1,true,'101',10000,now()+interval '15 minutes','LIVE','TELEGRAM_QR','PAYOS','VND') RETURNING id`,
          [`SSLEGACY${n}`, customer, product],
        )
      ).rows[0]!.id;
      const payment = (
        await db.pool.query(
          "INSERT INTO payments(order_id,provider,payos_order_code,amount_vnd,status) VALUES($1,'PAYOS',$2,10000,'PENDING') RETURNING id",
          [order, 100000 + n],
        )
      ).rows[0]!.id;
      await db.pool.query(
        `INSERT INTO payment_intents(order_id,payment_id,idempotency_key,callback_token,product_token,mode,sales_channel,order_code,status)
        VALUES($1,$2,$3,$3,$4,'LIVE','TELEGRAM_QR',$5,$6)`,
        [order, payment, `legacy-key-${n}`, product, 100000 + n, status],
      );
      ids.push(order);
    }
    const history = (
      await db.pool.query(
        'SELECT id,status,order_code,callback_token FROM payment_intents ORDER BY id',
      )
    ).rows;
    await db.pool.query(
      await readFile(
        new URL('../../../supabase/migrations/0046_checkout_safety.sql', import.meta.url),
        'utf8',
      ),
    );
    await db.pool.query(
      await readFile(
        new URL('../../../supabase/migrations/0047_checkout_hold_recovery.sql', import.meta.url),
        'utf8',
      ),
    );
    assert.deepEqual(
      (
        await db.pool.query(
          'SELECT id,status,order_code,callback_token FROM payment_intents ORDER BY id',
        )
      ).rows,
      history,
    );
    assert.equal(
      (await db.pool.query('SELECT count(*)::int n FROM checkout_stock_reservations')).rows[0]!.n,
      3,
    );
    assert.ok(
      (
        await db.pool.query('SELECT supplier_product_id FROM checkout_stock_reservations')
      ).rows.every((r) => r.supplier_product_id === supplier),
    );
    await db.pool.query(
      "UPDATE payment_intents SET cancellation_requested_at=now(),status='CANCELED' WHERE order_id=$1",
      [ids[0]],
    );
    assert.equal(
      (
        await db.pool.query('SELECT state FROM checkout_stock_reservations WHERE order_id=$1', [
          ids[0],
        ])
      ).rows[0]!.state,
      'RELEASED',
    );
    await db.pool.query("UPDATE payment_intents SET status='PAID' WHERE order_id=$1", [ids[0]]);
    assert.equal(
      (
        await db.pool.query('SELECT state FROM checkout_stock_reservations WHERE order_id=$1', [
          ids[0],
        ])
      ).rows[0]!.state,
      'HELD',
    );
    const policies = (
      await db.pool.query(
        "SELECT relname,relrowsecurity FROM pg_class WHERE relnamespace=$1::regnamespace AND relname IN ('checkout_request_keys','checkout_stock_reservations','payment_receipt_reviews','payment_webhook_rate_limits')",
        [db.schema],
      )
    ).rows;
    assert.equal(policies.length, 4);
    assert.ok(policies.every((r) => r.relrowsecurity));
  } finally {
    await db.close();
  }
});

test('readiness accepts only the verified checkout draft and still requires the forward migration', async () => {
  const db = await isolatedTestDatabase();
  try {
    await db.pool.query(
      "UPDATE schema_migrations SET checksum=$1 WHERE version='0046_checkout_safety.sql'",
      [CHECKOUT_DRAFT_CHECKSUM],
    );
    await createDatabaseReadiness(db.pool, { cacheMs: 0 })();
    await db.pool.query('ALTER TABLE checkout_stock_reservations DISABLE ROW LEVEL SECURITY');
    await assert.rejects(createDatabaseReadiness(db.pool, { cacheMs: 0 })(), /DB_SCHEMA_NOT_READY/);
    await db.pool.query('ALTER TABLE checkout_stock_reservations ENABLE ROW LEVEL SECURITY');
    await db.pool.query(
      "UPDATE schema_migrations SET checksum='unrecognized' WHERE version='0047_checkout_hold_recovery.sql'",
    );
    await assert.rejects(createDatabaseReadiness(db.pool, { cacheMs: 0 })(), /DB_SCHEMA_NOT_READY/);
  } finally {
    await db.close();
  }
});
