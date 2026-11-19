import test from 'node:test';
import assert from 'node:assert/strict';
import type { Pool } from 'pg';
import type { RefundAdminAction, RefundAdminActionInput } from '@sumistore/contracts';
import { isolatedTestDatabase } from '@sumistore/database';
import { isolatedLivePaidFixture } from '@sumistore/fulfillment/testing';
import { OrderResolutionService } from './order-resolution.js';

const evidence = { reference: 'isolated-bank-transfer', hash: 'a'.repeat(64) };

async function financialSnapshot(pool: Pool, orderId: string) {
  const results = await Promise.all([
    pool.query('SELECT refund_state,order_resolution_state FROM orders WHERE id=$1', [orderId]),
    pool.query('SELECT * FROM refund_requests WHERE order_id=$1', [orderId]),
    pool.query('SELECT * FROM refund_request_events WHERE order_id=$1 ORDER BY id', [orderId]),
    pool.query(
      'SELECT * FROM audit_logs WHERE aggregate_id IN (SELECT id FROM refund_requests WHERE order_id=$1) ORDER BY id',
      [orderId],
    ),
    pool.query('SELECT * FROM recovery_notifications WHERE order_id=$1 ORDER BY id', [orderId]),
  ]);
  return results.map((result) => result.rows);
}

async function injectPersistenceFailure(
  pool: Pool,
  target: 'audit_logs' | 'recovery_notifications',
  work: () => Promise<unknown>,
) {
  await pool.query(`CREATE TRIGGER isolated_ledger_failure BEFORE INSERT ON ${target}
    FOR EACH ROW EXECUTE FUNCTION isolated_fail_ledger()`);
  try {
    await assert.rejects(work(), /ISOLATED_LEDGER_UNAVAILABLE/);
  } finally {
    await pool.query(`DROP TRIGGER isolated_ledger_failure ON ${target}`);
  }
}

test('all refund action paths roll back state, evidence, revision, audit and outbox together', async () => {
  const db = await isolatedTestDatabase();
  try {
    const fixture = await isolatedLivePaidFixture(db.pool, 1);
    const service = new OrderResolutionService(db.pool);
    const trusted = new OrderResolutionService(db.pool, async (input) => ({
      ...input,
      verifiedBy: 'bank:isolated',
      verifiedAt: new Date(),
    }));
    await service.request(fixture.orderId, '101');
    await db.pool
      .query(`CREATE FUNCTION isolated_fail_ledger() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'ISOLATED_LEDGER_UNAVAILABLE'; END $$`);

    const checkRollback = async (
      action: RefundAdminAction,
      revision: number,
      input: Partial<RefundAdminActionInput> = {},
    ) => {
      const before = await financialSnapshot(db.pool, fixture.orderId);
      for (const target of ['audit_logs', 'recovery_notifications'] as const) {
        await injectPersistenceFailure(db.pool, target, () =>
          trusted.ownerAction(
            fixture.orderId,
            action,
            'owner',
            revision,
            action === 'REFUNDED' || action === 'REVIEW' || action === 'REJECTED'
              ? undefined
              : evidence,
            input,
          ),
        );
        assert.deepEqual(
          await financialSnapshot(db.pool, fixture.orderId),
          before,
          `${action}: ${target} failure must roll back the entire ledger`,
        );
      }
    };

    await checkRollback('REVIEW', 1);
    await service.ownerAction(fixture.orderId, 'REVIEW', 'owner', 1);
    await checkRollback('RECONCILE', 2, { reason: 'Supplier settlement is still being reviewed' });
    await checkRollback('REJECTED', 2, { reason: 'Customer chose delivery after review' });
    await checkRollback('PENDING_CONFIRMATION', 2);
    await checkRollback('RECORD_MANUAL_REFUND', 2, {
      amountVnd: fixture.view.amountVnd,
      method: 'BANK_TRANSFER',
      transferredAt: new Date(Date.now() - 1000).toISOString(),
      reason: 'Operator recorded the exact bank transfer',
      confirmedTransferred: true,
    });
    await service.ownerAction(fixture.orderId, 'PENDING_CONFIRMATION', 'owner', 2, evidence);
    await checkRollback('REFUNDED', 3);
    // A recovered database can commit exactly one final transition after all failures.
    const final = await trusted.ownerAction(fixture.orderId, 'REFUNDED', 'owner', 3);
    assert.equal(final!.revision, 4);
    assert.equal(final!.refundState, 'REFUNDED');
    assert.equal(final!.timeline.filter((event) => event.action === 'REFUNDED').length, 1);
  } finally {
    await db.close();
  }
});

