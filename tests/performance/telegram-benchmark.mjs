// Isolated PostgreSQL + real Bot/PaymentEngine; no external network transports.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { AsyncLocalStorage } from 'node:async_hooks';
import { performance, monitorEventLoopDelay } from 'node:perf_hooks';
import { mkdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { isolatedTestDatabase } from '../../packages/database/dist/index.js';
import { CustomerRepository } from '../../packages/customer/dist/index.js';
import { PaymentEngine } from '../../packages/payments/dist/index.js';
import { SyntheticQrProvider } from '../../packages/payos/dist/index.js';
import {
  createPerformanceTrace,
  runWithPerformanceTrace,
  performanceSummary,
} from '../../packages/config/dist/index.js';
import { createBot } from '../../apps/bot/dist/bot.js';
import { UserRateLimit } from '../../apps/bot/dist/reliability.js';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const label = args.label ?? 'current',
  n = Number(args.samples ?? 100);
const size = Number(args.products ?? 527),
  telegramMs = Number(args['telegram-ms'] ?? 100);
const concurrency = Number(args.concurrency ?? 1);
assert.match(label, /^[a-z0-9_-]{1,40}$/);
assert.ok(Number.isInteger(n) && n >= 30 && n <= 1000);
assert.ok(Number.isInteger(size) && size >= 20 && size <= 20000);
assert.ok([1, 5, 10].includes(concurrency));
assert.ok(Number.isFinite(telegramMs) && telegramMs >= 0 && telegramMs <= 1000);
process.env.PAYMENT_RUNTIME_MODE = 'disabled';
process.env.PURCHASE_RUNTIME_MODE = 'disabled';
const db = await isolatedTestDatabase();
const context = new AsyncLocalStorage();
const plans = new Map();
const query = db.pool.query.bind(db.pool);
db.pool.query = async (sql, values) => {
  const result = await query(sql, values);
  if (
    typeof sql === 'string' &&
    /^(SELECT|WITH)\b/.test(sql) &&
    sql.includes('store_products') &&
    !sql.includes('FOR UPDATE')
  ) {
    if (!plans.has(sql)) plans.set(sql, values);
    const m = context.getStore();
    if (m) {
      m.catalogRows += result.rows.length;
      m.catalogBytes += Buffer.byteLength(JSON.stringify(result.rows));
    }
  }
  return result;
};
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const log = console.info;
console.info = (line) => {
  const event = JSON.parse(line),
    m = context.getStore();
  if (m && event.event === 'update.completed') Object.assign(m, event);
};
let sequence = 0;
const users = Array.from({ length: concurrency }, (_, i) => String(900000 + i));
const customer = { callbackSecret: 'isolated-benchmark-secret-at-least-32', maxAgeSeconds: 86400 };
const repo = new CustomerRepository(db.pool, customer);
const payments = new PaymentEngine(db.pool, new SyntheticQrProvider(), {
  enabled: true,
  testMode: true,
  botTestMode: true,
  testUserIds: users,
  customer,
});
const runtime = createBot({
  token: '12345:OFFLINE_BENCHMARK',
  pollingEnabled: false,
  updateMode: 'polling',
  repository: repo,
  payments,
  testMode: true,
  testUserIds: users,
  rateLimit: new UserRateLimit(1000000),
});
runtime.bot.botInfo = { id: 12345, is_bot: true, first_name: 'Fixture', username: 'fixture_bot' };
runtime.bot.api.config.use(async (_prev, method) => {
  assert.ok(
    ['answerCallbackQuery', 'sendMessage', 'editMessageText', 'sendPhoto'].includes(method),
  );
  const m = context.getStore(),
    started = performance.now();
  await delay(telegramMs);
  if (m) {
    m.telegramMs += performance.now() - started;
    if (method === 'answerCallbackQuery') m.ackMs = performance.now() - m.start;
    else {
      m.visibleMs = performance.now() - m.start;
      m.sends++;
      if (method === 'sendPhoto') m.photos++;
    }
  }
  return {
    ok: true,
    result:
      method === 'answerCallbackQuery'
        ? true
        : {
            message_id: 1,
            date: 1,
            chat: { id: 900000, type: 'private' },
            text: 'fixture',
          },
  };
});
function update(data, owner) {
  const id = ++sequence,
    from = { id: Number(owner), is_bot: false, first_name: 'Fixture' };
  const message = {
    message_id: id,
    date: Math.floor(Date.now() / 1000),
    chat: { id: Number(owner), type: 'private' },
    from,
    text: data,
  };
  return data.startsWith('/')
    ? {
        update_id: id,
        message: {
          ...message,
          entities: [{ offset: 0, length: data.length, type: 'bot_command' }],
        },
      }
    : {
        update_id: id,
        callback_query: { id: `cb${id}`, from, chat_instance: 'fixture', data, message },
      };
}
const results = [],
  loop = monitorEventLoopDelay({ resolution: 10 });
const percentile = (values, p) =>
  [...values].sort((a, b) => a - b)[Math.max(0, Math.ceil(values.length * p) - 1)];
try {
  await db.pool.query(
    `INSERT INTO categories(supplier_category_id,name) SELECT 'bench-'||i,'Category '||i FROM generate_series(0,110) i`,
  );
  await db.pool.query(
    `INSERT INTO supplier_products(supplier_product_id,category_id,name,cost_price_vnd,stock_qty,stock_status,supplier_active)
    SELECT 'bench-'||i,c.id,'Product '||i,10000,100,'IN_STOCK',true FROM generate_series(1,$1::int) i
    JOIN categories c ON c.supplier_category_id='bench-'||(i%111)`,
    [size],
  );
  await db.pool
    .query(`INSERT INTO store_products(supplier_product_id,display_name,sale_price_vnd,sellable,overrides_updated_at,reviewed_cost_price_vnd)
    SELECT id,name,25000,true,now(),10000 FROM supplier_products`);
  await db.pool.query(`INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata)
    SELECT 'STORE_PRODUCT_UPDATED','store_product',id,'{"fields":["title","description"]}'::jsonb FROM store_products`);
  await db.pool.query(`INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata)
    SELECT 'BENCH_NOISE','fixture',gen_random_uuid(),'{}'::jsonb FROM generate_series(1,10000)`);
  await db.pool.query('ANALYZE');
  const product = (await repo.products(null, 1)).items[0];
  assert.ok(product);
  const paymentTokens = new Map();
  for (const owner of users) {
    await repo.ensureCustomer(owner);
    paymentTokens.set(
      owner,
      (await payments.checkout(product.id, owner, `fixture-initial-${owner}`, 1)).token,
    );
  }
  const prepareDraft = async (owner) => {
    const d = await repo.drafts.start(owner, owner, product);
    return repo.drafts.change(owner, owner, d, 'CONFIRM', product, 1);
  };
  const actions = {
    start: () => '/start',
    menu: () => 'home',
    categories: () => 'cats:1',
    list: () => 'list:all:1',
    pagination: () => 'list:all:2',
    detail: () => `detail:${product.id}`,
    quantity: () => `qty:${product.id}`,
    quantity_change: async (owner) => {
      const d = await prepareDraft(owner);
      return `q:${d.token}:${d.revision}:2`;
    },
    checkout: async (owner) => {
      const d = await prepareDraft(owner);
      return `q:${d.token}:${d.revision}:pay`;
    },
    qr: (owner) => `payqr:${paymentTokens.get(owner)}`,
  };
  loop.enable();
  for (const [action, prepare] of Object.entries(actions)) {
    const samples = [];
    for (let i = 0; i < n + 1; i += concurrency) {
      await Promise.all(
        users.slice(0, Math.min(concurrency, n + 1 - i)).map(async (owner) => {
          const data = await prepare(owner);
          const m = {
            start: performance.now(),
            telegramMs: 0,
            sends: 0,
            catalogRows: 0,
            catalogBytes: 0,
            photos: 0,
          };
          const trace = createPerformanceTrace(`benchmark_${sequence + 1}_${owner}`);
          await context.run(m, () =>
            runWithPerformanceTrace(trace, () => runtime.bot.handleUpdate(update(data, owner))),
          );
          assert.equal(m.sends, 1, `${action}: expected one final content response`);
          assert.equal(m.photos, ['checkout', 'qr'].includes(action) ? 1 : 0);
          samples.push({
            ...m,
            start: undefined,
            totalMs: performance.now() - m.start,
            ...performanceSummary(trace),
          });
        }),
      );
    }
    // First sample is reported separately, not claimed to be a cold DB connection.
    const first = samples.shift();
    const fields = [
      'visibleMs',
      'totalMs',
      'ackMs',
      'telegramMs',
      'dbQueryCount',
      'dbQueryTotalMs',
      'dbAcquireTotalMs',
      'catalogRows',
      'catalogBytes',
    ];
    results.push({
      action,
      n: samples.length,
      first,
      errorRate:
        samples.filter((s) => s.outcome !== 'completed' || !s.sends).length / samples.length,
      ...Object.fromEntries(
        fields.map((f) => [
          f,
          {
            p50: percentile(
              samples.map((s) => s[f] ?? 0),
              0.5,
            ),
            p95: percentile(
              samples.map((s) => s[f] ?? 0),
              0.95,
            ),
            p99: percentile(
              samples.map((s) => s[f] ?? 0),
              0.99,
            ),
          },
        ]),
      ),
    });
  }
  const evidence = {
    label,
    revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    node: process.version,
    environment:
      'Windows local PostgreSQL; synthetic Telegram RTT and TEST payment provider; no live supplier/payOS',
    size,
    telegramMs,
    concurrency,
    results,
    rssBytes: process.memoryUsage().rss,
    eventLoopP95Ms: loop.percentile(95) / 1e6,
  };
  await mkdir('docs/performance/evidence', { recursive: true });
  await writeFile(
    `docs/performance/evidence/telegram-${label}.json`,
    JSON.stringify(evidence, null, 2) + '\n',
  );
  const explain = [];
  for (const [sql, values] of plans) {
    explain.push({
      fingerprint: createHash('sha256').update(sql).digest('hex').slice(0, 16),
      plan: (await query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql}`, values)).rows,
    });
  }
  await writeFile(
    `docs/performance/evidence/telegram-${label}-plans.json`,
    JSON.stringify(explain, null, 2) + '\n',
  );
  log(JSON.stringify(evidence));
} finally {
  loop.disable();
  console.info = log;
  await db.close();
}
