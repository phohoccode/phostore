import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { isolatedTestDatabase } from '@sumistore/database';
import { isolatedLivePaidFixture } from './testing.js';
import {
  InterceptedTelegramTransport,
  TelegramPrivateTransport,
  type PrivateDeliveryTransport,
} from './delivery.js';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { FulfillmentReadRepository } from './read.js';
import {
  RecoveryNotificationConsumer,
  recoveryNotificationText,
} from './recovery-notifications.js';

let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;

before(async () => {
  db = await isolatedTestDatabase();
});
after(async () => db?.close());
beforeEach(async () => {
  await db.pool.query(
    'TRUNCATE categories,customers,orders,worker_jobs,payments,payment_intents,payment_events,payment_event_inbox,payment_notifications,supplier_purchases,fulfillments,reconciliation_cases,purchase_events,synthetic_purchase_authorizations,audit_logs,recovery_notifications CASCADE',
  );
});

async function notice(reasonCode = 'SUPPLIER_CONFIRMED_OUT_OF_STOCK', paid = true) {
  const fixture = await isolatedLivePaidFixture(db.pool, 1, paid);
  await db.pool.query('INSERT INTO reconciliation_cases(order_id,reason_code) VALUES($1,$2)', [
    fixture.orderId,
    reasonCode,
  ]);
  await db.pool.query(`INSERT INTO recovery_notifications(order_id,reason_code) VALUES($1,$2)`, [
    fixture.orderId,
    reasonCode,
  ]);
  return fixture;
}

test('PAID recovery sends once and records a Telegram message id without changing fulfillment', async () => {
  const fixture = await notice();
  const transport = new InterceptedTelegramTransport();
  const consumer = new RecoveryNotificationConsumer(db.pool, transport);
  assert.equal(await consumer.tick(), true);
  assert.equal(transport.calls, 1);
  const row = (await db.pool.query('SELECT state,telegram_message_id FROM recovery_notifications'))
    .rows[0]!;
  assert.equal(row.state, 'SENT');
  assert.match(String(row.telegram_message_id), /^TEST_MESSAGE_/);
  const order = (
    await db.pool.query(
      'SELECT payment_state,purchase_state,fulfillment_state FROM orders WHERE id=$1',
      [fixture.orderId],
    )
  ).rows[0]!;
  assert.deepEqual(order, {
    payment_state: 'PAID',
    purchase_state: 'NOT_QUEUED',
    fulfillment_state: 'NOT_READY',
  });
});

test('P17 refund request reuses the existing recovery notification consumer exactly once', async () => {
  const fixture = await isolatedLivePaidFixture(db.pool, 1);
  await db.pool.query("INSERT INTO refund_requests(order_id,owner_telegram_snapshot,amount_vnd) SELECT $1,owner_telegram_snapshot,total_snapshot_vnd FROM orders WHERE id=$1", [fixture.orderId]);
  await db.pool.query("INSERT INTO recovery_notifications(order_id,event,reason_code) VALUES($1,'P17_REFUND_REQUESTED','REFUND_REQUESTED')", [fixture.orderId]);
  const transport = new InterceptedTelegramTransport('success');
  const consumer = new RecoveryNotificationConsumer(db.pool, transport);
  assert.equal(await consumer.tick(), true);
  assert.equal(transport.sent.length, 1);
  assert.match(transport.sent[0]!.text, /Đã tiếp nhận yêu cầu hoàn tiền/);
  assert.equal((await db.pool.query("SELECT state FROM recovery_notifications WHERE event='P17_REFUND_REQUESTED'")).rows[0]!.state, 'SENT');
  assert.equal(await consumer.tick(), false);
});

test('ambiguous recovery uses neutral language', () => {
  const text = recoveryNotificationText({
    publicCode: 'SSABC',
    title: 'Safe product',
    reasonCode: 'PURCHASE_LEASE_LOST',
  });
  assert.match(text, /chưa xác nhận khả năng cung cấp/);
  assert.doesNotMatch(text, /hết hàng/);
  for (const title of ['password=SECRET', 'https://supplier.invalid/private', '<b>unsafe</b>', 'api_key=SECRET']) {
    assert.doesNotMatch(recoveryNotificationText({ publicCode: 'SSABC', title, reasonCode: 'TIMEOUT' }), /SECRET|supplier.invalid|<b>/);
  }
});

