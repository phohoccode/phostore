import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isolatedTestDatabase } from '@sumistore/database';
import { CustomerRepository, CustomerOrderAccess } from '@sumistore/customer';
import { OrderResolutionService } from './order-resolution.js';
import { isolatedLivePaidFixture } from '@sumistore/fulfillment/testing';
import { createApi } from './server.js';
import type { TrustedRefundVerification } from './order-resolution.js';
import { randomBytes } from 'node:crypto';
import { FulfillmentEngine, TelegramPrivateTransport } from '@sumistore/fulfillment';
import { createSupplierAdapter, LivePartnerPurchaseProvider } from '@sumistore/sumistore';

test('P17 first install, repeat migration, owned read-only status and unverified capture denial', async () => {
  const db = await isolatedTestDatabase();
  try {
    const migration = await readFile(new URL('../../../supabase/migrations/0026_p17_order_resolution.sql', import.meta.url), 'utf8');
    const guards = await readFile(new URL('../../../supabase/migrations/0027_p17_refund_guards.sql', import.meta.url), 'utf8');
    await db.pool.query(migration);
    await db.pool.query(guards);
    await db.pool.query(migration);
    await db.pool.query(guards);
    const customer = new CustomerRepository(db.pool, { callbackSecret: 'a'.repeat(32), maxAgeSeconds: 300 });
    await customer.ensureCustomer('101');
    const order = (await db.pool.query(`INSERT INTO orders(public_code,customer_id,owner_telegram_snapshot,quantity,sale_price_snapshot_vnd,total_snapshot_vnd,payment_state,purchase_state)
      SELECT 'SSP17TEST',id,'101',1,25000,25000,'PAID','RECONCILING' FROM customers WHERE telegram_user_id='101' RETURNING id`)).rows[0]!;
    const service = new OrderResolutionService(db.pool);
    for (let i = 0; i < 10; i++) {
      assert.equal((await customer.orderResolution('101', 'SSP17TEST')).purchaseState, 'RECONCILING');
    }
    assert.equal((await db.pool.query('SELECT count(*)::int n FROM worker_jobs')).rows[0]!.n, 0);
    await assert.rejects(customer.orderResolution('202', 'SSP17TEST'), /ORDER_NOT_FOUND/);
    await assert.rejects(customer.requestRefund('202', 'SSP17TEST'), /ORDER_NOT_FOUND/);
    await assert.rejects(customer.requestRefund('101', 'SSP17TEST'), /PAYMENT_CAPTURE_NOT_VERIFIED/);
    assert.equal((await db.pool.query('SELECT count(*)::int n FROM refund_requests')).rows[0]!.n, 0);
    const detail = await service.get(order.id);
    assert.equal(detail!.paymentState, 'PAID');
    assert.equal(detail!.refundState, 'NONE');
    assert.equal(detail!.refundRequest, null);
    assert.equal(detail!.capturedAmountVnd, null);
    assert.equal(detail!.capturedCurrency, null);
    assert.equal(detail!.productTitle, null);
    assert.equal(detail!.quantity, 1);
    assert.equal(detail!.canRequestRefund, false);
    const botStatus = await customer.orderResolution('101', 'SSP17TEST');
    assert.equal(botStatus.refundConsiderationAmountVnd, null);
    assert.equal(botStatus.canRequestRefund, false);
    const web = new CustomerOrderAccess(db.pool, 'https://shop.example.com');
    const links = await web.issueLinks('101', ['SSP17TEST']);
    const session = await web.redeem(new URL(links.SSP17TEST!).hash.slice('#token='.length), undefined, 'p17-unverified');
    assert.equal((await web.detail(session.sessionToken, 'SSP17TEST')).canRequestRefund, false);
    assert.equal((await service.list()).total, 1);
    await db.pool.query("UPDATE orders SET created_at=now()-interval '25 hours' WHERE id=$1", [order.id]);
    assert.equal((await service.list(undefined, 1, 25, true)).total, 1);
  } finally { await db.close(); }
});

