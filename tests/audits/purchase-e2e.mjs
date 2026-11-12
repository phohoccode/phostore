// Repeatable full-chain audit. Local isolated DB only; every external transport
// is intercepted before any request. Payloads/credentials are never reported.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { randomBytes, createHmac } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { mkdir, writeFile } from 'node:fs/promises';
import { isolatedTestDatabase } from '../../packages/database/dist/index.js';
import { CatalogRepository } from '../../packages/catalog/dist/index.js';
import { CustomerRepository } from '../../packages/customer/dist/index.js';
import { PaymentEngine } from '../../packages/payments/dist/index.js';
import { LiveQrPayosAdapter, liveSdk } from '../../packages/payos/dist/index.js';
import { createSupplierAdapter } from '../../packages/sumistore/dist/index.js';
import { decryptUtf8 } from '../../packages/security/dist/index.js';
import { parseEnv } from '../../packages/config/dist/index.js';
import { createBot } from '../../apps/bot/dist/bot.js';
import { UserRateLimit } from '../../apps/bot/dist/reliability.js';
import { createApi } from '../../apps/api/dist/server.js';
import { createFulfillmentRuntime } from '../../apps/worker/dist/fulfillment-runtime.js';
import { createWorkerRunner } from '../../apps/worker/dist/runner.js';
const { Response, FormData } = globalThis;

assert.equal(process.env.NODE_ENV, 'test', 'NODE_ENV=test required');
assert.equal(process.env.APP_ENV, 'test', 'APP_ENV=test required');
process.env.PURCHASE_RUNTIME_MODE = 'live'; // In this process only; intercepted LIVE adapters.
const db = await isolatedTestDatabase();
const originalFetch = globalThis.fetch;
const originalInfo = console.info;
const key = randomBytes(32).toString('base64');
const customer = {
  callbackSecret: 'audit-isolated-only-callback-secret-32-characters',
  maxAgeSeconds: 3600,
  quantityMax: 10,
};
const repo = new CustomerRepository(db.pool, customer);
const records = [];
const delay = () => new Promise((resolve) => setTimeout(resolve, 5));
let active,
  sequence = 0,
  api;