test('P17 review, pending confirmation and rejection reuse the outbox without duplicate sends', async () => {
  const fixture = await isolatedLivePaidFixture(db.pool, 1);
  await db.pool.query(`INSERT INTO refund_requests(order_id,owner_telegram_snapshot,amount_vnd)
    SELECT id,owner_telegram_snapshot,total_snapshot_vnd FROM orders WHERE id=$1`, [fixture.orderId]);
  const transport = new InterceptedTelegramTransport();
  const consumer = new RecoveryNotificationConsumer(db.pool, transport);
  for (const [status, expected] of [
    ['REVIEW', /Cửa hàng đang xem xét yêu cầu hoàn tiền/],
    ['PENDING_CONFIRMATION', /Khoản hoàn đang chờ xác minh/],
  ] as const) {
    if (status === 'PENDING_CONFIRMATION')
      await db.pool.query("UPDATE refund_requests SET evidence_reference='isolated',evidence_hash=$2,status=$3 WHERE order_id=$1", [fixture.orderId, 'a'.repeat(64), status]);
    else
      await db.pool.query('UPDATE refund_requests SET status=$2 WHERE order_id=$1', [fixture.orderId, status]);
    await db.pool.query(`INSERT INTO recovery_notifications(order_id,event,reason_code)
      VALUES($1,$2,$3) ON CONFLICT(order_id,event) DO NOTHING`,
    [fixture.orderId, `P17_REFUND_${status}`, `REFUND_${status}`]);
    assert.equal(await consumer.tick(), true);
    assert.match(transport.sent.at(-1)!.text, expected);
    assert.equal(await consumer.tick(), false);
  }
  const rejectedFixture = await isolatedLivePaidFixture(db.pool, 1);
  await db.pool.query(`INSERT INTO refund_requests(order_id,owner_telegram_snapshot,amount_vnd,status,rejection_reason)
    SELECT id,owner_telegram_snapshot,total_snapshot_vnd,'REJECTED','Customer selected delivery' FROM orders WHERE id=$1`, [rejectedFixture.orderId]);
  await db.pool.query(`INSERT INTO recovery_notifications(order_id,event,reason_code) VALUES($1,'P17_REFUND_REJECTED','REFUND_REJECTED')`, [rejectedFixture.orderId]);
  assert.equal(await consumer.tick(), true);
  assert.match(transport.sent.at(-1)!.text, /chưa được chấp thuận/);
  assert.equal(transport.calls, 3);
  assert.equal((await db.pool.query('SELECT refund_state FROM orders WHERE id=$1', [fixture.orderId])).rows[0]!.refund_state, 'NONE');
});

test('P17 supplier reconciliation sends a neutral customer status update', async () => {
  const fixture = await isolatedLivePaidFixture(db.pool, 1);
  await db.pool.query(`INSERT INTO refund_requests(order_id,owner_telegram_snapshot,amount_vnd,status)
    SELECT id,owner_telegram_snapshot,total_snapshot_vnd,'REVIEW' FROM orders WHERE id=$1`, [fixture.orderId]);
  await db.pool.query(`INSERT INTO recovery_notifications(order_id,event,reason_code)
    VALUES($1,'P17_REFUND_RECONCILE','REFUND_RECONCILE')`, [fixture.orderId]);
  const transport = new InterceptedTelegramTransport('success');
  const consumer = new RecoveryNotificationConsumer(db.pool, transport);
  assert.equal(await consumer.tick(), true);
  assert.match(transport.sent[0]!.text, /đang đối soát với nhà cung cấp/);
  assert.doesNotMatch(transport.sent[0]!.text, /đã hoàn tiền thành công/);
  assert.equal((await db.pool.query("SELECT state FROM recovery_notifications WHERE event='P17_REFUND_RECONCILE'")).rows[0]!.state, 'SENT');
  assert.equal(await consumer.tick(), false);
});

test('P17 supplier reconciliation notification is stale after a refund decision', async () => {
  const fixture = await isolatedLivePaidFixture(db.pool, 1);
  await db.pool.query(`INSERT INTO refund_requests(order_id,owner_telegram_snapshot,amount_vnd,status,rejection_reason)
    SELECT id,owner_telegram_snapshot,total_snapshot_vnd,'REJECTED','Customer chose delivery' FROM orders WHERE id=$1`, [fixture.orderId]);
  await db.pool.query(`INSERT INTO recovery_notifications(order_id,event,reason_code)
    VALUES($1,'P17_REFUND_RECONCILE','REFUND_RECONCILE')`, [fixture.orderId]);
  const transport = new InterceptedTelegramTransport();
  assert.equal(await new RecoveryNotificationConsumer(db.pool, transport).tick(), false);
  assert.equal(transport.calls, 0);
  assert.deepEqual((await db.pool.query("SELECT state,last_error_code FROM recovery_notifications WHERE event='P17_REFUND_RECONCILE'")).rows[0], {
    state: 'FAILED', last_error_code: 'STALE_REFUND_STATUS',
  });
});