test('P17 P10 session projection and evidence recording keep pending refunds unverified', async () => {
  const db = await isolatedTestDatabase();
  try {
    const fixture = await isolatedLivePaidFixture(db.pool, 1);
    const customer = new CustomerRepository(db.pool, fixture.customer);
    const service = new OrderResolutionService(db.pool);
    const initialResolution = await service.get(fixture.orderId);
    assert.equal(initialResolution!.productTitle, fixture.view.title);
    assert.equal(initialResolution!.quantity, 1);
    const web = new CustomerOrderAccess(db.pool, 'https://shop.example.com');
    const links = await web.issueLinks('101', [fixture.view.publicCode]);
    const raw = new URL(links[fixture.view.publicCode]!).hash.slice('#token='.length);
    const session = await web.redeem(raw, undefined, 'p17-session');
    const initial = await web.detail(session.sessionToken, fixture.view.publicCode);
    assert.equal(initial.refundStatus, null);
    assert.equal(initial.canRequestRefund, true);
    assert.equal(initial.refundConsiderationAmountVnd, fixture.view.amountVnd);
    assert.equal(initial.totalVnd, fixture.view.amountVnd);
    await assert.rejects(web.detail(undefined, fixture.view.publicCode), /UNAUTHORIZED/);
    await customer.requestRefund('101', fixture.view.publicCode);
    const requested = await web.detail(session.sessionToken, fixture.view.publicCode);
    assert.equal(requested.resolutionState, 'REFUND_REQUESTED');
    assert.equal(requested.canRequestRefund, false);
    await assert.rejects(service.ownerAction(fixture.orderId, 'PENDING_CONFIRMATION', 'owner', 1), /REFUND_TRANSITION_CONFLICT/);
    await service.ownerAction(fixture.orderId, 'REVIEW', 'owner', 1);
    await assert.rejects(service.ownerAction(fixture.orderId, 'REVIEW', 'owner', 2), /REFUND_TRANSITION_CONFLICT/);
    await assert.rejects(service.ownerAction(fixture.orderId, 'PENDING_CONFIRMATION', 'owner', 2), /REFUND_EVIDENCE_REQUIRED/);
    const evidence = { reference: 'isolated-bank-evidence', hash: 'b'.repeat(64) };
    const pending = await service.ownerAction(fixture.orderId, 'PENDING_CONFIRMATION', 'owner', 2, evidence);
    assert.equal(pending!.revision, 3);
    assert.equal(pending!.refundState, 'REFUND_PENDING');
    assert.equal(pending!.paymentState, 'PAID');
    assert.equal(pending!.resolutionState, 'REFUND_PENDING_CONFIRMATION');
    assert.equal(pending!.canReview, false);
    assert.equal((await web.detail(session.sessionToken, fixture.view.publicCode)).refundStatus, 'PENDING_CONFIRMATION');
    assert.equal((await web.detail(session.sessionToken, fixture.view.publicCode)).refundConsiderationAmountVnd, fixture.view.amountVnd);
    const recorded = (await db.pool.query('SELECT evidence_reference,evidence_hash,verified_at,verified_by FROM refund_requests WHERE order_id=$1', [fixture.orderId])).rows[0]!;
    assert.deepEqual(recorded, { evidence_reference: evidence.reference, evidence_hash: evidence.hash, verified_at: null, verified_by: null });
    await assert.rejects(service.ownerAction(fixture.orderId, 'REJECTED', 'owner', 3), /REFUND_TRANSITION_CONFLICT/);
    await assert.rejects(service.ownerAction(fixture.orderId, 'REFUNDED', 'owner', 3, evidence), /REFUND_NOT_VERIFIED/);
    assert.equal((await db.pool.query("SELECT count(*)::int n FROM recovery_notifications WHERE event='P17_REFUND_PENDING_CONFIRMATION'")).rows[0]!.n, 1);
    assert.equal(pending!.canVerifyRefund, false);
  } finally { await db.close(); }
});

