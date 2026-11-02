import test, { before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { GrammyError } from 'grammy';
import type { Update } from 'grammy/types';
import { isolatedTestDatabase } from '@sumistore/database';
import { CatalogRepository } from '@sumistore/catalog';
import { CustomerRepository } from '@sumistore/customer';
import { createBot, type BotRuntimeOptions } from './bot.js';
import { pollingLock } from './polling-lock.js';
import { telegramCall, UserRateLimit } from './reliability.js';
import * as ui from './presenters.js';
import { PaymentEngine } from '@sumistore/payments';
import { SyntheticQrProvider } from '@sumistore/payos';

let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
let repo: CustomerRepository;
let sequence = 0;
before(async () => {
  db = await isolatedTestDatabase();
  repo = new CustomerRepository(db.pool, {
    callbackSecret: 'test-only-secret-at-least-32-characters',
    maxAgeSeconds: 60,
    pageSize: 3,
  });
});
beforeEach(async () => {
  await db.pool.query('TRUNCATE customers,categories,audit_logs,telegram_updates CASCADE');
});
after(async () => {
  await db?.close();
});

async function approved(count = 1) {
  const cat = (
    await db.pool.query(
      "INSERT INTO categories(supplier_category_id,name) VALUES('test','Danh mục đã duyệt') RETURNING id",
    )
  ).rows[0].id;
  const admin = new CatalogRepository(db.pool, {
    minMarginBps: 1000,
    maxAgeSeconds: 60,
    lowBalanceVnd: 1000,
  });
  const ids: string[] = [];
  for (let i = 0; i < count; i++) {
    const src = (
      await db.pool.query(
        "INSERT INTO supplier_products(supplier_product_id,category_id,name,description,cost_price_vnd,stock_qty,stock_status,supplier_active) VALUES($1,$2,'PRIVATE_SOURCE','PRIVATE_DESCRIPTION',10000,8,'IN_STOCK',true) RETURNING id",
        [randomUUID(), cat],
      )
    ).rows[0].id;
    const shop = (
      await db.pool.query(
        "INSERT INTO store_products(supplier_product_id,display_name) VALUES($1,'PRIVATE_SOURCE') RETURNING id",
        [src],
      )
    ).rows[0].id;
    await admin.update(
      shop,
      {
        version: 1,
        title: `Gói đã duyệt ${i}`,
        description: '<b>Nội dung cửa hàng</b> [x](test)',
        salePriceVnd: 25000,
        isPublished: true,
        sortOrder: i,
      },
      'test:admin',
    );
    ids.push(shop);
  }
  return ids;
}
function command(text: string, user = 101, group = false): Update {
  return {
    update_id: ++sequence,
    message: {
      message_id: sequence,
      date: 1,
      chat: group
        ? { id: -100, type: 'group', title: 'Test group' }
        : { id: user, type: 'private', first_name: 'Test' },
      from: { id: user, is_bot: false, first_name: 'Test' },
      text,
      entities: [{ offset: 0, length: text.length, type: 'bot_command' }],
    },
  };
}
function callback(data: string, user = 101): Update {
  return {
    update_id: ++sequence,
    callback_query: {
      id: `cb${sequence}`,
      chat_instance: 'test',
      from: { id: user, is_bot: false, first_name: 'Test' },
      data,
      message: {
        message_id: 1,
        date: 1,
        chat: { id: user, type: 'private', first_name: 'Test' },
        text: 'Old bot screen',
        from: { id: 123456, is_bot: true, first_name: 'Bot' },
      },
    },
  };
}
type Call = { method: string; payload: Record<string, unknown> };
function setup(extra: Partial<BotRuntimeOptions> = {}) {
  const calls: Call[] = [];
  let editError: GrammyError | undefined;
  const options: BotRuntimeOptions = {
    token: '123456:LOCAL_TEST_ONLY',
    pollingEnabled: false,
    updateMode: 'polling',
    repository: repo,
    rateLimit: new UserRateLimit(60),
    ...extra,
  };
  const runtime = createBot(options);
  runtime.bot.botInfo = {
    has_topics_enabled: false,
    allows_users_to_create_topics: false,
    can_manage_bots: false,
    supports_join_request_queries: false,
    id: 123456,
    is_bot: true,
    first_name: 'Bot',
    username: 'test_bot',
    can_join_groups: false,
    can_read_all_group_messages: false,
    supports_inline_queries: false,
    can_connect_to_business: false,
    has_main_web_app: false,
  };
  // Stop every API method here: no Telegram network requests or actual sends in tests.
  runtime.bot.api.config.use(async (_prev, method, payload) => {
    calls.push({ method, payload: payload as unknown as Record<string, unknown> });
    if (method === 'editMessageText' && editError) throw editError;
    if (method === 'answerCallbackQuery')
      return { ok: true, result: true } as Awaited<ReturnType<typeof _prev>>;
    if (method === 'sendMessage' || method === 'editMessageText' || method === 'sendPhoto')
      return {
        ok: true,
        result: { message_id: 1, date: 1, chat: { id: 101, type: 'private' }, text: 'test' },
      } as Awaited<ReturnType<typeof _prev>>;
    throw new Error(`Unexpected Telegram method: ${method}`);
  });
  return {
    ...runtime,
    calls,
    setEditError(error: GrammyError) {
      editError = error;
    },
    texts: () =>
      calls
        .filter((c) => ['sendMessage', 'editMessageText'].includes(c.method))
        .map((c) => String(c.payload.text)),
  };
}
const error400 = (text: string) =>
  new GrammyError('test', { ok: false, error_code: 400, description: text }, 'editMessageText', {});
const buttons = (call: Call) => JSON.stringify(call.payload.reply_markup ?? {});

test('foundation refuses missing token, mixed modes and disabled polling without network', async () => {
  assert.throws(
    () => createBot({ token: '', pollingEnabled: false, updateMode: 'polling' }),
    /TELEGRAM_BOT_TOKEN/,
  );
  assert.throws(
    () =>
      createBot({
        token: 'local',
        pollingEnabled: true,
        updateMode: 'webhook',
        webhookUrl: 'https://example.test',
      }),
    /cannot be enabled together/,
  );
  assert.throws(
    () => createBot({ token: 'local', pollingEnabled: false, updateMode: 'webhook' }),
    /TELEGRAM_WEBHOOK_URL/,
  );
  const s = setup();
  await assert.rejects(s.startPolling, /BOT_POLLING_ENABLED=false/);
  assert.equal(s.calls.length, 0);
});
test('real-token polling requires explicit test mode, allowlist, real repository and lock', async () => {
  const a = setup({ pollingEnabled: true });
  await assert.rejects(a.startPolling, /BOT_TEST_MODE/);
  const b = createBot({
    token: 'local',
    pollingEnabled: true,
    updateMode: 'polling',
    testMode: true,
    testUserIds: ['101'],
  });
  await assert.rejects(b.startPolling, /repository and consumer lock/);
});
test('active webhook refuses polling without deleting or modifying webhook', async () => {
  let released = false;
  const s = setup({
    pollingEnabled: true,
    testMode: true,
    testUserIds: ['101'],
    acquirePolling: async () => async () => {
      released = true;
    },
  });
  s.bot.api.getWebhookInfo = async () => ({
    url: 'https://active.example.test',
    has_custom_certificate: false,
    pending_update_count: 0,
  });
  await assert.rejects(s.startPolling, /webhook is active/);
  assert.equal(released, true);
  assert.equal(s.calls.length, 0);
});
test('PostgreSQL consumer lock rejects second local process and can be reacquired after release', async () => {
  const release = await pollingLock(db.pool, 'test-lock-token');
  try {
    await assert.rejects(pollingLock(db.pool, 'test-lock-token'), /already running/);
  } finally {
    await release();
  }
  await (
    await pollingLock(db.pool, 'test-lock-token')
  )();
});
test('/start and informational commands render complete Vietnamese menus and truthful empty orders', async () => {
  const s = setup();
  for (const cmd of ['/start', '/help', '/support', '/terms', '/paysupport', '/orders'])
    await s.bot.handleUpdate(command(cmd));
  assert.equal(s.texts().length, 6);
  assert.match(s.texts()[0]!, /Chào mừng/);
  assert.match(buttons(s.calls[0]!), /cats:1/);
  assert.match(s.texts()[4]!, /Thanh toán chưa được kích hoạt/);
  assert.match(s.texts()[5]!, /chưa có đơn hàng/);
  assert.equal((await db.pool.query('SELECT count(*)::int AS n FROM customers')).rows[0].n, 1);
});
test('empty/unpublished catalog has a helpful screen and never lists supplier items', async () => {
  const ids = await approved();
  await db.pool.query('UPDATE store_products SET sellable=false WHERE id=$1', [ids[0]]);
  const s = setup();
  await s.bot.handleUpdate(command('/products'));
  assert.match(s.texts()[0]!, /đang chuẩn bị/);
  assert.doesNotMatch(JSON.stringify(s.calls), /PRIVATE_SOURCE/);
});
test('commands and callbacks navigate category/list/detail/preview/back/home using DB reads', async () => {
  await approved();
  const p = (await repo.products(null, 1)).items[0]!;
  const c = (await repo.categories())[0]!;
  const s = setup();
  await s.bot.handleUpdate(command('/products'));
  for (const data of [
    `list:${c.id}:1`,
    `detail:${p.id}`,
    `preview:${p.id}:1`,
    `detail:${p.id}`,
    `list:${c.id}:1`,
    'cats:1',
    'home',
  ])
    await s.bot.handleUpdate(callback(data));
  assert.match(s.texts()[0]!, /Danh mục/);
  assert.match(s.texts()[2]!, /25\.000/);
  assert.match(s.texts()[3]!, /Chưa tạo đơn hàng, chưa thu tiền/);
  assert.equal(s.calls.filter((c) => c.method === 'answerCallbackQuery').length, 7);
  assert.equal(s.calls.filter((c) => c.method === 'editMessageText').length, 7);
  for (const call of s.calls) {
    assert.equal(call.payload.parse_mode, undefined);
    assert.doesNotMatch(
      JSON.stringify(call),
      /PRIVATE_SOURCE|PRIVATE_DESCRIPTION|supplierCostVnd|marginBps|checkoutUrl|sendInvoice/,
    );
  }
  for (const table of [
    'orders',
    'payments',
    'supplier_purchases',
    'purchase_attempts',
    'fulfillments',
    'delivery_attempts',
    'worker_jobs',
  ])
    assert.equal((await db.pool.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n, 0);
});
test('product pagination and category pages have bounded buttons with <=64-byte callback data', async () => {
  await approved(8);
  const c = (await repo.categories())[0]!.id;
  const ids: string[] = [];
  for (let page = 1; page <= 3; page++) {
    const s = setup();
    await s.bot.handleUpdate(callback(`list:${c}:${page}`));
    const markup = s.calls.find((c) => c.method === 'editMessageText')!.payload.reply_markup as {
      inline_keyboard: { callback_data?: string }[][];
    };
    for (const button of markup.inline_keyboard.flat())
      if (button.callback_data?.startsWith('detail:')) ids.push(button.callback_data);
    for (const button of markup.inline_keyboard.flat())
      if (button.callback_data) assert.ok(Buffer.byteLength(button.callback_data) <= 64);
  }
  assert.equal(new Set(ids).size, 8);
  assert.equal(ids.length, 8);
  const screen = ui.categories(
    Array.from({ length: 8 }, (_, i) => ({
      id: 'c' + 'A'.repeat(18),
      name: `Danh mục ${i}`,
      productCount: 1,
    })),
    2,
  );
  assert.match(screen.text, /2\/2/);
  assert.match(JSON.stringify(screen.keyboard), /Trang trước/);
  assert.doesNotMatch(JSON.stringify(screen.keyboard), /Trang sau/);
});
test('tampered, deleted, malformed, wrong quantity and oversized callbacks fail safely and are acknowledged', async () => {
  const ids = await approved();
  const p = (await repo.products(null, 1)).items[0]!;
  const s = setup();
  for (const data of [
    'detail:pAAAAAAAAAAAAAAAAAA',
    'invalid',
    'x'.repeat(65),
    `preview:${p.id}:0`,
    `preview:${p.id}:2`,
    `preview:${p.id}:101`,
  ])
    await s.bot.handleUpdate(callback(data));
  await db.pool.query('DELETE FROM store_products WHERE id=$1', [ids[0]]);
  await s.bot.handleUpdate(callback(`detail:${p.id}`));
  assert.equal(s.texts().length, 7);
  assert.ok(s.texts().every((t) => t.includes('không còn sẵn sàng')));
  assert.equal(s.calls.filter((c) => c.method === 'answerCallbackQuery').length, 7);
});
test('stale, unknown stock, depleted and null-price products cannot preview from old buttons', async () => {
  await approved();
  const p = (await repo.products(null, 1)).items[0]!;
  const s = setup();
  for (const sql of [
    "UPDATE supplier_products SET stock_qty=NULL,stock_status='UNKNOWN'",
    "UPDATE supplier_products SET stock_qty=0,stock_status='OUT_OF_STOCK'",
    "UPDATE supplier_products SET stock_qty=8,stock_status='IN_STOCK',synced_at=now()-interval '2 minutes'",
    'UPDATE supplier_products SET synced_at=now(); UPDATE store_products SET sale_price_vnd=NULL',
  ]) {
    await db.pool.query(sql);
    await s.bot.handleUpdate(callback(`detail:${p.id}`));
    await s.bot.handleUpdate(callback(`preview:${p.id}:1`));
    const detail = s.calls.filter((c) => c.method === 'editMessageText').at(-2)!;
    assert.doesNotMatch(buttons(detail), /preview:/);
    assert.match(s.texts().at(-1)!, /không còn sẵn sàng/);
  }
  assert.match(s.texts()[0]!, /Đang cập nhật/);
  assert.match(s.texts()[2]!, /Tạm hết hàng/);
  assert.match(s.texts()[6]!, /Chưa được cấu hình/);
});
test('orders use from.id; callbacks cannot request another user and groups reveal no personal orders', async () => {
  await repo.ensureCustomer('101');
  await repo.ensureCustomer('202');
  await db.pool.query(
    "INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd) SELECT CASE telegram_user_id WHEN '101' THEN 'A-ONLY' ELSE 'B-SECRET' END,id,1,25000 FROM customers",
  );
  const s = setup();
  await s.bot.handleUpdate(command('/orders', 101));
  await s.bot.handleUpdate(callback('orders', 101));
  await s.bot.handleUpdate(callback('orders:202', 101));
  await s.bot.handleUpdate(command('/orders', 101, true));
  assert.match(s.texts()[0]!, /A-ONLY/);
  assert.doesNotMatch(JSON.stringify(s.calls), /B-SECRET/);
  assert.match(s.texts().at(-1)!, /trò chuyện riêng/);
});
test('test allowlist silently blocks unlisted users and group chat, including acknowledgements', async () => {
  const s = setup({ testMode: true, testUserIds: ['101'] });
  await s.bot.handleUpdate(command('/start', 202));
  await s.bot.handleUpdate(callback('home', 202));
  await s.bot.handleUpdate(command('/orders', 101, true));
  assert.equal(s.calls.length, 0);
  await s.bot.handleUpdate(command('/start', 101));
  assert.equal(s.texts().length, 1);
});
test('duplicate updates are ignored across bot instances while callback acknowledgement remains safe', async () => {
  const s = setup();
  const update = callback('home');
  await s.bot.handleUpdate(update);
  await s.bot.handleUpdate(update);
  const other = setup();
  await other.bot.handleUpdate(update);
  assert.equal(s.texts().length, 1);
  assert.equal(other.texts().length, 0);
  assert.equal(s.calls.filter((c) => c.method === 'answerCallbackQuery').length, 2);
});
test('per-user rate limit bounds rendering and resets at window boundary', async () => {
  const rate = new UserRateLimit(1, 60000);
  assert.equal(rate.allow('x', 0), true);
  assert.equal(rate.allow('x', 1), false);
  assert.equal(rate.allow('x', 60000), true);
  const s = setup({ rateLimit: new UserRateLimit(1) });
  await s.bot.handleUpdate(command('/help'));
  await s.bot.handleUpdate(callback('home'));
  assert.equal(s.texts().length, 1);
  assert.equal(s.calls.filter((c) => c.method === 'answerCallbackQuery').length, 1);
});
test('message-not-modified is a no-op; uneditable messages fall back to reply', async () => {
  const s = setup();
  s.setEditError(error400('Bad Request: message is not modified'));
  await s.bot.handleUpdate(callback('home'));
  assert.equal(s.calls.filter((c) => c.method === 'sendMessage').length, 0);
  s.setEditError(error400("Bad Request: message can't be edited"));
  await s.bot.handleUpdate(callback('home'));
  assert.equal(s.calls.filter((c) => c.method === 'sendMessage').length, 1);
});
test('Telegram 429 honors short retry-after and rejects long waits or repeated failures', async () => {
  const e = (seconds: number) =>
    new GrammyError(
      'test',
      {
        ok: false,
        error_code: 429,
        description: 'Too Many Requests',
        parameters: { retry_after: seconds },
      },
      'sendMessage',
      {},
    );
  let attempts = 0;
  assert.equal(
    await telegramCall(async () => {
      if (++attempts === 1) throw e(1);
      return 'ok';
    }),
    'ok',
  );
  assert.equal(attempts, 2);
  attempts = 0;
  await assert.rejects(
    telegramCall(async () => {
      attempts++;
      throw e(30);
    }),
    /telegram_rate_limited/,
  );
  assert.equal(attempts, 1);
  attempts = 0;
  await assert.rejects(
    telegramCall(async () => {
      attempts++;
      throw e(1);
    }),
  );
  assert.equal(attempts, 3);
});
test('DB failures render only a safe Vietnamese message with no raw provider/SQL error', async () => {
  const s = setup({
    repository: {
      ...repo,
      ensureCustomer: async () => {
        throw new Error('PRIVATE_TOKEN_SQL');
      },
      claimUpdate: () => Promise.resolve(true),
      categories: () => Promise.resolve([]),
      products: () => repo.products(null, 1),
      product: () => Promise.resolve(null),
      orders: () => Promise.resolve([]),
    },
  });
  await s.bot.handleUpdate(command('/start'));
  assert.match(s.texts()[0]!, /tạm thời/);
  assert.doesNotMatch(JSON.stringify(s.calls), /PRIVATE_TOKEN_SQL/);
});
test('runtime has no supplier purchase, live payOS SDK calls or Stars invoice calls', async () => {
  for (const file of ['bot.ts', 'index.ts', 'presenters.ts']) {
    const source = await readFile(new URL(file, import.meta.url), 'utf8');
    assert.doesNotMatch(
      source,
      /@sumistore\/sumistore|sendInvoice|createPaymentLink|new PayOS|paymentRequests\.create|\/partner\/v1\/orders/,
    );
  }
});
test('P04 preview -> TEST QR sendPhoto -> double buy -> owner-check -> captured status', async () => {
  await approved();
  const p = (await repo.products(null, 1)).items[0]!;
  const provider = new SyntheticQrProvider();
  const payments = new PaymentEngine(db.pool, provider, {
    enabled: true,
    testMode: true,
    botTestMode: true,
    testUserIds: ['101', '202'],
    liveEnabled: false,
    customer: { callbackSecret: 'test-only-secret-at-least-32-characters', maxAgeSeconds: 60 },
  });
  const s = setup({ payments, testMode: true, testUserIds: ['101', '202'] });
  await s.bot.handleUpdate(callback(`preview:${p.id}:1`));
  const preview = s.calls.find((c) => c.method === 'editMessageText')!;
  const keyboard = preview.payload.reply_markup as {
    inline_keyboard: { callback_data: string }[][];
  };
  const buy = keyboard.inline_keyboard
    .flat()
    .find((b) => b.callback_data?.startsWith('buy:'))!.callback_data;
  await s.bot.handleUpdate(callback(buy));
  await s.bot.handleUpdate(callback(buy));
  const photos = s.calls.filter((c) => c.method === 'sendPhoto');
  assert.equal(photos.length, 2);
  assert.match(String(photos[0]!.payload.caption), /TEST — KHÔNG CHUYỂN KHOẢN/);
  assert.match(String(photos[0]!.payload.caption), /25\.000/);
  assert.equal((await db.pool.query('SELECT count(*)::int AS n FROM orders')).rows[0]!.n, 1);
  const payment = (await payments.list()).items[0]!;
  const before = s.calls.length;
  await s.bot.handleUpdate(callback(`paycheck:${payment.token}`, 202));
  assert.doesNotMatch(
    JSON.stringify(
      s.calls.slice(before).map((c) => ({
        method: c.method,
        payload: { caption: c.payload.caption, text: c.payload.text },
      })),
    ),
    new RegExp(payment.publicCode),
  );
  const row = (
    await db.pool.query(
      'SELECT i.order_code,o.total_snapshot_vnd FROM payment_intents i JOIN orders o ON o.id=i.order_id',
    )
  ).rows[0]!;
  await payments.ingest(
    {
      orderCode: Number(row.order_code),
      amount: Number(row.total_snapshot_vnd),
      linkId: `test-${row.order_code}`,
      reference: 'test-telegram-event',
      currency: 'VND',
      status: 'PAID',
      eventKey: 'telegram-test-paid',
    },
    'WEBHOOK',
  );
  await s.bot.handleUpdate(callback(`paycheck:${payment.token}`));
  assert.match(s.texts().at(-1)!, /Đã thanh toán, đang chờ xử lý/);
  assert.doesNotMatch(
    JSON.stringify(s.calls.map((c) => ({ ...c, payload: { ...c.payload, photo: undefined } }))),
    /PRIVATE_SOURCE|PRIVATE_DESCRIPTION|supplierCostVnd|payos_order_code/,
  );
});