test('P17 request notification is quarantined when the request already advanced to review', async () => {
  const fixture = await isolatedLivePaidFixture(db.pool, 1);
  await db.pool.query(`INSERT INTO refund_requests(order_id,owner_telegram_snapshot,amount_vnd,status)
    SELECT id,owner_telegram_snapshot,total_snapshot_vnd,'REVIEW' FROM orders WHERE id=$1`, [fixture.orderId]);
  await db.pool.query(`INSERT INTO recovery_notifications(order_id,event,reason_code)
    VALUES($1,'P17_REFUND_REQUESTED','REFUND_REQUESTED')`, [fixture.orderId]);
  const transport = new InterceptedTelegramTransport();
  assert.equal(await new RecoveryNotificationConsumer(db.pool, transport).tick(), false);
  assert.equal(transport.calls, 0);
  assert.deepEqual((await db.pool.query("SELECT state,last_error_code FROM recovery_notifications WHERE event='P17_REFUND_REQUESTED'")).rows[0], {
    state: 'FAILED', last_error_code: 'STALE_REFUND_STATUS',
  });
});

test('forward migration preserves SENT and quarantines legacy attempted pending/sending', async () => {
  await notice();
  await db.pool.query(`DROP TRIGGER recovery_notification_audit ON recovery_notifications;
    DROP INDEX recovery_notifications_pending_idx;
    ALTER TABLE recovery_notifications DROP COLUMN telegram_message_id, DROP COLUMN recipient_telegram_snapshot, DROP COLUMN dispatch_started_at;
    UPDATE recovery_notifications SET attempts=1;
    INSERT INTO recovery_notifications(order_id,event,reason_code,state,attempts)
      SELECT order_id,'LEGACY_SENT',reason_code,'SENT',1 FROM recovery_notifications;
    INSERT INTO recovery_notifications(order_id,event,reason_code,state,attempts)
      SELECT order_id,'LEGACY_SENDING',reason_code,'SENDING',1 FROM recovery_notifications WHERE event='PAID_RECOVERY'`);
  await db.pool.query(await readFile(new URL('../../../supabase/migrations/0025_recovery_notification_consumer.sql', import.meta.url), 'utf8'));
  const rows = (await db.pool.query('SELECT event,state FROM recovery_notifications ORDER BY event')).rows;
  assert.deepEqual(rows, [{ event: 'LEGACY_SENDING', state: 'UNKNOWN' }, { event: 'LEGACY_SENT', state: 'SENT' }, { event: 'PAID_RECOVERY', state: 'UNKNOWN' }]);
});

test('non-PAID orders are never sent', async () => {
  await notice('SUPPLIER_CONFIRMED_OUT_OF_STOCK', false);
  const transport = new InterceptedTelegramTransport();
  assert.equal(await new RecoveryNotificationConsumer(db.pool, transport).tick(), false);
  assert.equal(transport.calls, 0);
});

test('duplicate event, signed webhook replay and restart preserve one SENT record', async () => {
  const fixture = await notice();
  await Promise.all(Array.from({ length: 5 }, () => fixture.payment.webhook(fixture.body)));
  await db.pool.query(
    "INSERT INTO recovery_notifications(order_id,reason_code) VALUES($1,'TIMEOUT') ON CONFLICT(order_id,event) DO NOTHING",
    [fixture.orderId],
  );
  const transport = new InterceptedTelegramTransport();
  await new RecoveryNotificationConsumer(db.pool, transport).tick();
  assert.equal(await new RecoveryNotificationConsumer(db.pool, transport).tick(), false);
  assert.equal(transport.calls, 1);
  assert.equal(
    (await db.pool.query('SELECT count(*)::int n FROM recovery_notifications')).rows[0]!.n,
    1,
  );
});

test('pre-dispatch crash recovers; post-dispatch crash never automatically resends', async () => {
  await notice();
  await db.pool.query(
    "UPDATE recovery_notifications SET state='SENDING',lease_token=$1,lease_expires_at=now()-interval '1 second',attempts=1",
    [randomUUID()],
  );
  const transport = new InterceptedTelegramTransport();
  assert.equal(await new RecoveryNotificationConsumer(db.pool, transport).tick(), true);
  assert.equal(transport.calls, 1);
  await db.pool.query(
    "UPDATE recovery_notifications SET state='SENDING',lease_token=$1,lease_expires_at=now()-interval '1 second',dispatch_started_at=now()",
    [randomUUID()],
  );
  assert.equal(await new RecoveryNotificationConsumer(db.pool, transport).tick(), false);
  assert.equal(
    (await db.pool.query('SELECT state FROM recovery_notifications')).rows[0]!.state,
    'UNKNOWN',
  );
  assert.equal(transport.calls, 1);
});

