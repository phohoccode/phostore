// Local PostgreSQL only. No Telegram, payOS, supplier or production connections.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { performance, monitorEventLoopDelay } from 'node:perf_hooks';
import { createHmac, createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { isolatedTestDatabase } from '../../packages/database/dist/index.js';
import { CustomerRepository } from '../../packages/customer/dist/index.js';
import { CatalogRepository } from '../../packages/catalog/dist/index.js';
import { createApi } from '../../apps/api/dist/server.js';

const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => arg.replace(/^--/, '').split('=')),
);
const label = args.label ?? 'current';
if (!/^[a-z0-9_-]{1,40}$/.test(label)) throw new Error('INVALID_BENCHMARK_LABEL');
const samples = Number(args.samples ?? 30);
const rttMs = Number(args.rtt ?? 0);
const telegramMs = Number(args['telegram-ms'] ?? 0);
assert.ok(Number.isInteger(samples) && samples >= 5 && samples <= 200);
assert.ok(Number.isInteger(rttMs) && rttMs >= 0 && rttMs <= 100);
assert.ok(Number.isInteger(telegramMs) && telegramMs >= 0 && telegramMs <= 1000);
process.env.PAYMENT_RUNTIME_MODE = 'disabled';
process.env.PURCHASE_RUNTIME_MODE = 'disabled';
process.env.BOT_POLLING_ENABLED = 'false';
process.env.LIVE_READ_ONLY_CONSENT = 'false';
const db = await isolatedTestDatabase();
const secret = 'performance-fixture-callback-secret-32-characters';
let queries = 0,
  rows = 0,
  bytes = 0,
  dbMs = 0,
  acquireMs = 0;
