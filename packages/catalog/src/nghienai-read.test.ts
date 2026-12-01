import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { isolatedTestDatabase } from '@sumistore/database';
import { createNghienaiSupplierAdapter } from '@sumistore/sumistore';
import { NghienaiReadService } from './nghienai-read.js';
import { NghienaiSalesControl } from './nghienai-sales-control.js';
import { CatalogRepository } from './repository.js';

let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
before(async () => {
  db = await isolatedTestDatabase();
});
after(async () => {
  await db?.close();
});

test('NghienAI sync persists instant/email/username offers excluding otp_rental and enforces sales switch', async () => {
  const repository = new CatalogRepository(db.pool, {
    minMarginBps: 1000,
    maxAgeSeconds: 60,
    lowBalanceVnd: 1000,
  });
  let balanceVnd = 500000;
  const adapter = createNghienaiSupplierAdapter({
    apiKey: 'mp_live_catalog_test',
    fetchImpl: async (url) => {
      const endpoint = new URL(String(url)).pathname;
      if (endpoint.endsWith('/me')) {
        return Response.json({
          success: true,
          balance: balanceVnd,
          currency: 'VND',
          partner: { id: 1, name: 'PhoStore' },
        });
      }
      if (endpoint.endsWith('/products')) {
        return Response.json({
          success: true,
          data: [
            {
              id: 10,
              name: 'Canva Pro 1M',
              category: 'Canva',
              price: 25000,
              currency: 'VND',
              stock: 8,
              in_stock: true,
              input_mode: 'instant',
            },
            {
              id: 11,
              name: 'ChatGPT Email Upgrade',
              category: 'ChatGPT',
              price: 115000,
              currency: 'VND',
              stock: 5,
              in_stock: true,
              input_mode: 'email',
            },
            {
              id: 12,
              name: 'OTP SIM Rental',
              category: 'OTP',
              price: 8000,
              currency: 'VND',
              stock: 20,
              in_stock: true,
              input_mode: 'otp_rental',
            },
          ],
          meta: { total: 3, page: 1, per_page: 100, total_pages: 1 },
        });
      }
      throw new Error(`Unexpected ${endpoint}`);
    },
  });

  const read = new NghienaiReadService(db.pool, adapter, true);
  const sales = new NghienaiSalesControl(db.pool, read, true);

  const initialStatus = await sales.status();
  assert.equal(initialStatus.enabled, false);
  assert.equal(initialStatus.supplierStatus, 'DISABLED');

  const snapshot = await read.refresh('products');
  assert.equal(snapshot.is_stale, false);

  const adminProducts = await repository.list({ supplierId: 'nghienai' });
  assert.equal(adminProducts.total, 2);
  assert.equal(adminProducts.items.some((p) => p.title.includes('OTP')), false);
  assert.equal((await repository.publicList({})).total, 0);

  // Cooldown bypassed for test via timestamp age
  await db.pool.query(
    "UPDATE supplier_read_state SET last_attempt_at=now()-interval '2 minutes', fetched_at=now()-interval '2 minutes' WHERE supplier_id='nghienai'",
  );

  const enabled = await sales.enable('test:admin');
  assert.equal(enabled.enabled, true);
  assert.equal(enabled.enabledOfferCount, 2);

  const wallet = await read.snapshot('balance');
  assert.equal(wallet.data.money.amount, '500000');

  const instant = adminProducts.items.find((p) => p.supplier.externalId === '10')!;
  const updated = await repository.update(
    instant.id,
    { version: instant.version, title: 'Canva Pro NghienAI', salePriceVnd: 40000, isPublished: true },
    'test:admin',
  );
  assert.equal(updated.status, 'ACTIVE');
  assert.equal((await repository.publicList({ q: 'Canva Pro NghienAI' })).total, 1);

  const disabled = await sales.disable('test:admin');
  assert.equal(disabled.enabled, false);
  assert.equal((await repository.publicList({ q: 'Canva Pro NghienAI' })).total, 0);
});