test('zero-row refund CAS or final order update never commits a partial financial outcome', async () => {
  const db = await isolatedTestDatabase();
  try {
    const fixture = await isolatedLivePaidFixture(db.pool, 1);
    const service = new OrderResolutionService(db.pool);
    const trusted = new OrderResolutionService(db.pool, async (input) => ({
      ...input,
      verifiedBy: 'bank:isolated',
      verifiedAt: new Date(),
    }));
    await service.request(fixture.orderId, '101');
    await db.pool
      .query(`CREATE FUNCTION isolated_skip_update() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RETURN NULL; END $$`);
    const skipUpdate = async (
      table: 'refund_requests' | 'orders',
      work: () => Promise<unknown>,
      error: string,
    ) => {
      const before = await financialSnapshot(db.pool, fixture.orderId);
      await db.pool.query(`CREATE TRIGGER isolated_skip_update BEFORE UPDATE ON ${table}
        FOR EACH ROW EXECUTE FUNCTION isolated_skip_update()`);
      try {
        await assert.rejects(work(), { code: error });
      } finally {
        await db.pool.query(`DROP TRIGGER isolated_skip_update ON ${table}`);
      }
      assert.deepEqual(await financialSnapshot(db.pool, fixture.orderId), before);
    };

    await skipUpdate(
      'refund_requests',
      () => service.ownerAction(fixture.orderId, 'REVIEW', 'owner', 1),
      'REVISION_CONFLICT',
    );
    await service.ownerAction(fixture.orderId, 'REVIEW', 'owner', 1);
    await skipUpdate(
      'refund_requests',
      () =>
        service.ownerAction(fixture.orderId, 'RECONCILE', 'owner', 2, evidence, {
          reason: 'Read-only reconciliation evidence',
        }),
      'REVISION_CONFLICT',
    );
    await skipUpdate(
      'refund_requests',
      () => service.ownerAction(fixture.orderId, 'PENDING_CONFIRMATION', 'owner', 2, evidence),
      'REVISION_CONFLICT',
    );
    await service.ownerAction(fixture.orderId, 'PENDING_CONFIRMATION', 'owner', 2, evidence);
    await skipUpdate(
      'refund_requests',
      () => trusted.ownerAction(fixture.orderId, 'REFUNDED', 'owner', 3),
      'REVISION_CONFLICT',
    );
    await skipUpdate(
      'orders',
      () => trusted.ownerAction(fixture.orderId, 'REFUNDED', 'owner', 3),
      'REFUND_OUTCOME_UNCERTAIN',
    );
  } finally {
    await db.close();
  }
});

test('refund verifier holds no order lock and a changed revision invalidates the external proof', async () => {
  const db = await isolatedTestDatabase();
  try {
    const fixture = await isolatedLivePaidFixture(db.pool, 1);
    const service = new OrderResolutionService(db.pool);
    await service.request(fixture.orderId, '101');
    await service.ownerAction(fixture.orderId, 'REVIEW', 'owner', 1);
    await service.ownerAction(fixture.orderId, 'PENDING_CONFIRMATION', 'owner', 2, evidence);
    const before = await financialSnapshot(db.pool, fixture.orderId);
    const unavailable = new OrderResolutionService(db.pool, async () => {
      throw new Error('bank unavailable');
    });
    await assert.rejects(unavailable.ownerAction(fixture.orderId, 'REFUNDED', 'owner', 3), {
      code: 'REFUND_VERIFICATION_FAILED',
      status: 502,
    });
    assert.deepEqual(await financialSnapshot(db.pool, fixture.orderId), before);

    let verifierFinished = false;
    const trusted = new OrderResolutionService(db.pool, async (input) => {
      const client = await db.pool.connect();
      try {
        await client.query('BEGIN');
        // NOWAIT would fail if the workflow were holding either financial row lock.
        await client.query(
          'SELECT r.id FROM refund_requests r JOIN orders o ON o.id=r.order_id WHERE o.id=$1 FOR UPDATE NOWAIT',
          [fixture.orderId],
        );
        await client.query('UPDATE refund_requests SET revision=revision+1 WHERE order_id=$1', [
          fixture.orderId,
        ]);
        await client.query('COMMIT');
        verifierFinished = true;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
      return { ...input, verifiedBy: 'bank:isolated', verifiedAt: new Date() };
    });
    await assert.rejects(trusted.ownerAction(fixture.orderId, 'REFUNDED', 'owner', 3), {
      code: 'REVISION_CONFLICT',
    });
    assert.equal(verifierFinished, true);
    const after = await financialSnapshot(db.pool, fixture.orderId);
    // Only the deliberately injected concurrent revision bump may survive.
    before[1]![0]!.revision = 4;
    // The database trigger updates the timestamp when that revision changes.
    before[1]![0]!.updated_at = after[1]![0]!.updated_at;
    assert.deepEqual(after, before);
    assert.equal((await service.get(fixture.orderId))!.refundState, 'REFUND_PENDING');
  } finally {
    await db.close();
  }
});