test('DB failure after ACK leaves fenced dispatch then UNKNOWN with no resend', async () => {
  await notice();
  await db.pool
    .query(`CREATE FUNCTION reject_notice_ack() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.state='SENT' THEN RAISE EXCEPTION 'ISOLATED_ACK_WRITE_FAILURE'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER reject_notice_ack BEFORE UPDATE ON recovery_notifications FOR EACH ROW EXECUTE FUNCTION reject_notice_ack()`);
  const transport = new InterceptedTelegramTransport();
  try {
    await assert.rejects(
      new RecoveryNotificationConsumer(db.pool, transport).tick(),
      /ISOLATED_ACK_WRITE_FAILURE/,
    );
    assert.equal(
      (await db.pool.query('SELECT state FROM recovery_notifications')).rows[0]!.state,
      'SENDING',
    );
    await db.pool.query(
      "UPDATE recovery_notifications SET lease_expires_at=now()-interval '1 second'",
    );
    assert.equal(await new RecoveryNotificationConsumer(db.pool, transport).tick(), false);
    assert.equal(
      (await db.pool.query('SELECT state FROM recovery_notifications')).rows[0]!.state,
      'UNKNOWN',
    );
    assert.equal(transport.calls, 1);
  } finally {
    await db.pool.query(
      'DROP TRIGGER reject_notice_ack ON recovery_notifications; DROP FUNCTION reject_notice_ack()',
    );
  }
});

test('missing receipt and unauthorized backlog remain held, without dispatch', async () => {
  await notice();
  const transport = new InterceptedTelegramTransport();
  await db.pool.query("UPDATE fulfillment_runtime_control SET cutover_at=now()+interval '1 day'");
  try {
    assert.equal(await new RecoveryNotificationConsumer(db.pool, transport).tick(), false);
  } finally {
    await db.pool.query("UPDATE fulfillment_runtime_control SET cutover_at=now()-interval '1 day'");
  }
  await db.pool.query('DELETE FROM payment_event_inbox');
  assert.equal(await new RecoveryNotificationConsumer(db.pool, transport).tick(), false);
  assert.equal(transport.calls, 0);
});

test('foreign recipient is terminal and never appears in safe DTO/logs', async () => {
  const fixture = await notice();
  await db.pool.query("UPDATE customers SET telegram_user_id='202' WHERE telegram_user_id='101'");
  const transport = new InterceptedTelegramTransport();
  const logs: Record<string, unknown>[] = [];
  assert.equal(
    await new RecoveryNotificationConsumer(db.pool, transport, { log: (e) => logs.push(e) }).tick(),
    false,
  );
  assert.equal(transport.calls, 0);
  const detail = await new FulfillmentReadRepository(db.pool).detail(fixture.orderId);
  assert.equal(detail.recoveryNotification?.lastErrorCode, 'RECIPIENT_REVIEW_REQUIRED');
  assert.doesNotMatch(
    JSON.stringify({ logs, notice: detail.recoveryNotification }),
    /telegram_user_id|recipient_telegram|password|ciphertext/,
  );
});

test('recheck prevents dispatch when reconciliation is resolved after claim', async () => {
  await notice();
  // Simulate concurrent resolution at claim, without adding a runtime test hook.
  await db.pool
    .query(`CREATE FUNCTION resolve_notice_case() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.state='SENDING' THEN UPDATE reconciliation_cases SET status='RESOLVED' WHERE order_id=NEW.order_id; END IF; RETURN NEW; END $$;
    CREATE TRIGGER resolve_notice_case AFTER UPDATE ON recovery_notifications FOR EACH ROW EXECUTE FUNCTION resolve_notice_case()`);
  const transport = new InterceptedTelegramTransport();
  try {
    await new RecoveryNotificationConsumer(db.pool, transport).tick();
    assert.equal(transport.calls, 0);
    assert.equal(
      (await db.pool.query('SELECT last_error_code FROM recovery_notifications')).rows[0]!
        .last_error_code,
      'ELIGIBILITY_CHANGED',
    );
  } finally {
    await db.pool.query(
      'DROP TRIGGER resolve_notice_case ON recovery_notifications; DROP FUNCTION resolve_notice_case()',
    );
  }
});

