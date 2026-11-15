import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isolatedTestDatabase } from '@sumistore/database';
import { CustomerRepository } from '@sumistore/customer';
import { isolatedLivePaidFixture } from '@sumistore/fulfillment/testing';
import { InterceptedTelegramTransport, RecoveryNotificationConsumer } from '@sumistore/fulfillment';
import { OrderResolutionService } from './order-resolution.js';
import { createApi } from './server.js';

test('refund contract: ambiguous supplier has audited next step, no purchase replay or terminal shortcut', async () => {
  const db = await isolatedTestDatabase();
  try {
    const f = await isolatedLivePaidFixture(db.pool, 1);
    const customer = new CustomerRepository(db.pool, f.customer);
    await customer.requestRefund('101', f.view.publicCode);
    const service = new OrderResolutionService(db.pool);
    await service.ownerAction(f.orderId, 'REVIEW', 'owner', 1);
    await db.pool.query("UPDATE orders SET purchase_state='QUEUED' WHERE id=$1", [f.orderId]);
    await db.pool.query("UPDATE orders SET purchase_state='PURCHASING' WHERE id=$1", [f.orderId]);
    await db.pool.query("UPDATE orders SET purchase_state='RECONCILING' WHERE id=$1", [f.orderId]);
    const before = (await db.pool.query('SELECT count(*)::int AS n FROM worker_jobs')).rows[0]!.n;
    const dto = (await service.get(f.orderId))!;
    assert.equal(dto.refundActions!.RECONCILE.enabled, true);
    assert.equal(dto.refundActions!.RECORD_MANUAL_REFUND.enabled, false);
    assert.equal(dto.refundActions!.RECORD_MANUAL_REFUND.reason, 'REFUND_SUPPLIER_UNCERTAIN');
    assert.equal(dto.nextStep, 'RECONCILE_SUPPLIER');
    const evidence = { reference: 'redacted-supplier-case', hash: 'a'.repeat(64) };
    const updated = (await service.ownerAction(f.orderId, 'RECONCILE', 'owner', 2, evidence, {
      reason: 'Supplier settlement pending; awaiting independently verified lookup',
    }))!;
    assert.equal(updated.revision, 3);
    assert.equal(updated.refundRequest!.status, 'REVIEW');
    await assert.rejects(
      service.ownerAction(f.orderId, 'RECONCILE', 'owner', 2, evidence, { reason: 'Replay' }),
      /REVISION_CONFLICT/,
    );
    await assert.rejects(
      service.ownerAction(f.orderId, 'PENDING_CONFIRMATION', 'owner', 3, evidence),
      /REFUND_OUTCOME_UNCERTAIN/,
    );
    await assert.rejects(
      service.ownerAction(f.orderId, 'REFUNDED', 'owner', 3),
      /REFUND_NOT_VERIFIED/,
    );
    assert.equal(
      (await db.pool.query('SELECT count(*)::int AS n FROM worker_jobs')).rows[0]!.n,
      before,
    );
    assert.equal(
      (
        await db.pool.query(
          "SELECT count(*)::int AS n FROM audit_logs WHERE action='P17_REFUND_RECONCILE'",
        )
      ).rows[0]!.n,
      1,
    );
    assert.equal(
      (
        await db.pool.query(
          "SELECT count(*)::int AS n FROM recovery_notifications WHERE order_id=$1 AND event='P17_REFUND_RECONCILE' AND state='PENDING'",
          [f.orderId],
        )
      ).rows[0]!.n,
      1,
    );
    assert.equal(updated.timeline.at(-1)!.action, 'RECONCILE');
    await service.ownerAction(f.orderId, 'RECONCILE', 'owner', 3, evidence, {
      reason: 'Internal supplier note must not appear in Telegram',
    });
    assert.equal(
      (
        await db.pool.query(
          "SELECT count(*)::int AS n FROM recovery_notifications WHERE order_id=$1 AND event='P17_REFUND_RECONCILE'",
          [f.orderId],
        )
      ).rows[0]!.n,
      1,
    );
    const transport = new InterceptedTelegramTransport('success');
    const consumer = new RecoveryNotificationConsumer(db.pool, transport);
    while (await consumer.tick()) {
      /* Drain only the isolated test outbox. */
    }
    assert.equal(
      transport.sent.filter((message) => message.text.includes('đang đối soát với nhà cung cấp'))
        .length,
      1,
    );
    assert.ok(
      transport.sent.every(
        (message) =>
          !message.text.includes('Internal supplier note') &&
          !message.text.includes(evidence.reference) &&
          !message.text.includes(evidence.hash),
      ),
    );
    assert.equal(
      (
        await db.pool.query(
          "SELECT state FROM recovery_notifications WHERE order_id=$1 AND event='P17_REFUND_RECONCILE'",
          [f.orderId],
        )
      ).rows[0]!.state,
      'SENT',
    );
    const app = createApi({
      orderResolution: service,
      verifyAdmin: async () => ({ subject: 'reader', role: 'admin' }),
    });
    try {
      const read = await app.inject({
        url: `/admin/order-resolutions/${f.orderId}`,
        headers: { authorization: 'Bearer admin' },
      });
      assert.ok(
        Object.values(read.json().data.refundActions).every(
          (v: unknown) => !(v as { enabled: boolean }).enabled,
        ),
      );
      const denied = await app.inject({
        method: 'POST',
        url: `/admin/order-resolutions/${f.orderId}/RECONCILE`,
        headers: { authorization: 'Bearer admin' },
        payload: { revision: 3, ...evidence, reason: 'Denied' },
      });
      assert.equal(denied.statusCode, 403);
    } finally {
      await app.close();
    }
  } finally {
    await db.close();
  }
});

