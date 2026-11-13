import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { loadEnvFile } from '@sumistore/config';
import { isolatedTestDatabase } from './testing.js';
import { claimJob, completeJob, enqueueJob, heartbeat, recoverExpiredJobs } from './queue.js';

loadEnvFile();
const hasDb = Boolean(process.env.TEST_DATABASE_URL || process.env.DATABASE_URL);
if (!hasDb) {
  console.error(
    'DATABASE_TEST_BLOCKED: DATABASE_URL or TEST_DATABASE_URL is required for real PostgreSQL tests',
  );
  process.exitCode = 2;
}
if (hasDb) {
  let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
  before(async () => {
    db = await isolatedTestDatabase();
  });
  after(async () => {
    await db?.close();
  });
  test('queue dedupe and two concurrent claims yield one owner', async () => {
    const pool = db.pool;
    const key = randomUUID();
    try {
      const first = await enqueueJob(pool, { kind: 'DELIVERY', dedupeKey: key });
      const second = await enqueueJob(pool, { kind: 'DELIVERY', dedupeKey: key });
      assert.equal(second.inserted, false);
      assert.equal(second.id, first.id);
      const claims = await Promise.all([
        claimJob(pool, 'test-a', ['DELIVERY'], 60),
        claimJob(pool, 'test-b', ['DELIVERY'], 60),
      ]);
      assert.equal(claims.filter(Boolean).length, 1);
      const winner = claims.find(Boolean);
      assert.ok(winner);
      assert.equal(await completeJob(pool, winner), true);
    } finally {
      await pool.query('DELETE FROM worker_jobs WHERE dedupe_key=$1', [key]);
    }
  });
  test('expired purchase lease enters reconciliation and cannot be claimed for purchase again', async () => {
    const pool = db.pool;
    const key = randomUUID();
    try {
      const job = await enqueueJob(pool, { kind: 'PURCHASE', dedupeKey: key });
      await pool.query(
        "UPDATE worker_jobs SET state='RUNNING',locked_by='crashed-worker',lease_token=gen_random_uuid(),lease_expires_at=now()-interval '1 second' WHERE id=$1",
        [job.id],
      );
      assert.equal(await recoverExpiredJobs(pool), 1);
      const result = await pool.query<{ state: string; last_error_code: string }>(
        'SELECT state,last_error_code FROM worker_jobs WHERE id=$1',
        [job.id],
      );
      assert.equal(result.rows[0]?.state, 'RECONCILING');
      assert.equal(result.rows[0]?.last_error_code, 'LEASE_EXPIRED_RECONCILE');
      assert.equal(await claimJob(pool, 'next', ['PURCHASE'], 60), null);
    } finally {
      await pool.query('DELETE FROM worker_jobs WHERE dedupe_key=$1', [key]);
    }
  });
  test('expired purchase leases update related state in batches', async () => {
    const pool = db.pool;
    const keys = [randomUUID(), randomUUID()];
    try {
      for (const key of keys) {
        const job = await enqueueJob(pool, { kind: 'PURCHASE', dedupeKey: key });
        const customer = await pool.query<{ id: string }>(
          'INSERT INTO customers(telegram_user_id) VALUES($1) RETURNING id',
          [`recovery-${key}`],
        );
        const order = await pool.query<{ id: string }>(
          "INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd) VALUES($1,$2,1,2000) RETURNING id",
          [`recovery-${key}`, customer.rows[0]!.id],
        );
        await pool.query(
          "INSERT INTO payments(order_id,provider,payos_order_code,payos_payment_link_id,provider_transaction_id,amount_vnd,status) VALUES($1,'PAYOS',$2,$3,$4,2000,'PAID')",
          [order.rows[0]!.id, Number.parseInt(key.replaceAll('-', '').slice(0, 8), 16), key, key],
        );
        await pool.query("UPDATE orders SET payment_state='PAID' WHERE id=$1", [
          order.rows[0]!.id,
        ]);
        await pool.query(
          "INSERT INTO supplier_purchases(order_id,supplier_product_id,partner_ref,quantity,state) VALUES($1,'synthetic-product',$2,1,'QUEUED')",
          [order.rows[0]!.id, key],
        );
        await pool.query("UPDATE orders SET purchase_state='QUEUED' WHERE id=$1", [
          order.rows[0]!.id,
        ]);
        await pool.query("UPDATE orders SET purchase_state='PURCHASING' WHERE id=$1", [
          order.rows[0]!.id,
        ]);
        await pool.query("UPDATE supplier_purchases SET state='PURCHASING' WHERE order_id=$1", [
          order.rows[0]!.id,
        ]);
        await pool.query(
          "UPDATE worker_jobs SET aggregate_id=$2,state='RUNNING',locked_by='crashed-worker',lease_token=gen_random_uuid(),lease_expires_at=now()-interval '1 second' WHERE id=$1",
          [job.id, order.rows[0]!.id],
        );
      }
      assert.equal(await recoverExpiredJobs(pool), 2);
      const states = await pool.query<{ state: string }>(
        "SELECT state FROM supplier_purchases WHERE partner_ref=ANY($1::text[]) ORDER BY partner_ref",
        [keys],
      );
      assert.deepEqual(states.rows, [{ state: 'RECONCILING' }, { state: 'RECONCILING' }]);
    } finally {
      await pool.query('DELETE FROM worker_jobs WHERE dedupe_key=ANY($1::text[])', [keys]);
      await pool.query(
        'DELETE FROM payments WHERE order_id IN (SELECT id FROM orders WHERE public_code=ANY($1::text[]))',
        [keys.map((key) => `recovery-${key}`)],
      );
      await pool.query(
        'DELETE FROM supplier_purchases WHERE order_id IN (SELECT id FROM orders WHERE public_code=ANY($1::text[]))',
        [keys.map((key) => `recovery-${key}`)],
      );
      await pool.query('DELETE FROM orders WHERE public_code=ANY($1::text[])', [
        keys.map((key) => `recovery-${key}`),
      ]);
    }
  });
  test('lease fencing prevents heartbeat and completion from a different generation', async () => {
    const pool = db.pool;
    const key = randomUUID();
    try {
      await enqueueJob(pool, { kind: 'DELIVERY', dedupeKey: key });
      const job = await claimJob(pool, 'owner', ['DELIVERY'], 60);
      assert.ok(job);
      assert.equal(await heartbeat(pool, { ...job, leaseToken: randomUUID() }, 60), false);
      assert.equal(await completeJob(pool, { ...job, lockedBy: 'other' }), false);
      assert.equal(await heartbeat(pool, job, 60), true);
      await pool.query(
        "UPDATE worker_jobs SET lease_expires_at=now()-interval '1 second' WHERE id=$1",
        [job.id],
      );
      assert.equal(await completeJob(pool, job), false);
      await recoverExpiredJobs(pool);
      const reclaimed = await claimJob(pool, 'owner', ['DELIVERY'], 60);
      assert.ok(reclaimed);
      assert.notEqual(reclaimed.leaseToken, job.leaseToken);
      assert.equal(await completeJob(pool, job), false);
      assert.equal(await completeJob(pool, reclaimed), true);
    } finally {
      await pool.query('DELETE FROM worker_jobs WHERE dedupe_key=$1', [key]);
    }
  });
  test('real database enforces identity, money, transition and RLS constraints', async () => {
    const pool = db.pool;
    const client = await pool.connect();
    const key = randomUUID();
    await client.query('BEGIN');
    async function rejected(text: string, values: unknown[], code: string) {
      await client.query('SAVEPOINT expected_rejection');
      try {
        await assert.rejects(
          () => client.query(text, values),
          (error: unknown) =>
            Boolean(error && typeof error === 'object' && 'code' in error && error.code === code),
        );
      } finally {
        await client.query('ROLLBACK TO SAVEPOINT expected_rejection');
      }
    }
    try {
      const c = await client.query<{ id: string }>(
        'INSERT INTO customers(telegram_user_id) VALUES($1) RETURNING id',
        [key],
      );
      const customerId = c.rows[0]!.id;
      const a = await client.query<{ id: string }>(
        'INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd) VALUES($1,$2,1,2000) RETURNING id',
        [key, customerId],
      );
      const orderId = a.rows[0]!.id;
      const b = await client.query<{ id: string }>(
        'INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd) VALUES($1,$2,1,2000) RETURNING id',
        [`${key}-2`, customerId],
      );
      const secondId = b.rows[0]!.id;
      await rejected(
        "INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd,purchase_state) VALUES($1,$2,1,2000,'PURCHASED')",
        [`${key}-unpaid-purchase`, customerId],
        '23514',
      );
      await rejected(
        "INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd,fulfillment_state) VALUES($1,$2,1,2000,'DELIVERED')",
        [`${key}-unbought-delivery`, customerId],
        '23514',
      );
      const deliveryId = randomUUID();
      await client.query('INSERT INTO fulfillments(order_id,delivery_id) VALUES($1,$2)', [
        orderId,
        deliveryId,
      ]);
      await rejected(
        'INSERT INTO fulfillments(order_id,delivery_id) VALUES($1,$2)',
        [secondId, deliveryId],
        '23505',
      );
      await client.query(
        "INSERT INTO payments(order_id,provider,payos_order_code,payos_payment_link_id,provider_transaction_id,amount_vnd,status) VALUES($1,'PAYOS',123456,$2,$3,2000,'PAID')",
        [orderId, key, key],
      );
      await rejected(
        "INSERT INTO payments(order_id,provider,payos_order_code,amount_vnd,status) VALUES($1,'PAYOS',123456,2000,'PENDING')",
        [secondId],
        '23505',
      );
      await rejected(
        "INSERT INTO payments(order_id,provider,payos_order_code,payos_payment_link_id,amount_vnd,status) VALUES($1,'PAYOS',123457,$2,2000,'PENDING')",
        [secondId, key],
        '23505',
      );
      await rejected(
        "INSERT INTO payments(order_id,provider,payos_order_code,provider_transaction_id,amount_vnd,status) VALUES($1,'PAYOS',123458,$2,2000,'PENDING')",
        [secondId, key],
        '23505',
      );
      await client.query(
        "INSERT INTO supplier_purchases(order_id,supplier_product_id,partner_ref,quantity) VALUES($1,'synthetic-product',$2,1)",
        [orderId, key],
      );
      await rejected(
        "INSERT INTO supplier_purchases(order_id,supplier_product_id,partner_ref,quantity) VALUES($1,'synthetic-product',$2,1)",
        [secondId, key],
        '23505',
      );
      await client.query('INSERT INTO telegram_updates(update_id,payload_hash) VALUES(123456,$1)', [
        key,
      ]);
      await rejected(
        'INSERT INTO telegram_updates(update_id,payload_hash) VALUES(123456,$1)',
        [key],
        '23505',
      );
      await rejected('UPDATE orders SET sale_price_snapshot_vnd=1 WHERE id=$1', [orderId], 'P0001');
      await rejected(
        "UPDATE orders SET purchase_state='PURCHASING' WHERE id=$1",
        [orderId],
        'P0001',
      );
      await rejected(
        'INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd) VALUES($1,$2,0,2000)',
        [`${key}-bad`, customerId],
        '23514',
      );
      await client.query('CREATE ROLE p01_rls_test_reader NOLOGIN');
      await client.query(`GRANT USAGE ON SCHEMA ${db.schema} TO p01_rls_test_reader`);
      await client.query('GRANT SELECT ON orders,payments,fulfillments TO p01_rls_test_reader');
      await client.query('SET LOCAL ROLE p01_rls_test_reader');
      const rows = await client.query('SELECT * FROM orders');
      assert.equal(rows.rowCount, 0);
      const payments = await client.query('SELECT * FROM payments');
      assert.equal(payments.rowCount, 0);
      const fulfillments = await client.query('SELECT * FROM fulfillments');
      assert.equal(fulfillments.rowCount, 0);
      await client.query('RESET ROLE');
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });
}
