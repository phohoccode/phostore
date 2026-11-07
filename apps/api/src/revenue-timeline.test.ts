import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { isolatedTestDatabase } from '@sumistore/database';
import { readRevenueTimeline, revenueTimelineSql } from './revenue-timeline.js';
import { AdminReadRepository } from './admin-read-model.js';
import { createApi } from './server.js';
import pino from 'pino';

test('PostgreSQL timeline: paid time, ICT boundaries, gaps, nulls, deduplication, auth and overflow', async () => {
  const db = await isolatedTestDatabase();
  const now = new Date('2026-11-07T03:30:00Z');
  try {
    const empty = await readRevenueTimeline(db.pool, 'today', now);
    assert.equal(empty.timeline.length, 11);
    assert.ok(
      empty.timeline.every((p) => p.revenueVnd === 0 && p.costVnd === 0 && p.orderCount === 0),
    );
    assert.equal(
      (await readRevenueTimeline(db.pool, 'today', new Date('2026-11-06T17:00:00Z'))).timeline
        .length,
      1,
    );
    const customer = (
      await db.pool.query("INSERT INTO customers(telegram_user_id) VALUES('p11-test') RETURNING id")
    ).rows[0].id;
    let code = 2000000000;
    async function seed(
      time: string,
      cost: number | null = 1000,
      mode = 'LIVE',
      status = 'PAID',
      amount = 6000,
    ) {
      const id = randomUUID();
      const payment = randomUUID();
      code++;
      await db.pool.query(
        `INSERT INTO orders(id,public_code,customer_id,quantity,sale_price_snapshot_vnd,cost_price_snapshot_vnd,
        payment_state,created_at,product_title_snapshot,product_version_snapshot,effective_sellable_snapshot,
        owner_telegram_snapshot,total_snapshot_vnd,payment_expires_at,payment_mode,sales_channel,payment_provider,payment_currency)
        VALUES($1::uuid,$1::text,$2,2,$3,$4,$5,'2026-10-01T00:00:00Z','test',1,true,'test',$6,'2027-01-01',$7,'TELEGRAM_QR','PAYOS','VND')`,
        [
          id,
          customer,
          amount / 2,
          cost,
          status === 'PAID' ? 'PAID' : 'PENDING_PAYMENT',
          amount,
          mode,
        ],
      );
      await db.pool.query(
        `INSERT INTO payments(id,order_id,provider,amount_vnd,status,payos_order_code,received_at)
        VALUES($1,$2,'PAYOS',$3,$4,$5,$6)`,
        [payment, id, amount, status === 'PAID' ? 'PAID' : 'PENDING', code, time],
      );
      await db.pool.query(
        `INSERT INTO payment_intents(order_id,payment_id,idempotency_key,callback_token,product_token,status,mode,order_code)
        VALUES($1::uuid,$2,$1::text,$1::text,'test',$3,$4,$5)`,
        [id, payment, status, mode, code],
      );
      return id;
    }
    const id = await seed('2026-11-06T17:00:00Z');
    const single = await readRevenueTimeline(db.pool, 'today', now);
    assert.equal(single.timeline[0]?.revenueVnd, 6000);
    assert.equal(single.timeline[0]?.orderCount, 1);
    await db.pool.query(
      `INSERT INTO payment_events(intent_id,event_key,kind,next_status)
      SELECT id,'replay-one','WEBHOOK_PAID','PAID' FROM payment_intents WHERE order_id=$1`,
      [id],
    );
    await db.pool.query(
      `INSERT INTO payment_events(intent_id,event_key,kind,next_status)
      SELECT id,'replay-two','WEBHOOK_PAID','PAID' FROM payment_intents WHERE order_id=$1`,
      [id],
    );
    assert.deepEqual(await readRevenueTimeline(db.pool, 'today', now), single);
    await db.pool.query("UPDATE orders SET refund_state='REFUND_PENDING' WHERE id=$1", [id]);
    await db.pool.query("UPDATE orders SET refund_state='REFUNDED' WHERE id=$1", [id]);
    assert.deepEqual(await readRevenueTimeline(db.pool, 'today', now), single);
    await seed('2026-11-06T17:30:00Z');
    await seed('2026-11-06T16:59:59Z', null);
    await seed('2026-11-07T01:00:00Z', null);
    for (const status of ['PENDING', 'EXPIRED', 'CREATE_UNKNOWN'])
      await seed('2026-11-06T17:00:00Z', 1000, 'LIVE', status);
    await seed('2026-11-06T17:00:00Z', 1000, 'TEST');
    await seed(now.toISOString()); // exclusive upper bound
    await db.pool.query(
      `INSERT INTO payments(order_id,provider,amount_vnd,status,payos_order_code,received_at)
      VALUES($1,'PAYOS',6000,'PAID',2999999999,'2026-11-06T17:00:00Z')`,
      [id],
    );
    await assert.rejects(
      db.pool.query(
        `INSERT INTO payment_intents(order_id,payment_id,idempotency_key,callback_token,product_token,status,mode,order_code)
      SELECT order_id,payment_id,'duplicate','duplicate','test','PAID','LIVE',2999999998 FROM payment_intents WHERE order_id=$1`,
        [id],
      ),
      /unique/i,
    );
    const today = await readRevenueTimeline(db.pool, 'today', now);
    assert.deepEqual(today.timeline[0], {
      timestamp: '2026-11-06T17:00:00.000Z',
      time: '00:00',
      revenueVnd: 12000,
      costVnd: 4000,
      profitVnd: 8000,
      orderCount: 2,
    });
    assert.equal(today.timeline[8]?.costVnd, null);
    assert.equal(today.timeline[8]?.profitVnd, null);
    assert.equal(
      today.timeline.reduce((n, p) => n + p.orderCount, 0),
      3,
    );
    for (const range of ['last7days', 'last30days'] as const) {
      const result = await readRevenueTimeline(db.pool, range, now);
      assert.equal(result.timeline.length, range === 'last7days' ? 7 : 30);
      assert.equal(result.timeline.at(-2)?.revenueVnd, 6000);
      assert.ok(result.timeline.slice(0, -2).every((p) => p.revenueVnd === 0));
      assert.ok(
        result.timeline.every((p, i, all) => i === 0 || p.timestamp > all[i - 1]!.timestamp),
      );
    }
    const plan = await db.pool.query({
      text: `EXPLAIN ${revenueTimelineSql}`,
      values: [today.range.from, today.range.to, 'hour'],
    });
    assert.ok(plan.rows.length > 0);
    const app = createApi({
      logger: pino({ level: 'silent' }),
      adminRead: new AdminReadRepository(db.pool),
      verifyAdmin: async (req) =>
        req.headers.authorization === 'Bearer test' ? { role: 'admin', subject: 'test' } : null,
    });
    try {
      const url = '/admin/overview/revenue-timeline';
      assert.equal((await app.inject({ url })).statusCode, 401);
      assert.equal(
        (await app.inject({ url, headers: { 'x-admin-role': 'owner' } })).statusCode,
        401,
      );
      const headers = { authorization: 'Bearer test' };
      for (const query of ['range=bad', 'range=', 'from=2026-01-01'])
        assert.equal((await app.inject({ url: `${url}?${query}`, headers })).statusCode, 400);
      const response = await app.inject({ url: `${url}?range=last7days`, headers });
      assert.equal(response.statusCode, 200);
      assert.equal(response.json().data.timeline.length, 7);
      assert.doesNotMatch(response.body, /customer|transaction_id|owner_telegram/);
    } finally {
      await app.close();
    }
    await seed('2026-11-07T02:00:00Z', 0, 'LIVE', 'PAID', 9007199254740990);
    assert.equal(
      (await readRevenueTimeline(db.pool, 'today', now)).timeline[9]?.revenueVnd,
      9007199254740990,
    );
    await seed('2026-11-07T02:00:00Z');
    await assert.rejects(readRevenueTimeline(db.pool, 'today', now), /ADMIN_UNSAFE_INTEGER/);
  } finally {
    await db.close();
  }
});