test('manual refund evidence: exact amount, confirmation, immutability, normalized duplicate reference, independent verification and notification', async () => {
  const db = await isolatedTestDatabase();
  try {
    const f = await isolatedLivePaidFixture(db.pool, 1);
    const second = await isolatedLivePaidFixture(db.pool, 1);
    const service = new OrderResolutionService(db.pool);
    for (const fixture of [f, second]) {
      await new CustomerRepository(db.pool, fixture.customer).requestRefund(
        '101',
        fixture.view.publicCode,
      );
      await service.ownerAction(fixture.orderId, 'REVIEW', 'owner', 1);
    }
    const evidence = { reference: 'Bank:TX0001', hash: 'b'.repeat(64) };
    const input = {
      amountVnd: f.view.amountVnd,
      method: 'BANK_TRANSFER' as const,
      transferredAt: new Date(Date.now() - 1000).toISOString(),
      reason: 'Operator checked the redacted bank statement',
      confirmedTransferred: true,
    };
    for (const bad of [
      { ...input, amountVnd: 1 },
      { ...input, confirmedTransferred: false },
      { ...input, transferredAt: 'invalid' },
      { ...input, transferredAt: new Date(Date.now() + 60000).toISOString() },
    ]) {
      await assert.rejects(
        service.ownerAction(f.orderId, 'RECORD_MANUAL_REFUND', 'owner', 2, evidence, bad),
        /REFUND_MANUAL_EVIDENCE_REQUIRED/,
      );
    }
    const pending = (await service.ownerAction(
      f.orderId,
      'RECORD_MANUAL_REFUND',
      'owner',
      2,
      evidence,
      input,
    ))!;
    assert.equal(pending.refundState, 'REFUND_PENDING');
    assert.equal(pending.refundEvidence!.manualTransferRecorded, true);
    assert.equal(pending.canVerifyRefund, false);
    await assert.rejects(
      service.ownerAction(f.orderId, 'RECORD_MANUAL_REFUND', 'owner', 2, evidence, input),
      /REVISION_CONFLICT/,
    );
    await assert.rejects(
      service.ownerAction(
        second.orderId,
        'RECORD_MANUAL_REFUND',
        'owner',
        2,
        { ...evidence, reference: ' bank:tx0001 ' },
        input,
      ),
      /REFUND_REFERENCE_ALREADY_USED/,
    );
    assert.equal((await service.get(second.orderId))!.refundState, 'NONE');
    const secondEvidence = { reference: 'Bank:TX0002', hash: 'c'.repeat(64) };
    await service.ownerAction(second.orderId, 'PENDING_CONFIRMATION', 'owner', 2, secondEvidence);
    assert.equal(
      (await service.get(second.orderId))!.refundActions!.RECORD_MANUAL_REFUND.enabled,
      true,
    );
    await assert.rejects(
      service.ownerAction(second.orderId, 'RECORD_MANUAL_REFUND', 'owner', 3, evidence, input),
      /REFUND_EVIDENCE_IMMUTABLE/,
    );
    const enriched = (await service.ownerAction(
      second.orderId,
      'RECORD_MANUAL_REFUND',
      'owner',
      3,
      secondEvidence,
      input,
    ))!;
    assert.equal(enriched.refundEvidence!.manualTransferRecorded, true);
    assert.equal(enriched.refundRequest!.status, 'PENDING_CONFIRMATION');
    assert.equal(enriched.refundActions!.RECORD_MANUAL_REFUND.enabled, false);
    await assert.rejects(
      db.pool.query("UPDATE refund_requests SET evidence_reference='changed' WHERE order_id=$1", [
        f.orderId,
      ]),
      /REFUND_EVIDENCE_IMMUTABLE/,
    );
    await assert.rejects(
      service.ownerAction(f.orderId, 'REFUNDED', 'owner', 3),
      /REFUND_NOT_VERIFIED/,
    );
    // Independently injected verification is test-only; no runtime adapter exists.
    const verified = new OrderResolutionService(db.pool, async (value) => ({
      ...value,
      verifiedBy: 'bank:test-only',
      verifiedAt: new Date(),
    }));
    await verified.ownerAction(f.orderId, 'REFUNDED', 'owner', 3);
    assert.equal((await service.get(f.orderId))!.paymentState, 'PAID');
    assert.equal(
      (
        await db.pool.query(
          "SELECT count(*)::int AS n FROM recovery_notifications WHERE event='P17_REFUND_REFUNDED'",
        )
      ).rows[0]!.n,
      1,
    );
    const transport = new InterceptedTelegramTransport();
    const consumer = new RecoveryNotificationConsumer(db.pool, transport, { log: () => {} });
    for (let n = 0; n < 10 && (await consumer.tick()); n++) {
      /* Drain isolated outbox. */
    }
    assert.equal(
      transport.sent.filter((m) => m.text.includes('Khoản hoàn tiền đã được xác minh')).length,
      1,
    );
    await consumer.tick();
    assert.equal(
      transport.sent.filter((m) => m.text.includes('Khoản hoàn tiền đã được xác minh')).length,
      1,
    );
  } finally {
    await db.close();
  }
});