const captured = new Map();
const measured = {
  async query(...parameters) {
    queries++;
    if (rttMs) await new Promise((resolve) => setTimeout(resolve, rttMs));
    const acquire = performance.now();
    const client = await db.pool.connect();
    acquireMs += performance.now() - acquire;
    const started = performance.now();
    try {
      const result = await client.query(...parameters);
      rows += result.rows.length;
      bytes += Buffer.byteLength(JSON.stringify(result.rows));
      const text = typeof parameters[0] === 'string' ? parameters[0] : parameters[0].text;
      if (!captured.has(text)) captured.set(text, parameters);
      return result;
    } finally {
      dbMs += performance.now() - started;
      client.release();
    }
  },
};
let app;
const loop = monitorEventLoopDelay({ resolution: 10 });
try {
  await db.pool.query(`INSERT INTO categories(supplier_category_id,name)
    SELECT 'perf-category-'||i,'Performance category '||i FROM generate_series(0,110) i`);
  await db.pool
    .query(`INSERT INTO supplier_products(supplier_product_id,category_id,name,cost_price_vnd,stock_qty,stock_status,supplier_active)
    SELECT 'perf-product-'||i,c.id,'Performance product '||i,10000,20,'IN_STOCK',true
    FROM generate_series(0,526) i JOIN categories c ON c.supplier_category_id='perf-category-'||(i%111)`);
  await db.pool
    .query(`INSERT INTO store_products(supplier_product_id,display_name,sale_price_vnd,sellable,overrides_updated_at,reviewed_cost_price_vnd)
    SELECT id,name,25000,true,now(),10000 FROM supplier_products`);
  await db.pool.query(`INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata)
    SELECT 'STORE_PRODUCT_UPDATED','store_product',id,'{"fields":["title","description"]}'::jsonb FROM store_products`);
  await db.pool.query(`INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata)
    SELECT 'PERFORMANCE_NOISE','fixture',gen_random_uuid(),'{}'::jsonb FROM generate_series(1,10000)`);
  await db.pool.query('ANALYZE');
  const policy = { callbackSecret: secret, maxAgeSeconds: 86400, minMarginBps: 1000 };
  const customer = new CustomerRepository(measured, policy);
  const catalog = new CatalogRepository(measured, { ...policy, lowBalanceVnd: 1000 });
  const shop = (await db.pool.query('SELECT id FROM store_products ORDER BY id LIMIT 1')).rows[0];
  const token = 'p' + createHmac('sha256', secret).update(shop.id).digest('base64url').slice(0, 18);
  app = createApi({
    catalog: { repository: catalog },
    verifyAdmin: async () => ({ subject: 'fixture', role: 'owner' }),
  });
  await app.ready();
  const actions = {
    'bot.categories.repository': () => customer.categories(),
    'bot.products.repository': () => customer.products(null, 1),
    'bot.detail.repository': () => customer.product(token),
    'checkout.snapshot.repository': () => customer.checkoutSnapshot(token, false),
    'admin.products.api.inject': async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/admin/catalog/products?page=1&limit=25',
      });
      assert.equal(response.statusCode, 200);
      return response.json();
    },
    'admin.stats.repository': () => catalog.stats(),
    'admin.health.repository': () => catalog.health(),
  };
  const handlerPhases = {};
  if (args.bot === 'true') {
    // This is the actual grammY handler with a test-only Telegram transport.
    // DB calls, deduplication, profile cache and rendering remain real.
    const { createBot } = await import('../../apps/bot/dist/bot.js');
    const { UserRateLimit } = await import('../../apps/bot/dist/reliability.js');
    const runtime = createBot({
      token: '123456:ISOLATED_BENCHMARK_ONLY',
      pollingEnabled: false,
      updateMode: 'polling',
      repository: customer,
      rateLimit: new UserRateLimit(10000),
    });
    runtime.bot.botInfo = {
      id: 123456,
      is_bot: true,
      first_name: 'Fixture bot',
      username: 'fixture_bot',
      can_join_groups: false,
      can_read_all_group_messages: false,
      supports_inline_queries: false,
    };
    let updateId = 0;
    let activeSample;
    runtime.bot.api.config.use(async (_prev, method) => {
      assert.ok(
        ['answerCallbackQuery', 'sendMessage', 'editMessageText'].includes(method),
        'Unexpected Telegram method',
      );
      const sample = activeSample;
      if (method !== 'answerCallbackQuery' && sample.firstSendMs === null)
        sample.firstSendMs = performance.now() - sample.startedAt;
      if (telegramMs) await new Promise((resolve) => setTimeout(resolve, telegramMs));
      if (method === 'answerCallbackQuery') {
        sample.ackMs = performance.now() - sample.startedAt;
        return { ok: true, result: true };
      }
      sample.sends++;
      return {
        ok: true,
        result: { message_id: 1, date: 1, chat: { id: 101, type: 'private' }, text: 'fixture' },
      };
    });
    for (const [name, value] of Object.entries({
      start: '/start',
      home: 'home',
      categories: 'cats:1',
      products: 'list:all:1',
      pagination: 'list:all:2',
      detail: `detail:${token}`,
      orders: 'orders',
    })) {
      handlerPhases[name] = [];
      actions[`bot.handler.${name}`] = async () => {
        const sequence = ++updateId;
        const message = {
          message_id: sequence,
          date: 1,
          chat: { id: 101, type: 'private' },
          from: { id: 101, is_bot: false, first_name: 'Fixture' },
          text: value,
        };
        const update =
          name === 'start'
            ? {
                update_id: sequence,
                message: {
                  ...message,
                  entities: [{ offset: 0, length: value.length, type: 'bot_command' }],
                },
              }
            : {
                update_id: sequence,
                callback_query: {
                  id: `fixture-${sequence}`,
                  chat_instance: 'fixture',
                  from: message.from,
                  message,
                  data: value,
                },
              };
        const sample = { startedAt: performance.now(), firstSendMs: null, ackMs: null, sends: 0 };
        activeSample = sample;
        const events = [];
        const originalInfo = console.info;
        console.info = (line) => events.push(JSON.parse(line));
        try {
          await runtime.bot.handleUpdate(update);
        } finally {
          console.info = originalInfo;
        }
        assert.equal(events.at(-1)?.event, 'update.completed');
        assert.equal(events.at(-1)?.outcome, 'completed');
        assert.equal(sample.sends, 1);
        assert.ok(sample.firstSendMs !== null);
        if (name !== 'start') assert.ok(sample.ackMs !== null);
        handlerPhases[name].push({ firstSendMs: sample.firstSendMs, ackMs: sample.ackMs });
        return true;
      };
    }
  }
  const results = {};
  loop.enable();
  for (const [name, action] of Object.entries(actions)) {
    await action(); // Exclude first connection/compile warmup.
    queries = rows = bytes = dbMs = acquireMs = 0;
    const durations = [];
    for (let i = 0; i < samples; i++) {
      const start = performance.now();
      assert.ok(await action());
      durations.push(performance.now() - start);
    }
    durations.sort((a, b) => a - b);
    const mean = durations.reduce((a, b) => a + b, 0) / samples;
    results[name] = {
      samples,
      p50Ms: durations[Math.ceil(samples * 0.5) - 1],
      p95Ms: durations[Math.ceil(samples * 0.95) - 1],
      ...(samples >= 100 ? { p99Ms: durations[Math.ceil(samples * 0.99) - 1] } : {}),
      meanMs: mean,
      queriesPerAction: queries / samples,
      rowsPerAction: rows / samples,
      bytesPerAction: bytes / samples,
      queryElapsedMsPerAction: dbMs / samples,
      poolAcquireMsPerAction: acquireMs / samples,
      sequentialActionsPerSecond: 1000 / mean,
      errors: 0,
    };
    console.log(JSON.stringify({ action: name, ...results[name] }));
  }
  const quantiles = (values) => {
    values.sort((a, b) => a - b);
    return {
      p50Ms: values[Math.ceil(values.length * 0.5) - 1],
      p95Ms: values[Math.ceil(values.length * 0.95) - 1],
    };
  };
  const botHandlerBoundaries = Object.fromEntries(
    Object.entries(handlerPhases).map(([name, values]) => {
      const measuredSamples = values.slice(1); // Exclude the same warmup as above.
      return [
        name,
        {
          samples: measuredSamples.length,
          firstSend: quantiles(measuredSamples.map((v) => v.firstSendMs)),
          ...(name === 'start' ? {} : { ack: quantiles(measuredSamples.map((v) => v.ackMs)) }),
        },
      ];
    }),
  );
  const plans = [];
  for (const [sql, parameters] of captured) {
    if (!sql.startsWith('SELECT') || !sql.includes('audit_logs')) continue;
    const values = parameters[1] ?? parameters[0]?.values;
    const plan = (await db.pool.query('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ' + sql, values))
      .rows[0]['QUERY PLAN'];
    plans.push({ sqlHash: createHash('sha256').update(sql).digest('hex'), plan });
  }
  const report = {
    at: new Date().toISOString(),
    label,
    commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    customerSourceHash: createHash('sha256')
      .update(await readFile(new URL('../../packages/customer/src/index.ts', import.meta.url)))
      .digest('hex'),
    environment:
      'Windows Node 22, Docker PostgreSQL local isolated schema, warm sequential samples',
    node: process.version,
    dataset: { products: 527, categories: 111, auditRows: 10527 },
    simulatedRttMs: rttMs,
    simulatedTelegramTransportMs: telegramMs,
    externalProviders: 'NOT_CONTACTED',
    results,
    botHandlerBoundaries,
    eventLoopDelayP95Ms: loop.percentile(95) / 1e6,
    heapUsedMb: process.memoryUsage().heapUsed / 1024 / 1024,
    plans,
  };
  const directory = new URL('../../docs/performance/evidence/', import.meta.url);
  await mkdir(directory, { recursive: true });
  await writeFile(
    new URL(`${label}-rtt${rttMs}.json`, directory),
    JSON.stringify(report, null, 2) + '\n',
  );
} finally {
  loop.disable();
  await app?.close();
  await db.close();
}