test('Telegram wrong recipient or invalid message id becomes UNKNOWN', async () => {
  const oldFetch = globalThis.fetch;
  let sends = 0;
  try {
    for (const result of [
      { message_id: 1, chat: { id: 202, type: 'private' } },
      { message_id: 0, chat: { id: 101, type: 'private' } },
      { message_id: 1, chat: { id: 101, type: 'group' } },
    ]) {
      await db.pool.query('TRUNCATE recovery_notifications');
      await notice();
      globalThis.fetch = async () => {
        sends++;
        return new Response(JSON.stringify({ ok: true, result }));
      };
      const transport = new TelegramPrivateTransport('123456:isolated_test_token_123456789');
      assert.deepEqual(await transport.sendPrivate({ ownerId: '101', text: 'QA', dedupeMarker: 'qa', disableLinkPreviews: true }), {
        kind: 'UNCERTAIN', reason: 'TRANSPORT_UNKNOWN',
      });
    }
    assert.equal(sends, 3);
  } finally {
    globalThis.fetch = oldFetch;
  }
});

test('persistent 429 stops at attempt limit; malformed retry and 400 stop immediately', async () => {
  await notice();
  let calls = 0;
  const transport: PrivateDeliveryTransport = {
    mode: 'INTERCEPTED_TEST',
    async sendPrivate() {
      calls++;
      return { kind: 'NOT_SENT', reason: 'RATE_LIMITED', retryAfterSeconds: 1 };
    },
  };
  const consumer = new RecoveryNotificationConsumer(db.pool, transport, { maxAttempts: 2 });
  await consumer.tick();
  await db.pool.query('UPDATE recovery_notifications SET next_attempt_at=now()');
  await consumer.tick();
  assert.equal(await consumer.tick(), false);
  assert.equal(calls, 2);
  assert.equal(
    (await db.pool.query('SELECT state FROM recovery_notifications')).rows[0]!.state,
    'FAILED',
  );
  for (const reason of ['BAD_FORMAT', 'RATE_LIMITED'] as const) {
    await db.pool.query('TRUNCATE recovery_notifications');
    await notice();
    await new RecoveryNotificationConsumer(db.pool, {
      mode: 'INTERCEPTED_TEST',
      async sendPrivate() {
        return { kind: 'NOT_SENT', reason, retryAfterSeconds: -1 };
      },
    }).tick();
    assert.equal(
      (await db.pool.query('SELECT state FROM recovery_notifications')).rows[0]!.state,
      'FAILED',
    );
  }
});

test('ten competing workers dispatch one notification', async () => {
  await notice();
  const transport = new InterceptedTelegramTransport();
  const results = await Promise.all(
    Array.from({ length: 10 }, () => new RecoveryNotificationConsumer(db.pool, transport).tick()),
  );
  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(transport.calls, 1);
});

test('timeout becomes UNKNOWN and restart does not resend', async () => {
  await notice('PURCHASE_LEASE_LOST');
  const transport = new InterceptedTelegramTransport('timeout');
  const consumer = new RecoveryNotificationConsumer(db.pool, transport);
  assert.equal(await consumer.tick(), true);
  assert.equal(
    (await db.pool.query('SELECT state FROM recovery_notifications')).rows[0]!.state,
    'UNKNOWN',
  );
  assert.equal(await consumer.tick(), false);
  assert.equal(transport.calls, 1);
});

test('429 is bounded and known 403 is terminal', async () => {
  await notice();
  const retryTransport = new InterceptedTelegramTransport('429');
  const retryConsumer = new RecoveryNotificationConsumer(db.pool, retryTransport);
  assert.equal(await retryConsumer.tick(), true);
  assert.equal(
    (await db.pool.query('SELECT state FROM recovery_notifications')).rows[0]!.state,
    'PENDING',
  );
  await db.pool.query(
    "UPDATE recovery_notifications SET next_attempt_at=now()-interval '1 second'",
  );
  assert.equal(await retryConsumer.tick(), true);
  assert.equal(
    (await db.pool.query('SELECT state FROM recovery_notifications')).rows[0]!.state,
    'SENT',
  );

  await db.pool.query('TRUNCATE recovery_notifications');
  await notice();
  const blocked = new InterceptedTelegramTransport('403');
  assert.equal(await new RecoveryNotificationConsumer(db.pool, blocked).tick(), true);
  assert.equal(
    (await db.pool.query('SELECT state,last_error_code FROM recovery_notifications')).rows[0]!
      .state,
    'FAILED',
  );
});