test('rejection requires a customer reason; API enforces action-specific fields and owner-only mutation', async () => {
  const db = await isolatedTestDatabase();
  try {
    const f = await isolatedLivePaidFixture(db.pool, 1);
    await new CustomerRepository(db.pool, f.customer).requestRefund('101', f.view.publicCode);
    const service = new OrderResolutionService(db.pool);
    await assert.rejects(
      service.ownerAction(f.orderId, 'REJECTED', 'owner', 1),
      /REFUND_REASON_REQUIRED/,
    );
    const app = createApi({
      orderResolution: service,
      verifyAdmin: async () => ({ subject: 'owner', role: 'owner' }),
    });
    try {
      const url = `/admin/order-resolutions/${f.orderId}/REJECTED`;
      const headers = { authorization: 'Bearer owner' };
      assert.equal(
        (await app.inject({ method: 'POST', url, headers, payload: { revision: 1 } })).json().error
          .code,
        'REFUND_REASON_REQUIRED',
      );
      assert.equal(
        (
          await app.inject({
            method: 'POST',
            url,
            headers,
            payload: { revision: 1, reason: 'Customer requested delivery instead', amountVnd: 1 },
          })
        ).statusCode,
        422,
      );
      const result = await app.inject({
        method: 'POST',
        url,
        headers,
        payload: { revision: 1, reason: 'Customer requested delivery instead' },
      });
      assert.equal(result.statusCode, 200);
      assert.equal(
        result.json().data.refundRequest.rejectionReason,
        'Customer requested delivery instead',
      );
    } finally {
      await app.close();
    }
    const { recoveryNotificationText } = await import('@sumistore/fulfillment');
    assert.ok(
      recoveryNotificationText({
        publicCode: f.view.publicCode,
        title: f.view.title,
        reasonCode: 'REFUND_REJECTED',
        rejectionReason: 'Customer requested delivery instead',
      }).includes('Lý do: Customer requested delivery instead'),
    );
    const transport = new InterceptedTelegramTransport();
    await new RecoveryNotificationConsumer(db.pool, transport, { log: () => {} }).tick();
    assert.ok(transport.sent[0]!.text.includes('Lý do: Customer requested delivery instead'));
  } finally {
    await db.close();
  }
});

