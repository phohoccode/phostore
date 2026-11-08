import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtemp, writeFile, rm, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { parseEnv } from '@sumistore/config';
import { isolatedTestDatabase, readRuntimeHealth, enqueueJob } from '@sumistore/database';
import { createSupplierAdapter } from '@sumistore/sumistore';
import { isolatedLivePaidFixture } from '@sumistore/fulfillment/testing';
import { createFulfillmentRuntime } from './fulfillment-runtime.js';
import { createWorkerObservability } from './observability.js';
import { createWorkerRunner } from './runner.js';
import { createHmac } from 'node:crypto';

test('runtime dual-read historical ZIP, rotate V2, rollback/restart with no extra purchase or send', async () => {
  const db = await isolatedTestDatabase(),
    dir = await mkdtemp(join(tmpdir(), 'worker-key-test-'));
  const v1 = randomBytes(32).toString('base64'),
    v2 = randomBytes(32).toString('base64'),
    file = join(dir, 'keys.json');
  const oldFetch = globalThis.fetch,
    oldMode = process.env.PURCHASE_RUNTIME_MODE,
    oldNode = process.env.NODE_ENV;
  let posts = 0,
    sends = 0,
    documents = 0;
  let firstAccount: string | undefined;
  let repeat = false;
  try {
    process.env.PURCHASE_RUNTIME_MODE = 'live';
    process.env.NODE_ENV = 'test';
    await writeFile(file, JSON.stringify({ v1, v2 }), { mode: 0o600 });
    const env = parseEnv({
      NODE_ENV: 'test',
      APP_ENV: 'test',
      PURCHASE_RUNTIME_MODE: 'live',
      LIVE_READ_ONLY_CONSENT: 'true',
      SUMISTORE_PARTNER_API_KEY: 'isolated-key',
      TELEGRAM_BOT_TOKEN: '12345:ISOLATED_KEYRING_TEST',
      FULFILLMENT_KEYRING_FILE: file,
    });
    const client = createSupplierAdapter(
      {
        LIVE_READ_ONLY_CONSENT: 'true',
        SUMISTORE_PARTNER_API_KEY: 'isolated-key',
        SUMISTORE_MIN_INTERVAL_MS: '0',
      },
      (url, init) => globalThis.fetch(url, init),
    );
    globalThis.fetch = async (url, init) => {
      const u = new URL(String(url));
      if (
        u.origin === 'https://sumistore.me' &&
        u.pathname === '/api/partner/v1/orders' &&
        init?.method === 'POST'
      ) {
        posts++;
        const input = JSON.parse(String(init.body));
        return new Response(
          JSON.stringify({
            success: true,
            code: 'ORDER_COMPLETED',
            order: {
              order_code: `TEST_${input.partner_ref}`,
              partner_ref: input.partner_ref,
              status: 'completed',
              product: { product_id: input.product_id },
              quantity: input.quantity,
              unit_price: 10000,
              total_amount: 10000 * input.quantity,
              accounts: Array.from({ length: input.quantity }, (_, i) => {
                const item = `fixture-${input.partner_ref}-${i}@example.invalid|ISOLATED`;
                firstAccount ??= item;
                return repeat ? firstAccount : item;
              }),
            },
          }),
          { status: 201 },
        );
      }
      if (u.origin === 'https://api.telegram.org' && /\/send(Message|Document)$/.test(u.pathname)) {
        sends++;
        if (u.pathname.endsWith('/sendDocument')) {
          documents++;
          const f = (init?.body as FormData).get('document') as File;
          assert.equal(f.type, 'application/zip');
        }
        return new Response(
          JSON.stringify({
            ok: true,
            result: { message_id: sends, chat: { id: 101, type: 'private' } },
          }),
        );
      }
      throw new Error('UNEXPECTED_EXTERNAL_IO');
    };
    const one = await isolatedLivePaidFixture(db.pool, 2);
    const first = (await createFulfillmentRuntime(db.pool, env, client))!;
    await first.engine.purchaseTick();
    assert.equal(
      (await db.pool.query('SELECT key_version FROM fulfillments WHERE order_id=$1', [one.orderId]))
        .rows[0].key_version,
      'v1',
    );
    const rotated = (await createFulfillmentRuntime(
      db.pool,
      { ...env, FULFILLMENT_ENCRYPTION_KEY_VERSION: 'v2' },
      client,
    ))!;
    await rotated.engine.deliveryTick();
    await rotated.engine.deliveryTick();
    assert.equal(documents, 1);
    assert.equal(posts, 1);
    const two = await isolatedLivePaidFixture(db.pool, 1);
    await rotated.engine.purchaseTick();
    assert.equal(
      (await db.pool.query('SELECT key_version FROM fulfillments WHERE order_id=$1', [two.orderId]))
        .rows[0].key_version,
      'v2',
    );
    const rollback = (await createFulfillmentRuntime(db.pool, env, client))!;
    await rollback.engine.deliveryTick();
    await rollback.engine.deliveryTick();
    const before = { posts, sends };
    await rollback.engine.recover();
    await rollback.beforeTick();
    assert.deepEqual({ posts, sends }, before);
    assert.equal(documents, 2);
    // Legacy data has only the V1 HMAC. Rotation must still reject that entitlement.
    await db.pool.query('DELETE FROM fulfillment_entitlement_claims WHERE fingerprint=$1', [
      createHmac('sha256', Buffer.from(v2, 'base64')).update(firstAccount!).digest('hex'),
    ]);
    repeat = true;
    const duplicate = await isolatedLivePaidFixture(db.pool, 1);
    await assert.rejects(rotated.engine.purchaseTick(), /DUPLICATE_ENTITLEMENT/);
    assert.equal(
      (await db.pool.query('SELECT 1 FROM fulfillments WHERE order_id=$1', [duplicate.orderId]))
        .rowCount,
      0,
    );
    assert.equal(
      (await db.pool.query('SELECT purchase_state FROM orders WHERE id=$1', [duplicate.orderId]))
        .rows[0].purchase_state,
      'PURCHASING',
    );
    assert.equal(documents, 2);
    await writeFile(file, JSON.stringify({ v1: v2, v2 }), { mode: 0o600 });
    await assert.rejects(
      createFulfillmentRuntime(
        db.pool,
        { ...env, FULFILLMENT_ENCRYPTION_KEY_VERSION: 'v2' },
        client,
      ),
      /FULFILLMENT_KEY_VALIDATION_FAILED/,
    );
    await writeFile(file, JSON.stringify({ v2 }), { mode: 0o600 });
    await assert.rejects(
      createFulfillmentRuntime(
        db.pool,
        { ...env, FULFILLMENT_ENCRYPTION_KEY_VERSION: 'v2' },
        client,
      ),
      /FULFILLMENT_PREVIOUS_KEY_REQUIRED/,
    );
    await assert.rejects(
      createFulfillmentRuntime(
        db.pool,
        { ...env, FULFILLMENT_ENCRYPTION_KEY_BASE64: 'wrong', FULFILLMENT_KEYRING_FILE: undefined },
        client,
      ),
      /INVALID_ENCRYPTION_KEYRING/,
    );
    assert.equal(
      await createFulfillmentRuntime(db.pool, { ...env, PURCHASE_RUNTIME_MODE: 'disabled' }),
      undefined,
    );
    await assert.rejects(
      createFulfillmentRuntime(db.pool, { ...env, PURCHASE_RUNTIME_MODE: 'test' }),
      /FULFILLMENT_TEST_HARNESS_REQUIRED/,
    );
  } finally {
    globalThis.fetch = oldFetch;
    if (oldMode === undefined) delete process.env.PURCHASE_RUNTIME_MODE;
    else process.env.PURCHASE_RUNTIME_MODE = oldMode;
    if (oldNode === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = oldNode;
    await db.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test(
  'independent heartbeat spans long job, reports disabled/lag/lease loss/stall and recovery',
  { timeout: 20000 },
  async () => {
    const db = await isolatedTestDatabase();
    let renewals = 0;
    const monitor = createWorkerObservability({
      pool: db.pool,
      heartbeatSeconds: 1,
      leaseSeconds: 3,
      capabilities: { purchase: 'DISABLED', delivery: 'DISABLED', catalog: 'READY' },
      renew: async () => {
        renewals++;
      },
    });
    const runner = createWorkerRunner({
      pool: db.pool,
      workerId: 'long-job',
      leaseSeconds: 3,
      heartbeatSeconds: 1,
      onProgress: monitor.progress,
      handlers: {
        CATALOG_SYNC: async () => {
          await delay(4200);
        },
      },
    });
    try {
      await monitor.start();
      const job = await enqueueJob(db.pool, {
        kind: 'CATALOG_SYNC',
        runAt: new Date(Date.now() - 600000),
      });
      await monitor.pulse();
      assert.equal((await readRuntimeHealth('worker', 10000)).status, 'DEGRADED');
      await runner.tick();
      await monitor.pulse();
      assert.ok(renewals >= 4);
      assert.equal((await readRuntimeHealth('worker', 10000)).ready, true);
      assert.equal(
        (await db.pool.query('SELECT state FROM worker_jobs WHERE id=$1', [job.id])).rows[0].state,
        'SUCCEEDED',
      );
      monitor.progress(false);
      await monitor.pulse();
      await assert.rejects(readRuntimeHealth('worker', 10000), /RUNTIME_NOT_READY/);
      monitor.progress(true);
      await monitor.pulse();
      await readRuntimeHealth('worker', 10000);
      await delay(3200);
      await monitor.pulse();
      await assert.rejects(readRuntimeHealth('worker', 10000));
      const state = JSON.parse(
        await readFile(join(tmpdir(), 'sumistore-worker-health.json'), 'utf8'),
      );
      assert.equal(state.status, 'NOT_READY');
      assert.equal(state.capabilities.purchase, 'DISABLED');
      monitor.progress(true);
      await monitor.pulse();
      await readRuntimeHealth('worker', 10000);
    } finally {
      await monitor.stop();
      await db.close();
    }
  },
);
