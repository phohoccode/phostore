import test, { before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import pino from 'pino';
import { isolatedTestDatabase } from '@sumistore/database';
import {
  CatalogRepository,
  CanbosoReadService,
  CanbosoSalesControl,
  SupplierSalesControl,
  VuaviaReadService,
  VuaviaSalesControl,
} from '@sumistore/catalog';
import { createVuaviaSupplierAdapter, SupplierRegistry } from '@sumistore/sumistore';
import type { VuaviaSalesApproval } from '@sumistore/contracts';
import { createApi } from './server.js';

let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
let calls: string[], wallet: number, failProducts: boolean;
let noProducts = false;
const approval: VuaviaSalesApproval = {
  currency: 'VND',
  confirmedNonIdempotentPurchase: true,
  verificationReference: 'Supplier ticket TEST-CURRENCY-2026 confirms integer VND',
};
before(async () => {
  db = await isolatedTestDatabase();
});
after(async () => {
  await db?.close();
});
beforeEach(async () => {
  await db.pool.query("UPDATE supplier_offers SET enabled=false WHERE supplier_id='vuavia'");
  await db.pool.query("UPDATE suppliers SET status='DISABLED' WHERE id='vuavia'");
  await db.pool.query(
    'UPDATE vuavia_purchase_control SET enabled=false,currency_verified=false,approved_by=NULL,approved_at=NULL,verification_reference=NULL',
  );
  await db.pool.query('TRUNCATE store_products,supplier_offers CASCADE');
  await db.pool.query("DELETE FROM supplier_read_state WHERE supplier_id='vuavia'");
  await db.pool.query(
    "UPDATE fulfillment_runtime_control SET worker_ready_until=now()+interval '5 minutes'",
  );
  calls = [];
  wallet = 100000;
  failProducts = false;
  noProducts = false;
});
function runtime(enabled = true, configured = true, allowZeroBalance = false) {
  const read = new VuaviaReadService(
    db.pool,
    createVuaviaSupplierAdapter({
      apiKey: configured ? 'fixture-vuavia-sales' : undefined,
      maxRetries: 0,
      fetchImpl: async (url, init) => {
        assert.equal(init?.method, 'GET', 'sales switch must never purchase');
        const endpoint = new URL(String(url)).pathname;
        calls.push(endpoint);
        if (endpoint.endsWith('/wallet/balance'))
          return Response.json({ success: true, data: { balance: wallet } });
        if (failProducts) throw new Error('PRIVATE_TRANSPORT_DATA');
        if (noProducts)
          return Response.json({
            success: true,
            data: { content: [], number: 0, size: 100, totalElements: 0, totalPages: 0 },
          });
        const products = [
          { id: 1, deliveryType: 'AUTO', price: 1000 },
          { id: 2, deliveryType: 'MANUAL', price: 2000 },
          { id: 3, deliveryType: 'FUTURE', price: 1000 },
          { id: 4, deliveryType: 'AUTO', price: 1.5 },
        ].map((p) => ({ ...p, name: `Product ${p.id}`, stockCount: 5 }));
        return Response.json({
          success: true,
          data: {
            content: products,
            number: 0,
            size: 100,
            totalElements: products.length,
            totalPages: 1,
          },
        });
      },
    }),
  );
  const sales = new SupplierSalesControl([
    [
      'canboso',
      new CanbosoSalesControl(
        db.pool,
        new CanbosoReadService(db.pool, new SupplierRegistry(), false),
        false,
      ),
    ],
    ['vuavia', new VuaviaSalesControl(db.pool, read, enabled, { allowZeroBalance })],
  ]);
  const app = createApi({
    logger: pino({ level: 'silent' }),
    catalog: {
      repository: new CatalogRepository(db.pool, {
        minMarginBps: 1000,
        maxAgeSeconds: 60,
        lowBalanceVnd: 1,
      }),
      vuaviaRead: read,
      supplierSales: sales,
    },
    verifyAdmin: async (request) =>
      request.headers.authorization === 'Bearer owner'
        ? { subject: 'test:owner', role: 'owner' }
        : request.headers.authorization === 'Bearer admin'
          ? { subject: 'test:admin', role: 'admin' }
          : null,
  });
  return { app, read, sales };
}
const url = '/admin/catalog/suppliers/vuavia/sales';
const owner = { authorization: 'Bearer owner' },
  admin = { authorization: 'Bearer admin' };
async function assertClosed() {
  const control = (await db.pool.query('SELECT * FROM vuavia_purchase_control')).rows[0]!;
  assert.equal(control.enabled, false);
  assert.equal(control.currency_verified, false);
  assert.equal(
    (await db.pool.query("SELECT status FROM suppliers WHERE id='vuavia'")).rows[0]!.status,
    'DISABLED',
  );
}

test('Vuavia sales enforces auth, owner approval, strict input and origin before opening the gate', async () => {
  const { app } = runtime();
  try {
    for (const [headers, payload, status] of [
      [{}, { action: 'disable' }, 401],
      [admin, { action: 'enable', approval }, 403],
      [owner, { action: 'enable' }, 409],
      [owner, { action: 'enable', approval: { ...approval, currency: 'USD' } }, 400],
      [owner, { action: 'enable', price: 1 }, 400],
      [owner, { action: 'disable', approval }, 400],
      [{ ...owner, origin: 'https://evil.test' }, { action: 'enable', approval }, 403],
    ] as const) {
      const response = await app.inject({ method: 'POST', url, headers, payload });
      assert.equal(response.statusCode, status, response.body);
    }
    assert.equal(calls.length, 0);
    await assertClosed();
  } finally {
    await app.close();
  }
});

test('owner activation verifies GET data, records hashed approval and enables only valid offers without publishing drafts', async () => {
  const { app } = runtime();
  try {
    const otherBefore = (
      await db.pool.query("SELECT id,status FROM suppliers WHERE id<>'vuavia' ORDER BY id")
    ).rows;
    const response = await app.inject({
      method: 'POST',
      url,
      headers: owner,
      payload: { action: 'enable', approval },
    });
    assert.equal(response.statusCode, 200, response.body);
    assert.equal(response.json().data.enabled, true);
    assert.equal(response.json().data.enabledOfferCount, 2);
    assert.equal(response.json().data.approvalRequired, false);
    const control = (await db.pool.query('SELECT * FROM vuavia_purchase_control')).rows[0]!;
    assert.equal(control.currency_verified, true);
    assert.equal(control.approved_by, 'test:owner');
    assert.equal(
      control.verification_reference,
      createHash('sha256').update(approval.verificationReference).digest('hex'),
    );
    const offers = (
      await db.pool.query(
        "SELECT external_product_id,enabled,price_currency FROM supplier_offers WHERE supplier_id='vuavia' ORDER BY external_product_id",
      )
    ).rows;
    assert.deepEqual(
      offers.map((r) => r.enabled),
      [true, true, false, false],
    );
    assert.deepEqual(
      offers.map((r) => r.price_currency),
      ['VND', 'VND', 'VND', 'VND'],
    );
    const drafts = (await db.pool.query('SELECT sellable,sale_price_vnd FROM store_products')).rows;
    assert.ok(drafts.every((r) => r.sellable === false && r.sale_price_vnd === null));
    assert.deepEqual(
      (await db.pool.query("SELECT id,status FROM suppliers WHERE id<>'vuavia' ORDER BY id")).rows,
      otherBefore,
    );
    const audit = (
      await db.pool.query(
        "SELECT metadata FROM audit_logs WHERE action='VUAVIA_SALES_ENABLED' ORDER BY created_at DESC LIMIT 1",
      )
    ).rows[0]!;
    assert.doesNotMatch(
      JSON.stringify(audit),
      /TEST-CURRENCY|fixture-vuavia-sales|PRIVATE_TRANSPORT/,
    );
    assert.equal(audit.metadata.approvalRecorded, true);
    const health = await app.inject({
      url: '/admin/catalog/suppliers/vuavia/health',
      headers: owner,
    });
    assert.equal(health.statusCode, 200, health.body);
    assert.equal(health.json().data.sales.enabled, true);
    assert.deepEqual(calls, ['/api/v2/products', '/api/v2/wallet/balance']);
  } finally {
    await app.close();
  }
});

test('disable needs no runtime, key or supplier request; re-enable reuses approval and fresh snapshots', async () => {
  const first = runtime();
  const offline = runtime(false, false);
  try {
    assert.equal(
      (
        await first.app.inject({
          method: 'POST',
          url,
          headers: owner,
          payload: { action: 'enable', approval },
        })
      ).statusCode,
      200,
    );
    const before = calls.length;
    const off = await offline.app.inject({
      method: 'POST',
      url,
      headers: admin,
      payload: { action: 'disable' },
    });
    assert.equal(off.statusCode, 200, off.body);
    assert.equal(off.json().data.enabled, false);
    assert.equal(calls.length, before);
    assert.equal(
      (
        await db.pool.query(
          "SELECT count(*)::int n FROM supplier_offers WHERE supplier_id='vuavia' AND enabled",
        )
      ).rows[0]!.n,
      0,
    );
    // A rollout can reuse a fresh wallet snapshot from the older backend.
    await db.pool
      .query(`UPDATE supplier_read_state SET data=jsonb_set(data,'{money,currency}','"UNVERIFIED"')
      WHERE supplier_id='vuavia' AND endpoint='balance'`);
    const on = await first.app.inject({
      method: 'POST',
      url,
      headers: owner,
      payload: { action: 'enable' },
    });
    assert.equal(on.statusCode, 200, on.body);
    assert.equal(on.json().data.enabled, true);
    assert.equal(calls.length, before);
  } finally {
    await first.app.close();
    await offline.app.close();
  }
});

test('disabled runtime, missing key and absent Worker fail closed without saving approval', async () => {
  for (const [enabled, configured, code] of [
    [false, true, 'VUAVIA_PURCHASE_RUNTIME_DISABLED'],
    [true, false, 'VUAVIA_NOT_CONFIGURED'],
    [true, true, 'VUAVIA_WORKER_NOT_READY'],
  ] as const) {
    await db.pool.query('UPDATE fulfillment_runtime_control SET worker_ready_until=NULL');
    const { app } = runtime(enabled, configured);
    try {
      const result = await app.inject({
        method: 'POST',
        url,
        headers: owner,
        payload: { action: 'enable', approval },
      });
      assert.equal(result.json().error.code, code, result.body);
      await assertClosed();
    } finally {
      await app.close();
    }
  }
});

test('empty or fractional wallet and failed source sync cannot approve or enable sales', async () => {
  for (const scenario of ['zero', 'fraction', 'network']) {
    await db.pool.query("DELETE FROM supplier_read_state WHERE supplier_id='vuavia'");
    wallet = scenario === 'zero' ? 0 : scenario === 'fraction' ? 0.5 : 10000;
    failProducts = scenario === 'network';
    const { app } = runtime();
    try {
      const response = await app.inject({
        method: 'POST',
        url,
        headers: owner,
        payload: { action: 'enable', approval },
      });
      assert.equal(response.statusCode >= 400, true, response.body);
      assert.doesNotMatch(response.body, /PRIVATE_TRANSPORT/);
      await assertClosed();
    } finally {
      await app.close();
    }
  }
});

test('zero VND wallet is allowed for Vuavia enable when allowZeroBalance is true while fractional fails', async () => {
  await db.pool.query("DELETE FROM supplier_read_state WHERE supplier_id='vuavia'");
  wallet = 0;
  const { app: allowZeroApp } = runtime(true, true, true);
  try {
    const ok = await allowZeroApp.inject({
      method: 'POST',
      url,
      headers: owner,
      payload: { action: 'enable', approval },
    });
    assert.equal(ok.statusCode, 200, ok.body);
    assert.equal(ok.json().data.enabled, true);
  } finally {
    await allowZeroApp.close();
  }

  await db.pool.query("DELETE FROM supplier_read_state WHERE supplier_id='vuavia'");
  wallet = 0.5;
  const { app: rejectFracApp } = runtime(true, true, true);
  try {
    await rejectFracApp.inject({
      method: 'POST',
      url,
      headers: owner,
      payload: { action: 'disable' },
    });
    const bad = await rejectFracApp.inject({
      method: 'POST',
      url,
      headers: owner,
      payload: { action: 'enable', approval },
    });
    assert.equal(bad.statusCode, 409, bad.body);
    assert.equal(bad.json().error.code, 'VUAVIA_BALANCE_NOT_READY');
  } finally {
    await rejectFracApp.close();
  }
});

test('failed activation rolls back proof, source flags and audit as one transaction', async () => {
  const { app } = runtime();
  try {
    await db.pool
      .query(`CREATE FUNCTION reject_vuavia_sales_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF NEW.action='VUAVIA_SALES_ENABLED' THEN RAISE EXCEPTION 'fixture failure'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER reject_vuavia_sales_audit BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION reject_vuavia_sales_audit()`);
    const result = await app.inject({
      method: 'POST',
      url,
      headers: owner,
      payload: { action: 'enable', approval },
    });
    assert.equal(result.statusCode, 500);
    await assertClosed();
    assert.equal(
      (
        await db.pool.query(
          "SELECT count(*)::int n FROM supplier_offers WHERE supplier_id='vuavia' AND enabled",
        )
      ).rows[0]!.n,
      0,
    );
  } finally {
    await db.pool.query(
      'DROP TRIGGER reject_vuavia_sales_audit ON audit_logs; DROP FUNCTION reject_vuavia_sales_audit()',
    );
    await app.close();
  }
});

test('no eligible offers or stale snapshots cannot activate Vuavia', async () => {
  const { app, read } = runtime();
  try {
    noProducts = true;
    let response = await app.inject({
      method: 'POST',
      url,
      headers: owner,
      payload: { action: 'enable', approval },
    });
    assert.equal(response.statusCode, 409, response.body);
    assert.equal(response.json().error.code, 'VUAVIA_NO_ELIGIBLE_OFFERS');
    await assertClosed();
    await db.pool.query(
      "UPDATE supplier_read_state SET fetched_at=now()-interval '2 minutes' WHERE supplier_id='vuavia'",
    );
    response = await app.inject({
      method: 'POST',
      url,
      headers: owner,
      payload: { action: 'enable', approval },
    });
    assert.equal(response.statusCode, 429, response.body);
    await assertClosed();
    assert.equal((await read.snapshot('products')).is_stale, true);
  } finally {
    await app.close();
  }
});
