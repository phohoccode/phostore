import test from 'node:test';
import assert from 'node:assert/strict';
import { isolatedTestDatabase } from './testing.js';

test('0049 creates disabled CanBoSo read namespace and blocks publication/binding', async () => {
  const db = await isolatedTestDatabase();
  try {
    assert.deepEqual(
      (
        await db.pool.query(
          "SELECT id,status,capabilities->>'purchase' purchase FROM suppliers WHERE id='canboso'",
        )
      ).rows[0],
      {
        id: 'canboso',
        status: 'DISABLED',
        purchase: 'false',
      },
    );
    assert.equal(
      (
        await db.pool.query(
          "SELECT count(*)::int n FROM supplier_read_quota WHERE supplier_id='canboso'",
        )
      ).rows[0]!.n,
      1,
    );
    const offer = (
      await db.pool.query(
        "INSERT INTO supplier_offers(supplier_id,external_product_id,title,price_amount,price_currency) VALUES('canboso','same-id','Read only',1.25,'USD') RETURNING id",
      )
    ).rows[0]!.id;
    await assert.rejects(
      db.pool.query('UPDATE supplier_offers SET enabled=true WHERE id=$1', [offer]),
      /CANBOSO_READ_ONLY_OFFER/,
    );
    await assert.rejects(
      db.pool.query('UPDATE supplier_offers SET store_product_id=gen_random_uuid() WHERE id=$1', [
        offer,
      ]),
      /CANBOSO_READ_ONLY_OFFER/,
    );
    assert.equal(
      (
        await db.pool.query(
          "SELECT count(*)::int n FROM supplier_offers WHERE supplier_id='canboso' AND external_product_id='same-id'",
        )
      ).rows[0]!.n,
      1,
    );
    assert.ok(
      (
        await db.pool.query(
          "SELECT relrowsecurity FROM pg_class WHERE oid=to_regclass('supplier_read_state')",
        )
      ).rows[0]!.relrowsecurity,
    );
    assert.ok(
      (
        await db.pool.query(
          "SELECT relrowsecurity FROM pg_class WHERE oid=to_regclass('supplier_read_quota')",
        )
      ).rows[0]!.relrowsecurity,
    );
  } finally {
    await db.close();
  }
});

test('0049 durably binds a purchase intent to one immutable key and payload fingerprint without dispatching purchases', async () => {
  const db = await isolatedTestDatabase();
  try {
    const customer = (await db.pool.query('INSERT INTO customers DEFAULT VALUES RETURNING id'))
      .rows[0]!.id;
    const offer = (
      await db.pool.query(
        "INSERT INTO supplier_offers(supplier_id,external_product_id) VALUES('canboso','contract-only') RETURNING id",
      )
    ).rows[0]!.id;
    const makeOrder = async (code: string) =>
      (
        await db.pool.query(
          `INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd,cost_price_snapshot_vnd,
        supplier_product_snapshot,supplier_id,supplier_offer_id)
        VALUES($1,$2,1,2000,1000,'contract-only','canboso',$3) RETURNING id`,
          [code, customer, offer],
        )
      ).rows[0]!.id;
    const a = await makeOrder('SSCANBOSOA'),
      b = await makeOrder('SSCANBOSOB');
    const fingerprint = 'a'.repeat(64),
      key = 'intent-contract-only';
    const record = async (order: string, ref: string, hash: string) =>
      db.pool.query(
        `INSERT INTO supplier_purchases(order_id,supplier_id,supplier_product_id,partner_ref,quantity,idempotency_key,request_fingerprint)
       VALUES($1,'canboso','contract-only',$2,1,$3,$4) RETURNING id`,
        [order, ref, key, hash],
      );
    const attempts = await Promise.allSettled([
      record(a, 'test-a', fingerprint),
      record(b, 'test-b', fingerprint),
    ]);
    assert.equal(attempts.filter((x) => x.status === 'fulfilled').length, 1);
    assert.equal(attempts.filter((x) => x.status === 'rejected').length, 1);
    const persisted = (
      await db.pool.query(
        "SELECT id,order_id,idempotency_key,request_fingerprint FROM supplier_purchases WHERE supplier_id='canboso'",
      )
    ).rows[0]!;
    assert.equal(persisted.idempotency_key, key);
    assert.equal(persisted.request_fingerprint, fingerprint);
    // A new connection sees the same identity, as a restarted worker would.
    const c = await db.pool.connect();
    try {
      assert.equal(
        (
          await c.query(
            'SELECT id FROM supplier_purchases WHERE supplier_id=$1 AND idempotency_key=$2',
            ['canboso', key],
          )
        ).rows[0]!.id,
        persisted.id,
      );
    } finally {
      c.release();
    }
    const other = persisted.order_id === a ? b : a;
    await assert.rejects(
      record(other, 'changed-payload', 'b'.repeat(64)),
      /supplier_purchase_idempotency_uidx/,
    );
    await assert.rejects(
      db.pool.query("UPDATE supplier_purchases SET idempotency_key='other-key' WHERE id=$1", [
        persisted.id,
      ]),
      /SUPPLIER_IDEMPOTENCY_IMMUTABLE/,
    );
    await assert.rejects(
      db.pool.query('UPDATE supplier_purchases SET request_fingerprint=$2 WHERE id=$1', [
        persisted.id,
        'b'.repeat(64),
      ]),
      /SUPPLIER_BINDING_IMMUTABLE/,
    );
    await assert.rejects(
      db.pool.query(
        "INSERT INTO supplier_purchases(order_id,supplier_id,supplier_product_id,partner_ref,quantity) VALUES($1,'canboso','contract-only','no-identity',1)",
        [other],
      ),
      /CANBOSO_PURCHASE_IDENTITY_REQUIRED/,
    );
    assert.equal(
      (await db.pool.query('SELECT count(*)::int n FROM purchase_attempts')).rows[0]!.n,
      0,
    );
    assert.equal((await db.pool.query('SELECT count(*)::int n FROM worker_jobs')).rows[0]!.n, 0);
    assert.equal((await db.pool.query('SELECT count(*)::int n FROM fulfillments')).rows[0]!.n, 0);
  } finally {
    await db.close();
  }
});