const now = () => performance.now();
const env = parseEnv({
  NODE_ENV: 'test',
  PURCHASE_RUNTIME_MODE: 'live',
  LIVE_READ_ONLY_CONSENT: 'true',
  SUMISTORE_PARTNER_API_KEY: 'isolated-key',
  TELEGRAM_BOT_TOKEN: '12345:ISOLATED_ONLY_TOKEN_1234567890',
  FULFILLMENT_ENCRYPTION_KEY_BASE64: key,
});
const update = (data, owner, message = false) => {
  const base = {
    message_id: ++sequence,
    date: 1,
    chat: { id: owner, type: 'private' },
    from: { id: owner, is_bot: false, first_name: 'Fixture' },
    text: data,
  };
  return message
    ? { update_id: sequence, message: base }
    : {
        update_id: sequence,
        callback_query: {
          id: `audit-${sequence}`,
          chat_instance: 'isolated',
          from: base.from,
          message: base,
          data,
        },
      };
};
try {
  console.info = (...values) => {
    try {
      const event = JSON.parse(String(values[0]));
      if (active && event.service === 'payments' && event.event === 'payment.checkout.started')
        active.paymentQueryBaseline = event.dbQueryCount ?? 0;
      if (active && event.service === 'payments' && event.event === 'payment.checkout.completed')
        active.paymentEngineQueries = event.dbQueryCount - active.paymentQueryBaseline;
      if (active && event.service === 'bot' && event.event === 'update.completed')
        active.checkoutMetrics = Object.fromEntries(
          Object.entries(event).filter(
            ([name, value]) => typeof value === 'number' && /^(db|payos|duration)/.test(name),
          ),
        );
    } catch {
      /* Non-JSON diagnostic; never retain content. */
    }
    originalInfo(...values);
  };
  globalThis.fetch = async (url, init) => {
    const target = new URL(String(url));
    if (
      target.origin === 'https://sumistore.me' &&
      target.pathname === '/api/partner/v1/orders' &&
      init?.method === 'POST'
    ) {
      const started = now();
      active.posts++;
      active.webhookToSupplierMs ??= now() - active.webhookAt;
      const input = JSON.parse(String(init.body));
      assert.equal(input.quantity, active.items.length);
      assert.equal(input.product_id, active.sku);
      const items =
        active.kind === 'account'
          ? active.items.map((_, index) => ({
              index: index + 1,
              email: `unit${index}@example.invalid`,
              password: `ISOLATED_${active.id}_${index}`,
              two_factor: 'fixture-2fa',
            }))
          : active.items.map((raw, index) => ({ index: index + 1, raw }));
      await delay();
      active.supplierTransportMs = now() - started;
      return new Response(
        JSON.stringify({
          success: true,
          code: 'ORDER_COMPLETED',
          data: {
            order_code: `AUDIT_${active.id}`,
            partner_ref: input.partner_ref,
            product_id: input.product_id,
            quantity: input.quantity,
            currency: 'VND',
            total_amount: 10000 * input.quantity,
            items,
          },
        }),
        { status: 200 },
      );
    }
    if (
      target.origin === 'https://api.telegram.org' &&
      /\/(sendMessage|sendDocument)$/.test(target.pathname)
    ) {
      const started = now();
      let owner;
      if (init.body instanceof FormData) {
        owner = init.body.get('chat_id');
        assert.equal(init.body.get('protect_content'), 'true');
        const file = init.body.get('document');
        const content = Buffer.from(await file.arrayBuffer());
        active.received.push({ method: 'document', content });
        assert.ok(/\.(txt|json)$/.test(file.name));
      } else {
        const body = JSON.parse(init.body);
        owner = body.chat_id;
        assert.equal(body.protect_content, true);
        assert.equal(body.parse_mode, undefined);
        active.received.push({ method: 'message', content: body.text });
      }
      assert.equal(String(owner), String(active.owner));
      await delay();
      active.telegramTransportMs.push(now() - started);
      return new Response(
        JSON.stringify({
          ok: true,
          result: { message_id: ++sequence, chat: { id: active.owner, type: 'private' } },
        }),
      );
    }
    throw new Error('UNEXPECTED_EXTERNAL_IO');
  };
  const runtime = await createFulfillmentRuntime(
    db.pool,
    env,
    createSupplierAdapter({
      LIVE_READ_ONLY_CONSENT: 'true',
      SUMISTORE_PARTNER_API_KEY: 'isolated-key',
      SUMISTORE_MIN_INTERVAL_MS: '0',
    }),
  );
  await db.pool.query("ALTER TABLE orders ALTER COLUMN delivery_format SET DEFAULT 'P08'");
  const requests = new Map();
  const sdk = liveSdk({
    clientId: 'isolated',
    apiKey: 'isolated',
    checksumKey: 'isolated-checksum',
    baseURL: 'https://payment.example',
    fetchImpl: async (_url, init) => {
      const started = now();
      active.payosCalls++;
      const request = JSON.parse(String(init.body));
      requests.set(request.orderCode, request);
      await delay();
      const data = {
        ...request,
        currency: 'VND',
        status: 'PENDING',
        paymentLinkId: `link-${request.orderCode}`,
        checkoutUrl: 'https://payment.example/checkout',
        qrCode: `FIXTURE-${request.orderCode}`,
      };
      const signature = await sdk.crypto.createSignatureFromObj(data, sdk.checksumKey);
      active.payosTransportMs = now() - started;
      return new Response(JSON.stringify({ code: '00', desc: 'fixture', data, signature }));
    },
  });
  const payments = new PaymentEngine(
    db.pool,
    new LiveQrPayosAdapter(sdk, { timeoutMs: 1000, maxRetries: 0 }),
    {
      enabled: true,
      mode: 'LIVE',
      channel: 'TELEGRAM_QR',
      testMode: false,
      botTestMode: false,
      testUserIds: [],
      customer,
      returnUrl: 'https://shop.example/return',
      cancelUrl: 'https://shop.example/cancel',
    },
  );
  api = createApi({ payments });
  await api.ready();
  const bot = createBot({
    token: '123456:ISOLATED_ONLY',
    pollingEnabled: false,
    updateMode: 'polling',
    repository: repo,
    payments,
    rateLimit: new UserRateLimit(10000),
  }).bot;
  bot.botInfo = {
    id: 123456,
    is_bot: true,
    first_name: 'Fixture',
    username: 'fixture_bot',
    can_join_groups: false,
    can_read_all_group_messages: false,
    supports_inline_queries: false,
  };
  bot.api.config.use(async (_prev, method, payload) => {
    assert.ok(
      [
        'answerCallbackQuery',
        'sendMessage',
        'editMessageText',
        'sendPhoto',
        'deleteMessage',
      ].includes(method),
    );
    if (method === 'sendPhoto') active.qrPhotos++;
    if (method === 'answerCallbackQuery' || method === 'deleteMessage')
      return { ok: true, result: true };
    return {
      ok: true,
      result: {
        message_id: ++sequence,
        date: 1,
        chat: { id: Number(payload.chat_id), type: 'private' },
      },
    };
  });
  const shapes = ['plain', 'account', 'json-object', 'json-array', 'multiline', 'mixed'];
  for (let repeat = 0; repeat < 2; repeat++)
    for (const kind of shapes) {
      const id = records.length + 1;
      active = {
        id,
        kind,
        sku: `audit_${id}`,
        owner: 10000 + id,
        posts: 0,
        payosCalls: 0,
        qrPhotos: 0,
        received: [],
        telegramTransportMs: [],
      };
      const values = {
        plain: `ISOLATED_KEY_${id} &|:\``,
        account: `unit0@example.invalid|ISOLATED_${id}_0|fixture-2fa`,
        'json-object': JSON.stringify(
          {
            fixture: `ISOLATED_${id}`,
            nested: { unicode: 'Tiếng Việt 😀' },
            token: 'x'.repeat(4500),
          },
          null,
          2,
        ),
        'json-array': JSON.stringify([{ fixture: `ISOLATED_${id}` }, ['&<>', '😀']], null, 2),
        multiline: `ISOLATED_${id}\r\nGiữ nguyên  : | & \` 😀\r\n`,
      };
      active.items =
        kind === 'mixed'
          ? [
              values.plain,
              values['json-object'],
              values['json-array'],
              values.multiline,
              `ISOLATED_LAST_${id}`,
            ]
          : [values[kind]];
      const cat = (
        await db.pool.query(
          "INSERT INTO categories(supplier_category_id,name) VALUES($1,'Audit') RETURNING id",
          [active.sku],
        )
      ).rows[0].id;
      const source = (
        await db.pool.query(
          "INSERT INTO supplier_products(supplier_product_id,category_id,name,cost_price_vnd,stock_qty,stock_status,supplier_active) VALUES($1,$2,'Fixture',10000,100,'IN_STOCK',true) RETURNING id",
          [active.sku, cat],
        )
      ).rows[0].id;
      const shop = (
        await db.pool.query(
          "INSERT INTO store_products(supplier_product_id,display_name) VALUES($1,'Fixture') RETURNING id",
          [source],
        )
      ).rows[0].id;
      await new CatalogRepository(db.pool, {
        minMarginBps: 1000,
        maxAgeSeconds: 3600,
        lowBalanceVnd: 1,
      }).update(
        shop,
        {
          version: 1,
          title: `Audit ${id}`,
          description: 'Isolated fixture',
          salePriceVnd: 25000,
          isPublished: true,
        },
        'test:audit',
      );
      let product;
      for (let page = 1; page <= 20; page++) {
        const products = await repo.products(null, page);
        product = products.items.find((p) => p.title === `Audit ${id}`);
        if (product || !products.hasNext) break;
      }
      assert.ok(product);
      const productToken = product.id;
      assert.equal(
        productToken,
        'p' +
          createHmac('sha256', customer.callbackSecret)
            .update(shop)
            .digest('base64url')
            .slice(0, 18),
      );
      await bot.handleUpdate(update(`detail:${productToken}`, active.owner));
      await bot.handleUpdate(update(`qty:${productToken}`, active.owner));
      let draft = await repo.drafts.current(String(active.owner), String(active.owner));
      await bot.handleUpdate(update(`q:${draft.token}:${draft.revision}:custom`, active.owner));
      await bot.handleUpdate(update(String(active.items.length), active.owner, true));
      draft = await repo.drafts.current(String(active.owner), String(active.owner));
      await bot.handleUpdate(update(`q:${draft.token}:${draft.revision}:pay`, active.owner));
      assert.equal(active.payosCalls, 1);
      assert.equal(active.qrPhotos, 1);
      const row = (
        await db.pool.query(
          'SELECT i.*,o.owner_telegram_snapshot,o.quantity,o.total_snapshot_vnd FROM payment_intents i JOIN orders o ON o.id=i.order_id WHERE o.owner_telegram_snapshot=$1',
          [String(active.owner)],
        )
      ).rows[0];
      assert.equal(row.quantity, active.items.length);
      const req = requests.get(Number(row.order_code));
      const data = {
        orderCode: req.orderCode,
        amount: req.amount,
        description: req.description,
        paymentLinkId: `link-${req.orderCode}`,
        currency: 'VND',
        reference: `audit-ref-${id}`,
        accountNumber: 'ISOLATED',
        transactionDateTime: new Date().toISOString(),
        code: '00',
        desc: 'fixture',
      };
      const receipt = {
        code: '00',
        desc: 'fixture',
        success: true,
        data,
        signature: await sdk.crypto.createSignatureFromObj(data, sdk.checksumKey),
      };
      active.webhookAt = now();
      const bad = await api.inject({
        method: 'POST',
        url: '/webhooks/payos',
        payload: { ...receipt, signature: '0'.repeat(64) },
      });
      assert.ok(bad.statusCode >= 400);
      for (let duplicate = 0; duplicate < 3; duplicate++)
        assert.equal(
          (await api.inject({ method: 'POST', url: '/webhooks/payos', payload: receipt }))
            .statusCode,
          200,
        );
      const worker = createWorkerRunner({
        pool: db.pool,
        workerId: 'audit-e2e',
        handlers: runtime.handlers,
        liveFulfillmentOnly: true,
        beforeTick: runtime.beforeTick,
      });
      for (let tick = 0; tick < 20 && (await worker.tick()); tick++) {
        /* bounded */
      }
      active.webhookToDeliveredMs = now() - active.webhookAt;
      const saved = (
        await db.pool.query(
          'SELECT f.*,o.payment_state,o.purchase_state,o.fulfillment_state FROM fulfillments f JOIN orders o ON o.id=f.order_id WHERE o.id=$1',
          [row.order_id],
        )
      ).rows[0];
      assert.ok(saved, 'fulfilled bundle must be durable');
      assert.equal(saved.payment_state, 'PAID');
      assert.equal(saved.purchase_state, 'PURCHASED');
      assert.equal(saved.fulfillment_state, 'DELIVERED');
      const decoded = JSON.parse(
        decryptUtf8(
          {
            keyVersion: saved.key_version,
            ciphertext: saved.ciphertext.toString('base64'),
            nonce: saved.nonce.toString('base64'),
            authTag: saved.auth_tag.toString('base64'),
          },
          key,
          `${row.order_id}:${active.owner}`,
        ),
      );
      assert.deepEqual(decoded, active.items);
      for (let index = 0; index < active.items.length; index++) {
        const expected = active.items[index];
        const sent = active.received[index];
        assert.ok(sent);
        if (sent.method === 'document')
          assert.deepEqual(sent.content, Buffer.from(expected, 'utf8'));
        else assert.ok(sent.content.includes(expected));
      }
      assert.equal(active.received.length, active.items.length);
      assert.equal(active.posts, 1);
      const before = active.received.length;
      await runtime.engine.recover();
      await worker.tick();
      assert.equal(active.posts, 1);
      assert.equal(active.received.length, before);
      assert.equal((await repo.orders(String(active.owner)))[0].state, 'DELIVERED');
      assert.equal((await repo.orders('999999')).length, 0);
      records.push({
        kind,
        quantity: active.items.length,
        payosCalls: active.payosCalls,
        supplierPosts: active.posts,
        parts: active.received.length,
        documents: active.received.filter((s) => s.method === 'document').length,
        exactPayloadVerified: true,
        finalState: 'DELIVERED',
        checkoutMetrics: active.checkoutMetrics,
        paymentEngineQueries: active.paymentEngineQueries,
        payosTransportMs: active.payosTransportMs,
        supplierTransportMs: active.supplierTransportMs,
        telegramTransportMs: active.telegramTransportMs,
        webhookToSupplierMs: active.webhookToSupplierMs,
        webhookToDeliveredMs: active.webhookToDeliveredMs,
      });
    }
  const report = {
    date: '2026-11-12',
    environment:
      'local isolated PostgreSQL; intercepted LIVE adapters; artificial 5ms per external call',
    externalNetworkCalls: 0,
    scenarios: records.length,
    records,
  };
  await mkdir(new URL('../../docs/audits/evidence/', import.meta.url), { recursive: true });
  await writeFile(
    new URL('../../docs/audits/evidence/purchase-e2e.json', import.meta.url),
    JSON.stringify(report, null, 2) + '\n',
  );
  console.log(
    JSON.stringify({ audit: 'purchase-e2e', pass: records.length, externalNetworkCalls: 0 }),
  );
} finally {
  console.info = originalInfo;
  globalThis.fetch = originalFetch;
  await api?.close();
  await db.close();
}