test('P17 trusted verifier records REFUNDED only after external verification and CAS', async () => {
  const db = await isolatedTestDatabase();
  try {
    const fixture = await isolatedLivePaidFixture(db.pool, 1);
    const customer = new CustomerRepository(db.pool, fixture.customer);
    const service = new OrderResolutionService(db.pool);
    await customer.requestRefund('101', fixture.view.publicCode);
    await service.ownerAction(fixture.orderId, 'REVIEW', 'owner', 1);
    const evidence = { reference: 'isolated-bank-confirmation', hash: '9'.repeat(64) };
    await service.ownerAction(fixture.orderId, 'PENDING_CONFIRMATION', 'owner', 2, evidence);
    const rejected = new OrderResolutionService(db.pool, async (input) => ({
      verifiedBy: 'isolated-bank', verifiedAt: new Date(), amountVnd: input.amountVnd + 1,
      currency: 'VND' as const, reference: input.reference, hash: input.hash,
    }));
    await assert.rejects(rejected.ownerAction(fixture.orderId, 'REFUNDED', 'owner', 3), /REFUND_NOT_VERIFIED/);
    assert.equal((await service.get(fixture.orderId))!.refundState, 'REFUND_PENDING');
    let verifierCalls = 0;
    const trusted = new OrderResolutionService(db.pool, async (input) => {
      verifierCalls++;
      return {
        verifiedBy: 'bank:isolated', verifiedAt: new Date(), amountVnd: input.amountVnd,
        currency: 'VND' as const, reference: input.reference, hash: input.hash,
      };
    });
    const final = await trusted.ownerAction(fixture.orderId, 'REFUNDED', 'owner', 3);
    assert.equal(verifierCalls, 1);
    assert.equal(final!.refundState, 'REFUNDED');
    assert.equal(final!.resolutionState, 'REFUNDED');
    assert.equal(final!.refundRequest!.status, 'REFUNDED');
    assert.equal(final!.canVerifyRefund, false);
    assert.equal((await db.pool.query('SELECT verified_by,verified_at FROM refund_requests WHERE order_id=$1', [fixture.orderId])).rows[0]!.verified_by, 'bank:isolated');
    assert.equal((await db.pool.query('SELECT refund_state,order_resolution_state FROM orders WHERE id=$1', [fixture.orderId])).rows[0]!.refund_state, 'REFUNDED');
  } finally { await db.close(); }
});

test('P17 verified capture, cross-entry-point request race, Owner revision conflict and audit', async () => {
  const db = await isolatedTestDatabase();
  try {
    const fixture = await isolatedLivePaidFixture(db.pool, 1);
    const customer = new CustomerRepository(db.pool, fixture.customer);
    const service = new OrderResolutionService(db.pool);
    const before = (await db.pool.query('SELECT count(*)::int n FROM worker_jobs')).rows[0]!.n;
    const captured = await service.get(fixture.orderId);
    assert.equal(captured!.capturedAmountVnd, fixture.view.amountVnd);
    assert.equal(captured!.capturedCurrency, 'VND');
    assert.equal((await customer.orderResolution('101', fixture.view.publicCode)).refundConsiderationAmountVnd, fixture.view.amountVnd);
    for (let i = 0; i < 10; i++) await customer.orderResolution('101', fixture.view.publicCode);
    assert.equal((await db.pool.query('SELECT count(*)::int n FROM worker_jobs')).rows[0]!.n, before);
    await Promise.all([
      customer.requestRefund('101', fixture.view.publicCode),
      service.request(fixture.orderId, '101'),
      customer.requestRefund('101', fixture.view.publicCode),
    ]);
    assert.equal((await db.pool.query('SELECT count(*)::int n FROM refund_requests')).rows[0]!.n, 1);
    assert.equal((await db.pool.query("SELECT count(*)::int n FROM recovery_notifications WHERE event='P17_REFUND_REQUESTED'")).rows[0]!.n, 1);
    const reviewed = await service.ownerAction(fixture.orderId, 'REVIEW', 'test-owner', 1);
    assert.equal(reviewed!.revision, 2);
    assert.equal(reviewed!.refundRequest!.status, 'REVIEW');
    await assert.rejects(service.ownerAction(fixture.orderId, 'REJECTED', 'test-owner', 1), /REVISION_CONFLICT/);
    await assert.rejects(service.ownerAction(fixture.orderId, 'REFUNDED', 'test-owner', 2, {reference:'arbitrary',hash:'a'.repeat(64)}), /REFUND_NOT_VERIFIED/);
    assert.equal((await customer.requestRefund('101', fixture.view.publicCode)).refundStatus, 'REVIEW');
    assert.equal((await db.pool.query("SELECT count(*)::int n FROM audit_logs WHERE action='P17_REFUND_ACTION'")).rows[0]!.n, 1);
    assert.equal((await service.get(fixture.orderId))!.timeline.length, 2);
    const app = createApi({ orderResolution: service, verifyAdmin: async (req) =>
      req.headers.authorization === 'Bearer owner' ? {subject:'test-owner', role:'owner'} :
        req.headers.authorization === 'Bearer admin' ? {subject:'test-admin', role:'admin'} : null });
    try {
      const url = `/admin/order-resolutions/${fixture.orderId}/REVIEW`;
      assert.equal((await app.inject({url:'/admin/order-resolutions'})).statusCode, 401);
      assert.equal((await app.inject({method:'POST',url,headers:{authorization:'Bearer admin'},payload:{revision:2}})).statusCode, 403);
      assert.equal((await app.inject({method:'POST',url,headers:{authorization:'Bearer owner'},payload:{revision:2,amountVnd:1}})).statusCode, 422);
      assert.equal((await app.inject({method:'POST',url,headers:{authorization:'Bearer owner'},payload:{revision:1}})).statusCode, 409);
      assert.equal((await app.inject({url:'/admin/order-resolutions?status=FAKE',headers:{authorization:'Bearer owner'}})).statusCode, 400);
      const response = await app.inject({url:`/admin/order-resolutions/${fixture.orderId}`,headers:{authorization:'Bearer owner'}});
      assert.equal(response.statusCode,200);
      assert.equal(response.json().data.revision,2);
      assert.doesNotMatch(response.body,/owner_telegram|ciphertext|provider_transaction_id/);
    } finally { await app.close(); }
  } finally { await db.close(); }
});