test('0037 upgrades existing rejected history without rewriting it and is repeatable', async () => {
  const db = await isolatedTestDatabase({
    throughMigration: '0036_payos_crypto_schema_resolution.sql',
  });
  try {
    // Seed historical rows with the historical schema: current checkout code
    // intentionally requires migrations newer than the one under test.
    const customerId = (
      await db.pool.query("INSERT INTO customers(telegram_user_id) VALUES('101') RETURNING id")
    ).rows[0]!.id;
    const orderId = (
      await db.pool.query(
        "INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd,payment_state) VALUES('SSLEGACYREFUND',$1,1,25000,'PAID') RETURNING id",
        [customerId],
      )
    ).rows[0]!.id;
    await db.pool.query(
      "INSERT INTO refund_requests(order_id,owner_telegram_snapshot,amount_vnd,status) VALUES($1,'101',25000,'REJECTED')",
      [orderId],
    );
    const migration = await readFile(
      new URL('../../../supabase/migrations/0037_refund_evidence_contract.sql', import.meta.url),
      'utf8',
    );
    await db.pool.query(migration);
    await db.pool.query(migration);
    assert.equal(
      (await db.pool.query('SELECT rejection_reason FROM refund_requests')).rows[0]!
        .rejection_reason,
      null,
    );
  } finally {
    await db.close();
  }
});

test('two owners recording the same bank transaction on different orders have one winner', async () => {
  const db = await isolatedTestDatabase();
  try {
    const service = new OrderResolutionService(db.pool);
    const fixtures = [
      await isolatedLivePaidFixture(db.pool, 1),
      await isolatedLivePaidFixture(db.pool, 1),
    ];
    for (const f of fixtures) {
      await new CustomerRepository(db.pool, f.customer).requestRefund('101', f.view.publicCode);
      await service.ownerAction(f.orderId, 'REVIEW', 'owner', 1);
    }
    const input = {
      amountVnd: fixtures[0]!.view.amountVnd,
      method: 'BANK_TRANSFER' as const,
      transferredAt: new Date(Date.now() - 1000).toISOString(),
      reason: 'Isolated redacted bank proof',
      confirmedTransferred: true,
    };
    const outcomes = await Promise.allSettled(
      fixtures.map((f, i) =>
        service.ownerAction(
          f.orderId,
          'RECORD_MANUAL_REFUND',
          `owner-${i}`,
          2,
          { reference: 'SAME-BANK-REFERENCE', hash: String(i + 1).repeat(64) },
          input,
        ),
      ),
    );
    assert.equal(outcomes.filter((o) => o.status === 'fulfilled').length, 1);
    assert.equal(
      (outcomes.find((o) => o.status === 'rejected') as PromiseRejectedResult).reason.code,
      'REFUND_REFERENCE_ALREADY_USED',
    );
    assert.equal(
      (
        await db.pool.query(
          "SELECT count(*)::int AS n FROM orders WHERE refund_state='REFUND_PENDING'",
        )
      ).rows[0]!.n,
      1,
    );
    assert.equal(
      (
        await db.pool.query(
          "SELECT count(*)::int AS n FROM refund_request_events WHERE action='RECORD_MANUAL_REFUND'",
        )
      ).rows[0]!.n,
      1,
    );
  } finally {
    await db.close();
  }
});