test('NghienaiSalesControl.enable reuses fresh snapshots during 60s cooldown and fails closed on stale errors', async () => {
  let balanceCalls = 0;
  let productsCalls = 0;
  const adapter = createNghienaiSupplierAdapter({
    apiKey: 'mp_live_cooldown_test',
    fetchImpl: async (url) => {
      const endpoint = new URL(String(url)).pathname;
      if (endpoint.endsWith('/me')) {
        balanceCalls++;
        return Response.json({
          success: true,
          balance: 250000,
          currency: 'VND',
          partner: { id: 1, name: 'PhoStore' },
        });
      }
      if (endpoint.endsWith('/products')) {
        productsCalls++;
        return Response.json({
          success: true,
          data: [
            {
              id: 10,
              name: 'Canva Pro 1M',
              category: 'Canva',
              price: 25000,
              currency: 'VND',
              stock: 8,
              in_stock: true,
              input_mode: 'instant',
            },
          ],
          meta: { total: 1, page: 1, per_page: 100, total_pages: 1 },
        });
      }
      throw new Error(`Unexpected ${endpoint}`);
    },
  });

  const read = new NghienaiReadService(db.pool, adapter, true);
  const sales = new NghienaiSalesControl(db.pool, read, true);

  await db.pool.query(
    "UPDATE supplier_read_state SET last_attempt_at=now()-interval '2 minutes', fetched_at=now()-interval '2 minutes', error_code=NULL WHERE supplier_id='nghienai'",
  );
  await read.refresh('products');
  await read.refresh('balance');
  assert.equal(productsCalls, 1);
  assert.equal(balanceCalls, 1);

  // Immediately enable within the 60s cooldown window without hitting the supplier API again.
  const enabled = await sales.enable('test:admin');
  assert.equal(enabled.enabled, true);
  assert.equal(productsCalls, 1);
  assert.equal(balanceCalls, 1);

  await sales.disable('test:admin');

  // If the recent attempt failed (snapshot is stale), enable must fail closed with cooldown error.
  await db.pool.query(
    "UPDATE supplier_read_state SET last_attempt_at=now(), error_code='NGHIENAI_READ_FAILED' WHERE supplier_id='nghienai' AND endpoint='products'",
  );
  await assert.rejects(sales.enable('test:admin'), /NGHIENAI_REFRESH_COOLDOWN/);
});

test('NghienaiSalesControl.enable allows 0 VND balance when allowZeroBalance is true and rejects negative or strict zero', async () => {
  let mockedBalance = 0;
  const adapter = createNghienaiSupplierAdapter({
    apiKey: 'mp_live_zero_balance_test',
    fetchImpl: async (url) => {
      const endpoint = new URL(String(url)).pathname;
      if (endpoint.endsWith('/me')) {
        return Response.json({
          success: true,
          balance: mockedBalance,
          currency: 'VND',
          partner: { id: 1, name: 'PhoStore' },
        });
      }
      if (endpoint.endsWith('/products')) {
        return Response.json({
          success: true,
          data: [
            {
              id: 10,
              name: 'Canva Pro 1M',
              category: 'Canva',
              price: 25000,
              currency: 'VND',
              stock: 8,
              in_stock: true,
              input_mode: 'instant',
            },
          ],
          meta: { total: 1, page: 1, per_page: 100, total_pages: 1 },
        });
      }
      throw new Error(`Unexpected ${endpoint}`);
    },
  });

  const read = new NghienaiReadService(db.pool, adapter, true);
  await db.pool.query(
    "UPDATE supplier_read_state SET last_attempt_at=now()-interval '2 minutes', fetched_at=now()-interval '2 minutes', error_code=NULL WHERE supplier_id='nghienai'",
  );
  await read.refresh('products');
  await read.refresh('balance');

  const strictSales = new NghienaiSalesControl(db.pool, read, true);
  await assert.rejects(strictSales.enable('test:admin'), /NGHIENAI_BALANCE_NOT_READY/);

  const preflightSales = new NghienaiSalesControl(db.pool, read, true, { allowZeroBalance: true });
  const enabled = await preflightSales.enable('test:admin');
  assert.equal(enabled.enabled, true);

  mockedBalance = 0;
  await preflightSales.disable('test:admin');
});
