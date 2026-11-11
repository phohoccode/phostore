import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isolatedTestDatabase } from './testing.js';

test('0033 preserves old states and immutable codes while enforcing canceled orders remain unpaid and unfulfilled',async()=>{
  const db=await isolatedTestDatabase({throughMigration:'0032_payos_order_code_authority.sql'});
  try {
    const customer=(await db.pool.query("INSERT INTO customers(telegram_user_id) VALUES('101') RETURNING id")).rows[0]!.id;
    for(const [code,payment,purchase,delivery] of [
      ['SSLEGACYPAID','PAID','PURCHASED','DELIVERED'],
      ['SSLEGACYEXPIRED','PAYMENT_EXPIRED','NOT_QUEUED','NOT_READY'],
      ['SSLEGACYPENDING','PENDING_PAYMENT','NOT_QUEUED','NOT_READY'],
    ]) await db.pool.query('INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd,payment_state,purchase_state,fulfillment_state) VALUES($1,$2,1,25000,$3,$4,$5)',[code,customer,payment,purchase,delivery]);
    const before=(await db.pool.query('SELECT id,public_code,payment_state,purchase_state,fulfillment_state FROM orders ORDER BY public_code')).rows;
    await db.pool.query(await readFile(new URL('../../../supabase/migrations/0033_customer_order_cancellation.sql',import.meta.url),'utf8'));
    assert.deepEqual((await db.pool.query('SELECT id,public_code,payment_state,purchase_state,fulfillment_state FROM orders ORDER BY public_code')).rows,before);
    await assert.rejects(db.pool.query("UPDATE orders SET payment_state='PAYMENT_CANCELED',canceled_at=now() WHERE public_code='SSLEGACYPAID'"),/ILLEGAL_PAYMENT_TRANSITION|orders_canceled_unpaid|orders_purchase_requires_payment/);
    await db.pool.query("UPDATE orders SET payment_state='PAYMENT_CANCELING' WHERE public_code='SSLEGACYPENDING'");
    await assert.rejects(db.pool.query("UPDATE orders SET purchase_state='QUEUED' WHERE public_code='SSLEGACYPENDING'"),/ILLEGAL_PURCHASE_TRANSITION/);
    await db.pool.query("UPDATE orders SET payment_state='PAYMENT_CANCELED',canceled_at=now(),cancellation_reason='CUSTOMER_REQUEST' WHERE public_code='SSLEGACYPENDING'");
    assert.equal((await db.pool.query("SELECT payment_state FROM orders WHERE public_code='SSLEGACYEXPIRED'")).rows[0]!.payment_state,'PAYMENT_EXPIRED');
  } finally {await db.close();}
});