test('P17 expired dispatch leases block recording and concurrent Owners commit one transition', async () => {
  const db = await isolatedTestDatabase();
  try {
    const fixture = await isolatedLivePaidFixture(db.pool, 1);
    const customer = new CustomerRepository(db.pool, fixture.customer);
    const service = new OrderResolutionService(db.pool);
    await customer.requestRefund('101', fixture.view.publicCode);
    await service.ownerAction(fixture.orderId, 'REVIEW', 'owner', 1);
    assert.equal((await service.get(fixture.orderId))!.canRecordRefund, true);
    const evidence = { reference: 'isolated-evidence', hash: 'd'.repeat(64) };
    for (const kind of ['PURCHASE', 'DELIVERY']) {
      await db.pool.query(`INSERT INTO worker_jobs(kind,aggregate_id,dedupe_key,payload)
        VALUES($1,$2,$3,'{}') ON CONFLICT DO NOTHING`, [kind, fixture.orderId, `p17-${kind}-${fixture.orderId}`]);
      await db.pool.query(`UPDATE worker_jobs SET state='RUNNING',locked_by='isolated-worker',
        lease_token=gen_random_uuid(),lease_expires_at=now()-interval '1 second'
        WHERE aggregate_id=$1 AND kind=$2`, [fixture.orderId, kind]);
      assert.equal((await service.get(fixture.orderId))!.canRecordRefund, false);
      await assert.rejects(service.ownerAction(fixture.orderId, 'PENDING_CONFIRMATION', 'owner', 2, evidence), /REFUND_DELIVERY_CONFLICT/);
      assert.equal((await service.get(fixture.orderId))!.revision, 2);
      await db.pool.query(`UPDATE worker_jobs SET state='FAILED',locked_by=NULL,lease_token=NULL,lease_expires_at=NULL
        WHERE aggregate_id=$1 AND kind=$2`, [fixture.orderId, kind]);
    }
    const results = await Promise.allSettled([
      service.ownerAction(fixture.orderId, 'PENDING_CONFIRMATION', 'owner-a', 2, evidence),
      service.ownerAction(fixture.orderId, 'REJECTED', 'owner-b', 2, undefined, { reason: 'Customer selected delivery after review' }),
    ]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    const failed = results.find((r) => r.status === 'rejected');
    assert.ok(failed?.status === 'rejected' && failed.reason.code === 'REVISION_CONFLICT');
    const final = await service.get(fixture.orderId);
    assert.equal(final!.revision, 3);
    assert.equal(final!.timeline.length, 3);
    assert.equal(final!.canRecordRefund, false);
    assert.equal(final!.paymentState, 'PAID');
    assert.equal((await db.pool.query(`SELECT count(*)::int n FROM recovery_notifications
      WHERE order_id=$1 AND event IN ('P17_REFUND_PENDING_CONFIRMATION','P17_REFUND_REJECTED')`, [fixture.orderId])).rows[0]!.n, 1);
  } finally { await db.close(); }
});

test('P17 database guards reject unverified direct refund transitions', async () => {
  const db = await isolatedTestDatabase();
  try {
    const fixture = await isolatedLivePaidFixture(db.pool, 1);
    await db.pool.query(`INSERT INTO refund_requests(order_id,owner_telegram_snapshot,amount_vnd)
      SELECT id,owner_telegram_snapshot,total_snapshot_vnd FROM orders WHERE id=$1`, [fixture.orderId]);
    await assert.rejects(
      db.pool.query("UPDATE refund_requests SET status='PENDING_CONFIRMATION' WHERE order_id=$1", [fixture.orderId]),
      /P17_ILLEGAL_REFUND_TRANSITION/,
    );
    await db.pool.query("UPDATE refund_requests SET status='REVIEW' WHERE order_id=$1", [fixture.orderId]);
    await assert.rejects(
      db.pool.query("UPDATE refund_requests SET status='PENDING_CONFIRMATION' WHERE order_id=$1", [fixture.orderId]),
      /P17_REFUND_EVIDENCE_REQUIRED/,
    );
    await db.pool.query(`UPDATE refund_requests SET status='PENDING_CONFIRMATION',
      evidence_reference='isolated',evidence_hash=$2 WHERE order_id=$1`, [fixture.orderId, 'c'.repeat(64)]);
    await assert.rejects(
      db.pool.query("UPDATE refund_requests SET status='REJECTED' WHERE order_id=$1", [fixture.orderId]),
      /P17_ILLEGAL_REFUND_TRANSITION/,
    );
  } finally { await db.close(); }
});

test('P17 stock freshness exists before supplier dispatch and lost capture blocks pending refund', async () => {
  const db = await isolatedTestDatabase();
  try {
    const fixture = await isolatedLivePaidFixture(db.pool, 1);
    const customer = new CustomerRepository(db.pool, fixture.customer);
    const service = new OrderResolutionService(db.pool);
    await db.pool.query(`UPDATE supplier_products SET availability_status='AVAILABLE',
      availability_checked_at=now(),availability_source='P17_ISOLATED'
      WHERE supplier_product_id=(SELECT supplier_product_snapshot FROM orders WHERE id=$1)`, [fixture.orderId]);
    assert.equal((await service.get(fixture.orderId))!.stockFreshness?.source, 'P17_ISOLATED');
    await customer.requestRefund('101', fixture.view.publicCode);
    await service.ownerAction(fixture.orderId, 'REVIEW', 'owner', 1);
    await db.pool.query(`UPDATE payment_event_inbox SET amount=amount+1
      WHERE event_key IN (SELECT provider_event_id FROM payments WHERE order_id=$1)`, [fixture.orderId]);
    assert.equal((await service.get(fixture.orderId))!.canRecordRefund, false);
    await assert.rejects(service.ownerAction(fixture.orderId, 'PENDING_CONFIRMATION', 'owner', 2,
      { reference: 'isolated', hash: 'a'.repeat(64) }), /PAYMENT_CAPTURE_NOT_VERIFIED/);
    assert.equal((await service.get(fixture.orderId))!.refundState, 'NONE');
  } finally { await db.close(); }
});

test('P17 reconciling purchase accepts review request without purchase retry or refund', async () => {
  const db = await isolatedTestDatabase();
  try {
    const fixture = await isolatedLivePaidFixture(db.pool, 1);
    const customer = new CustomerRepository(db.pool, fixture.customer);
    const service = new OrderResolutionService(db.pool);
    await db.pool.query("UPDATE orders SET purchase_state='QUEUED' WHERE id=$1", [fixture.orderId]);
    await db.pool.query("UPDATE orders SET purchase_state='PURCHASING' WHERE id=$1", [fixture.orderId]);
    await db.pool.query("UPDATE orders SET purchase_state='RECONCILING' WHERE id=$1", [fixture.orderId]);
    const jobsBefore = (await db.pool.query('SELECT id,state,attempts FROM worker_jobs ORDER BY id')).rows;
    const status = await customer.orderResolution('101', fixture.view.publicCode);
    assert.equal(status.resolutionState, 'RECONCILING');
    assert.equal(status.canRequestRefund, true);
    const request = await customer.requestRefund('101', fixture.view.publicCode);
    assert.equal(request.refundStatus, 'REQUESTED');
    await service.ownerAction(fixture.orderId, 'REVIEW', 'owner', 1);
    await assert.rejects(
      service.ownerAction(fixture.orderId, 'PENDING_CONFIRMATION', 'owner', 2,
        { reference: 'unverified', hash: 'a'.repeat(64) }),
      /REFUND_OUTCOME_UNCERTAIN/,
    );
    assert.deepEqual((await db.pool.query('SELECT id,state,attempts FROM worker_jobs ORDER BY id')).rows, jobsBefore);
    assert.equal((await service.get(fixture.orderId))!.refundState, 'NONE');
    assert.equal((await service.get(fixture.orderId))!.refundRequest!.status, 'REVIEW');
  } finally { await db.close(); }
});

test('P17D refund verifier mismatches and fresh locked capture recheck fail closed', async () => {
  const db = await isolatedTestDatabase();
  try {
    const f = await isolatedLivePaidFixture(db.pool, 1);
    const service = new OrderResolutionService(db.pool);
    await service.request(f.orderId, '101');
    await service.ownerAction(f.orderId, 'REVIEW', 'owner', 1);
    const evidence = { reference: 'p17d-isolated-reference', hash: 'e'.repeat(64) };
    await service.ownerAction(f.orderId, 'PENDING_CONFIRMATION', 'owner', 2, evidence);
    const valid: TrustedRefundVerification = { verifiedBy: 'bank:isolated', verifiedAt: new Date(),
      amountVnd: f.view.amountVnd, currency: 'VND', ...evidence };
    const invalid = [null, { ...valid, amountVnd: valid.amountVnd + 1 },
      { ...valid, currency: 'USD' } as unknown as TrustedRefundVerification,
      { ...valid, reference: 'foreign' }, { ...valid, hash: 'f'.repeat(64) },
      { ...valid, verifiedBy: 'unsafe\nactor' }, { ...valid, verifiedAt: 'invalid' }];
    for (const result of invalid) {
      const checked = new OrderResolutionService(db.pool, async () => result);
      await assert.rejects(checked.ownerAction(f.orderId, 'REFUNDED', 'owner', 3), /REFUND_NOT_VERIFIED/);
      assert.equal((await service.get(f.orderId))!.revision, 3);
    }
    const corruptedDuringVerification = new OrderResolutionService(db.pool, async () => {
      // Isolated corruption fault, after preflight and before final row lock.
      await db.pool.query('UPDATE payment_event_inbox SET amount=amount+1 WHERE event_key IN (SELECT provider_event_id FROM payments WHERE order_id=$1)', [f.orderId]);
      return valid;
    });
    await assert.rejects(corruptedDuringVerification.ownerAction(f.orderId, 'REFUNDED', 'owner', 3), /PAYMENT_CAPTURE_NOT_VERIFIED/);
    const final = await service.get(f.orderId);
    assert.equal(final!.refundState, 'REFUND_PENDING');
    assert.equal(final!.revision, 3);
    assert.equal((await db.pool.query("SELECT count(*)::int n FROM audit_logs WHERE action='P17_REFUND_VERIFIED'")).rows[0]!.n, 0);
  } finally { await db.close(); }
});

test('P17D refund-first fences delivery; late ZIP ACK and overdue exclusions stay truthful', async () => {
  const db = await isolatedTestDatabase();
  const originalFetch = globalThis.fetch;
  const priorMode = process.env.PURCHASE_RUNTIME_MODE;
  let posts = 0, sends = 0;
  let zipStarted!: () => void, releaseZip!: () => void;
  const enteredZip = new Promise<void>((resolve) => { zipStarted = resolve; });
  const zipAck = new Promise<void>((resolve) => { releaseZip = resolve; });
  try {
    process.env.PURCHASE_RUNTIME_MODE = 'live';
    globalThis.fetch = async (url, init) => {
      const target = new URL(String(url));
      if (target.origin === 'https://sumistore.me' && target.pathname === '/api/partner/v1/orders' && init?.method === 'POST') {
        posts++;
        const input = JSON.parse(String(init.body));
        return new Response(JSON.stringify({ success: true, code: 'ORDER_COMPLETED', order: {
          order_code: `ISOLATED_${input.partner_ref}`, partner_ref: input.partner_ref, status: 'completed',
          product: { product_id: input.product_id }, quantity: input.quantity,
          unit_price: 10000, total_amount: input.quantity * 10000,
          accounts: Array.from({ length: input.quantity }, (_, i) => `ISOLATED_${input.partner_ref}_${i}`),
        } }), { status: 201 });
      }
      if (target.origin === 'https://api.telegram.org' && /\/(sendMessage|sendDocument)$/.test(target.pathname)) {
        sends++;
        if (target.pathname.endsWith('/sendDocument')) { zipStarted(); await zipAck; }
        return new Response(JSON.stringify({ ok: true, result: { message_id: sends, chat: { id: 101, type: 'private' } } }));
      }
      throw new Error('P17D_EXTERNAL_IO_FORBIDDEN');
    };
    // Insert aged fixtures with immutable timestamps intact; never rewrite a paid snapshot.
    await db.pool.query("ALTER TABLE orders ALTER COLUMN delivery_format SET DEFAULT 'ZIP_V1'; ALTER TABLE orders ALTER COLUMN created_at SET DEFAULT (now()-interval '25 hours'); UPDATE fulfillment_runtime_control SET cutover_at=now()-interval '26 hours' WHERE singleton");
    const engine = new FulfillmentEngine(db.pool,
      new LivePartnerPurchaseProvider({ apiKey: 'isolated', client: createSupplierAdapter({ LIVE_READ_ONLY_CONSENT: 'true', SUMISTORE_PARTNER_API_KEY: 'isolated', SUMISTORE_MIN_INTERVAL_MS: '0' }) }),
      new TelegramPrivateTransport('12345:ISOLATED_ONLY_TOKEN_1234567890'),
      { enabled: true, mode: 'LIVE', fixtureTag: 'P08_LIVE', testOwnerIds: [], currentKeyVersion: 'p17d',
        keyring: { p17d: randomBytes(32).toString('base64') }, customer: { callbackSecret: 's'.repeat(32), maxAgeSeconds: 3600 } });
    const service = new OrderResolutionService(db.pool);
    const first = await isolatedLivePaidFixture(db.pool, 1);
    await service.request(first.orderId, '101');
    await service.ownerAction(first.orderId, 'REVIEW', 'owner', 1);
    await service.ownerAction(first.orderId, 'PENDING_CONFIRMATION', 'owner', 2, { reference: 'isolated-pending', hash: 'd'.repeat(64) });
    await engine.purchaseTick();
    assert.equal(posts, 0);
    assert.equal(sends, 0);
    const trusted = new OrderResolutionService(db.pool, async (input) => ({ ...input, verifiedAt: new Date(), verifiedBy: 'bank:isolated' }));
    const finalized = await Promise.allSettled([
      trusted.ownerAction(first.orderId, 'REFUNDED', 'owner-a', 3),
      trusted.ownerAction(first.orderId, 'REFUNDED', 'owner-b', 3),
    ]);
    assert.equal(finalized.filter((r) => r.status === 'fulfilled').length, 1);
    await assert.rejects(trusted.ownerAction(first.orderId, 'REFUNDED', 'owner', 3), /REVISION_CONFLICT/);
    assert.equal((await db.pool.query("SELECT count(*)::int n FROM audit_logs WHERE action='P17_REFUND_VERIFIED'")).rows[0]!.n, 1);

    const delivered = await isolatedLivePaidFixture(db.pool, 1);
    await engine.purchaseTick();
    await engine.deliveryTick(); // info ACK; ZIP is still pending.
    const claim = await engine.claimDelivery();
    assert.ok(claim);
    const delivery = engine.processDelivery(claim);
    await enteredZip;
    await service.request(delivered.orderId, '101');
    await service.ownerAction(delivered.orderId, 'REVIEW', 'owner', 1);
    await assert.rejects(service.ownerAction(delivered.orderId, 'PENDING_CONFIRMATION', 'owner', 2,
      { reference: 'unverified', hash: 'c'.repeat(64) }), /REFUND_OUTCOME_UNCERTAIN/);
    releaseZip();
    await delivery;
    await assert.rejects(service.ownerAction(delivered.orderId, 'PENDING_CONFIRMATION', 'owner', 2,
      { reference: 'unverified', hash: 'c'.repeat(64) }), /REFUND_NOT_ELIGIBLE/);
    const overdue = await isolatedLivePaidFixture(db.pool, 1);
    assert.deepEqual((await service.list(undefined, 1, 25, true)).items.map((o) => o.orderId), [overdue.orderId]);
    assert.equal((await service.get(delivered.orderId))!.slaOverdue, false);
    assert.equal((await service.get(first.orderId))!.slaOverdue, false);
    assert.equal(posts, 1);
    assert.equal(sends, 2);
  } finally {
    releaseZip?.();
    globalThis.fetch = originalFetch;
    if (priorMode === undefined) delete process.env.PURCHASE_RUNTIME_MODE;
    else process.env.PURCHASE_RUNTIME_MODE = priorMode;
    await db.close();
  }
});

