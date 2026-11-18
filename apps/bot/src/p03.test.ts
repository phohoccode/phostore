import test, { before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { GrammyError, type InputFile } from 'grammy';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import type { Update } from 'grammy/types';
import { CustomerIdentityRepository, isolatedTestDatabase } from '@sumistore/database';
import { CatalogRepository } from '@sumistore/catalog';
import { CustomerRepository } from '@sumistore/customer';
import {
  createBot,
  registerMenu,
  BOT_COMMANDS,
  isBotCallback,
  type BotRuntimeOptions,
} from './bot.js';
import { pollingLock } from './polling-lock.js';
import { customerTelegramLinkConfirmer } from './customer-link.js';
import { telegramCall, UserRateLimit } from './reliability.js';
import { paymentCaption, paymentKeyboard } from './payments.js';
import { BotContentCache, BotContentStore, CustomerOrderAccess } from '@sumistore/customer';
import * as ui from './presenters.js';
import { PaymentEngine } from '@sumistore/payments';
import {
  SyntheticQrProvider,
  LiveQrPayosAdapter,
  liveSdk,
  type CreateQrRequest,
} from '@sumistore/payos';

let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
let repo: CustomerRepository;
let sequence = 0;
let messageSequence = 1000;
const latestMessage = new Map<number, number>();
before(async () => {
  db = await isolatedTestDatabase();
  repo = new CustomerRepository(db.pool, {
    callbackSecret: 'test-only-secret-at-least-32-characters',
    maxAgeSeconds: 60,
    pageSize: 3,
  });
});
beforeEach(async () => {
  latestMessage.clear();
  await db.pool.query(
    'TRUNCATE customers,categories,audit_logs,telegram_updates,bot_quantity_drafts,telegram_navigation_sessions,telegram_navigation_messages,telegram_navigation_updates CASCADE',
  );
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
  const commandLength = text.indexOf(' ') === -1 ? text.length : text.indexOf(' ');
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
      entities: [{ offset: 0, length: commandLength, type: 'bot_command' }],
    },
  };
}
function callback(data: string, user = 101, messageId = latestMessage.get(user) ?? 1): Update {
  return {
    update_id: ++sequence,
    callback_query: {
      id: `cb${sequence}`,
      chat_instance: 'test',
      from: { id: user, is_bot: false, first_name: 'Test' },
      data,
      message: {
        message_id: messageId,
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
  let failPhoto = false;
  let rejectLinks = false;
  let deleteError: Error | undefined;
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
    if (
      rejectLinks &&
      method === 'sendMessage' &&
      ((payload as { entities?: Array<{ type: string }> }).entities?.some(
        (e) => e.type === 'text_link',
      ) ||
        (
          payload as {
            reply_markup?: { inline_keyboard?: Array<Array<{ url?: string }>> };
          }
        ).reply_markup?.inline_keyboard?.some((row) => row.some((button) => button.url)))
    )
      throw new GrammyError(
        'sendMessage failed',
        { ok: false, error_code: 400, description: 'Bad Request: URL host is empty' },
        method,
        {},
      );
    if (method === 'editMessageText' && editError) throw editError;
    if (method === 'deleteMessage' && deleteError) throw deleteError;
    if (method === 'sendPhoto' && failPhoto) {
      failPhoto = false;
      throw new Error('ISOLATED_PHOTO_TIMEOUT');
    }
    if (
      ['answerCallbackQuery', 'setMyCommands', 'setChatMenuButton', 'deleteMessage'].includes(
        method,
      )
    )
      return { ok: true, result: true } as Awaited<ReturnType<typeof _prev>>;
    if (method === 'sendMessage' || method === 'editMessageText' || method === 'sendPhoto') {
      const chatId = Number((payload as { chat_id: number }).chat_id);
      const messageId =
        method === 'editMessageText'
          ? Number((payload as { message_id: number }).message_id)
          : ++messageSequence;
      latestMessage.set(chatId, messageId);
      return {
        ok: true,
        result: {
          message_id: messageId,
          date: 1,
          chat: { id: chatId, type: 'private' },
          text: 'test',
        },
      } as Awaited<ReturnType<typeof _prev>>;
    }
    throw new Error(`Unexpected Telegram method: ${method}`);
  });
  return {
    ...runtime,
    calls,
    rejectTextLinks() {
      rejectLinks = true;
    },
    setEditError(error: GrammyError) {
      editError = error;
    },
    failNextPhoto() {
      failPhoto = true;
    },
    setDeleteError(error: Error) {
      deleteError = error;
    },
    texts: () =>
      calls
        .filter((c) => ['sendMessage', 'editMessageText'].includes(c.method))
        .map((c) => String(c.payload.text)),
  };
}
test('navigation products -> orders -> products preserves order links and important instructions', async () => {
  await approved();
  const s = setup();
  await s.bot.handleUpdate(textMessage('🛍 Sản phẩm'));
  const first = latestMessage.get(101)!;
  await s.bot.handleUpdate(textMessage('📦 Đơn hàng'));
  const orderId = latestMessage.get(101)!;
  await s.bot.handleUpdate(command('/help'));
  const helpId = latestMessage.get(101)!;
  await s.bot.handleUpdate(command('/terms'));
  const termsId = latestMessage.get(101)!;
  await s.bot.handleUpdate(textMessage('🛍 Sản phẩm'));
  assert.deepEqual(
    s.calls.filter((c) => c.method === 'deleteMessage').map((c) => c.payload.message_id),
    [first],
  );
  assert.ok(
    ![orderId, helpId, termsId].includes((await repo.navigationSession('101', '101'))!.messageId),
  );
  assert.equal((await repo.navigationSession('101', '101'))!.screenKind, 'CATEGORIES');
  assert.equal(s.calls.filter((c) => c.method.startsWith('editMessage')).length, 0);
});

test('retired menu callbacks are acknowledged without rendering or drafts, including after restart and delete failure', async () => {
  await approved();
  const s = setup();
  await s.bot.handleUpdate(command('/products'));
  const old = latestMessage.get(101)!;
  s.setDeleteError(error400("Bad Request: message can't be deleted"));
  await s.bot.handleUpdate(command('/products'));
  const current = latestMessage.get(101)!;
  const restarted = setup();
  for (const data of ['cats:1', 'list:all:1', 'home', 'orders'])
    await restarted.bot.handleUpdate(callback(data, 101, old));
  assert.deepEqual(
    restarted.calls.map((c) => c.method),
    Array(4).fill('answerCallbackQuery'),
  );
  assert.equal((await repo.navigationSession('101', '101'))!.messageId, current);
  assert.equal(await repo.drafts.current('101', '101'), null);
});

test('three fast reply actions leave only the latest navigation active, three callbacks consume their source once', async () => {
  await approved();
  const s = setup();
  await Promise.all(Array.from({ length: 3 }, () => s.bot.handleUpdate(textMessage('🛍 Sản phẩm'))));
  const sends = s.calls.filter((c) => c.method === 'sendMessage');
  assert.equal(sends.length, 3);
  assert.equal(s.calls.filter((c) => c.method === 'deleteMessage').length, 2);
  const id = latestMessage.get(101)!;
  assert.equal((await repo.navigationSession('101', '101'))!.messageId, id);
  const before = s.calls.length;
  await Promise.all(
    Array.from({ length: 3 }, () => s.bot.handleUpdate(callback('list:all:1', 101, id))),
  );
  assert.equal(s.calls.slice(before).filter((c) => c.method === 'answerCallbackQuery').length, 3);
  assert.equal(s.calls.slice(before).filter((c) => c.method === 'sendMessage').length, 1);
});

test('database lock coordinates two bot instances and re-reads active metadata', async () => {
  await approved();
  const first = setup();
  const second = setup();
  await Promise.all([
    first.bot.handleUpdate(command('/products')),
    second.bot.handleUpdate(command('/products')),
  ]);
  assert.equal(first.calls.filter((c) => c.method === 'sendMessage').length, 1);
  assert.equal(second.calls.filter((c) => c.method === 'sendMessage').length, 1);
  const all = [...first.calls, ...second.calls];
  assert.equal(all.filter((c) => c.method === 'deleteMessage').length, 1);
  assert.equal((await repo.navigationSession('101', '101'))!.messageId, latestMessage.get(101));
});

test('user/chat/thread scopes remain independent and restart does not resend installed reply keyboard', async () => {
  const first = setup();
  await first.bot.handleUpdate(command('/start'));
  const restarted = setup();
  await restarted.bot.handleUpdate(command('/menu'));
  assert.equal(
    restarted.calls.filter(
      (c) => c.method === 'sendMessage' && 'keyboard' in (c.payload.reply_markup as object),
    ).length,
    0,
  );
  await Promise.all([
    restarted.bot.handleUpdate(command('/products', 101)),
    restarted.bot.handleUpdate(command('/products', 202)),
  ]);
  const one = await repo.navigationSession('101', '101');
  const two = await repo.navigationSession('202', '202');
  assert.notEqual(one!.messageId, two!.messageId);
  await repo.saveNavigationSession('101', '101', 30000, 'TEXT', {
    screenKind: 'CATEGORIES',
    threadId: 42,
    keyboardInstalled: false,
  });
  assert.equal((await repo.navigationSession('101', '101'))!.messageId, one!.messageId);
  assert.equal((await repo.navigationSession('101', '101', 42))!.messageId, 30000);
  assert.equal(await repo.isNavigationMessage('202', '101', 42, 30000), false);
});

test('legacy anchors are detached conservatively instead of deleting possible persistent messages', async () => {
  await db.pool.query(
    "INSERT INTO telegram_navigation_sessions(chat_id,owner_telegram_id,message_id,message_kind) VALUES('101','101',77,'TEXT')",
  );
  const s = setup();
  await s.bot.handleUpdate(command('/products'));
  assert.equal(s.calls.filter((c) => c.method === 'deleteMessage').length, 0);
  assert.equal((await repo.navigationSession('101', '101'))!.active, true);
});

test('delete not found, forbidden, long 429 and network timeout never block the new screen', async () => {
  await approved();
  for (const error of [
    error400('Bad Request: message to delete not found'),
    error400("Bad Request: message can't be deleted"),
    new GrammyError(
      'test',
      {
        ok: false,
        error_code: 429,
        description: 'Too Many Requests',
        parameters: { retry_after: 30 },
      },
      'deleteMessage',
      {},
    ),
    new Error('network timeout'),
  ]) {
    const s = setup();
    await s.bot.handleUpdate(command('/products'));
    s.setDeleteError(error);
    const before = s.calls.length;
    await s.bot.handleUpdate(command('/products'));
    assert.equal(s.calls.slice(before).filter((c) => c.method === 'sendMessage').length, 1);
    assert.equal(s.calls.slice(before).filter((c) => c.method === 'deleteMessage').length, 1);
    assert.equal((await repo.navigationSession('101', '101'))!.messageId, latestMessage.get(101));
  }
});

const error400 = (text: string) =>
  new GrammyError('test', { ok: false, error_code: 400, description: text }, 'editMessageText', {});
const buttons = (call: Call) => JSON.stringify(call.payload.reply_markup ?? {});

test('customer Telegram deep-link confirmation uses ctx.from.id and reports one-time outcome', async () => {
  const confirmations: Array<{ token: string; telegramUserId: string }> = [];
  const s = setup({
    confirmCustomerTelegramLink: async (token, telegramUserId) => {
      confirmations.push({ token, telegramUserId });
      return token === 'valid-token';
    },
  });

  await s.bot.handleUpdate(command('/start link_valid-token', 987654));
  await s.bot.handleUpdate(command('/start link_invalid-token', 987654));

  assert.deepEqual(confirmations, [
    { token: 'valid-token', telegramUserId: '987654' },
    { token: 'invalid-token', telegramUserId: '987654' },
  ]);
  assert.match(s.texts()[0]!, /Đã liên kết Telegram/);
  assert.match(s.texts()[1]!, /không hợp lệ hoặc đã hết hạn/);
});

test('customer Telegram linking confirms before creating a standalone Bot customer', async () => {
  const customer = (
    await db.pool.query(
      "INSERT INTO customers(email) VALUES('link-owner@example.test') RETURNING id",
    )
  ).rows[0]!.id as string;
  const token = randomBytes(32).toString('base64url');
  await new CustomerIdentityRepository(db.pool).createBotLinkChallenge({
    tokenHash: createHash('sha256').update(token).digest('hex'),
    customerId: customer,
    expiresAt: new Date(Date.now() + 5 * 60 * 1000),
  });
  const identityRepo = new CustomerIdentityRepository(db.pool);
  const s = setup({
    confirmCustomerTelegramLink: customerTelegramLinkConfirmer(identityRepo),
  });

  await s.bot.handleUpdate(command(`/start link_${token}`, 987654));

  assert.match(s.texts()[0]!, /Đã liên kết Telegram/);
  const linked = (
    await db.pool.query('SELECT telegram_user_id FROM customers WHERE id=$1', [customer])
  ).rows[0]!;
  assert.equal(linked.telegram_user_id, '987654');
  assert.equal(
    (
      await db.pool.query(
        "SELECT count(*)::int AS count FROM customers WHERE telegram_user_id='987654'",
      )
    ).rows[0]!.count,
    1,
  );
});

test('customer Telegram link after plain start keeps Bot orders and moves the empty web login and session', async () => {
  const identities = new CustomerIdentityRepository(db.pool);
  const web = await identities.provisionSupabaseIdentity({
    subject: randomUUID(),
    email: 'web@example.test',
    verified: true,
  });
  await identities.linkIdentity({
    customerId: web.customerId,
    provider: 'TELEGRAM_OIDC',
    providerSubject: 'opaque-oidc-subject',
  });
  const s = setup({ confirmCustomerTelegramLink: customerTelegramLinkConfirmer(identities) });
  await s.bot.handleUpdate(command('/start', 987654));
  const botId = (await db.pool.query("SELECT id FROM customers WHERE telegram_user_id='987654'"))
    .rows[0]!.id;
  await db.pool.query(
    "INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd) VALUES('SSLINKHISTORY',$1,1,25000)",
    [botId],
  );
  const sessionHash = 'c'.repeat(64);
  await identities.createSession({
    sessionHash,
    customerId: web.customerId,
    authSubject: web.providerSubject,
    accessTokenCiphertext: 'encrypted-access',
    refreshTokenCiphertext: 'encrypted-refresh',
    csrfTokenHash: 'd'.repeat(64),
    expiresAt: new Date(Date.now() + 3600000),
  });
  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  await identities.createBotLinkChallenge({
    tokenHash,
    customerId: web.customerId,
    expiresAt: new Date(Date.now() + 300000),
  });
  await s.bot.handleUpdate(command(`/start@test_bot link_${token}`, 987654));

  assert.match(s.texts().at(-1)!, /Đã liên kết Telegram/);
  assert.equal((await identities.getSupabaseIdentity(web.providerSubject))!.customerId, botId);
  assert.equal((await identities.getSession(sessionHash))!.customerId, botId);
  assert.deepEqual(await identities.getProvidersForCustomer(botId), [
    'SUPABASE',
    'TELEGRAM_BOT',
    'TELEGRAM_OIDC',
  ]);
  assert.equal(
    (await db.pool.query("SELECT customer_id FROM orders WHERE public_code='SSLINKHISTORY'"))
      .rows[0]!.customer_id,
    botId,
  );
  assert.ok(
    (
      await db.pool.query(
        'SELECT consumed_at FROM customer_identity_link_challenges WHERE token_hash=$1',
        [tokenHash],
      )
    ).rows[0]!.consumed_at,
  );
  await s.bot.handleUpdate(command(`/start link_${token}`, 987654));
  assert.match(s.texts().at(-1)!, /không hợp lệ hoặc đã hết hạn/);
});

test('customer Telegram link distinguishes account conflicts and outages from expired tokens', async () => {
  for (const [reason, expected] of [
    ['ACCOUNT_MERGE_REVIEW_REQUIRED', /hai hồ sơ đã có dữ liệu/],
    ['connection password=PRIVATE token=PRIVATE', /tạm thời không thể xác nhận/],
    ['LINK_CHALLENGE_INVALID', /không hợp lệ hoặc đã hết hạn/],
  ] as const) {
    const s = setup({
      confirmCustomerTelegramLink: async () => {
        throw new Error(reason);
      },
    });
    await s.bot.handleUpdate(command('/start link_example', 987654));
    assert.match(s.texts().at(-1)!, expected);
    assert.doesNotMatch(s.texts().at(-1)!, /PRIVATE/);
  }
});

test('customer cancellation callbacks validate bytes and grammar; list/detail/confirm/keep/cancel stay owner-bound', async () => {
  await approved();
  const provider = new SyntheticQrProvider();
  let remoteCancels = 0;
  const cancel = provider.cancel.bind(provider);
  provider.cancel = async (code) => {
    remoteCancels++;
    return cancel(code);
  };
  const payments = new PaymentEngine(db.pool, provider, {
    enabled: true,
    testMode: true,
    botTestMode: true,
    testUserIds: ['101'],
    customer: { callbackSecret: 'test-only-secret-at-least-32-characters', maxAgeSeconds: 3600 },
  });
  const product = (await repo.products(null, 1)).items[0]!;
  const payment = await payments.checkout(product.id, '101', 'customer-order-cancel');
  const code = payment.publicCode;
  const s = setup({ payments, testMode: true, testUserIds: ['101'] });
  for (const action of ['ordercancel', 'ordercancelconfirm', 'ordercancelkeep']) {
    assert.equal(isBotCallback(`${action}:${code}`), true);
    assert.equal(isBotCallback(`${action}:${code}:extra`), false);
    assert.equal(isBotCallback(`${action}:SS${'A'.repeat(60)}`), false);
  }
  await s.bot.handleUpdate(command('/orders'));
  assert.match(buttons(s.calls.at(-1)!), new RegExp(`ordercheck:${code}`));
  assert.doesNotMatch(buttons(s.calls.at(-1)!), /ordercancel/);
  await s.bot.handleUpdate(callback(`ordercheck:${code}`));
  assert.match(buttons(s.calls.at(-1)!), new RegExp(`ordercancel:${code}`));
  const before = (await db.pool.query('SELECT updated_at,cancellation_state FROM payment_intents'))
    .rows[0];
  await s.bot.handleUpdate(callback(`ordercancel:${code}`));
  assert.match(s.texts().at(-1)!, /Số tiền: 25\.000/);
  assert.match(s.texts().at(-1)!, /không thể tiếp tục thanh toán sau khi hủy/);
  assert.match(buttons(s.calls.at(-1)!), /Xác nhận hủy/);
  assert.match(buttons(s.calls.at(-1)!), /Giữ đơn/);
  await s.bot.handleUpdate(callback(`ordercancelkeep:${code}`));
  assert.equal(remoteCancels, 0);
  assert.deepEqual(
    (await db.pool.query('SELECT updated_at,cancellation_state FROM payment_intents')).rows[0],
    before,
  );
  await s.bot.handleUpdate(callback(`ordercancelconfirm:${code}`));
  assert.match(s.texts().at(-1)!, /Đã hủy đơn/);
  assert.equal(remoteCancels, 1);
  await s.bot.handleUpdate(callback(`ordercancelconfirm:${code}`));
  assert.equal(remoteCancels, 1);
  await s.bot.handleUpdate(callback(`ordercheck:${code}`));
  assert.match(s.texts().at(-1)!, /Thanh toán: Đã hủy/);
  assert.doesNotMatch(buttons(s.calls.at(-1)!), /ordercancel/);
  const state = (await db.pool.query('SELECT payment_state FROM orders')).rows[0]!.payment_state;
  assert.equal(state, 'PAYMENT_CANCELED');
  assert.equal((await db.pool.query('SELECT count(*)::int n FROM worker_jobs')).rows[0]!.n, 0);
  assert.ok(
    s.calls.findIndex((c) => c.method === 'answerCallbackQuery') <
      s.calls.findIndex((c, i) => i > 0 && c.method === 'sendMessage'),
  );
});

test('customer cancellation rechecks stale state and never leaks details through another user or protected message', async () => {
  await approved();
  const payments = new PaymentEngine(db.pool, new SyntheticQrProvider(), {
    enabled: true,
    testMode: true,
    botTestMode: true,
    testUserIds: ['101', '202'],
    customer: { callbackSecret: 'test-only-secret-at-least-32-characters', maxAgeSeconds: 3600 },
  });
  const payment = await payments.checkout(
    (await repo.products(null, 1)).items[0]!.id,
    '101',
    'customer-owner',
  );
  const s = setup({ payments, testMode: true, testUserIds: ['101', '202'] });
  await s.bot.handleUpdate(callback(`ordercancel:${payment.publicCode}`, 202));
  assert.doesNotMatch(s.texts().at(-1)!, new RegExp(payment.publicCode));
  await s.bot.handleUpdate(callback(`ordercancelconfirm:${payment.publicCode}`, 202));
  assert.equal(
    (await db.pool.query('SELECT cancellation_state FROM payment_intents')).rows[0]!
      .cancellation_state,
    'NONE',
  );
  await db.pool.query("UPDATE payment_intents SET status='PAYMENT_REVIEW'");
  await db.pool.query("UPDATE orders SET payment_state='PAYMENT_RECONCILING'");
  await s.bot.handleUpdate(callback(`ordercancel:${payment.publicCode}`));
  assert.doesNotMatch(buttons(s.calls.at(-1)!), /ordercancelconfirm/);
  await s.bot.handleUpdate(callback(`ordercancelconfirm:${payment.publicCode}`));
  assert.match(s.texts().at(-1)!, /Chưa thể xác nhận hủy đơn/);
  assert.equal(
    (await db.pool.query('SELECT payment_state FROM orders')).rows[0]!.payment_state,
    'PAYMENT_RECONCILING',
  );
  // Only the previously tracked navigation anchor may be cleaned; order/payment
  // messages themselves are never deleted.
  assert.equal(s.calls.filter((c) => c.method === 'deleteMessage').length, 1);
});
function textMessage(text: string, user = 101): Update {
  const update = command(text, user);
  if ('message' in update && update.message) delete update.message.entities;
  return update;
}
async function draftAction(s: ReturnType<typeof setup>, action: string, user = 101) {
  const d = (await repo.drafts.current(String(user), String(user)))!;
  assert.ok(d);
  await s.bot.handleUpdate(callback(`q:${d.token}:${d.revision}:${action}`, user));
  return d;
}

test('registered command menu matches handlers, aliases work and retired wallet commands stay removed', async () => {
  const s = setup();
  await registerMenu(s.bot);
  assert.deepEqual(
    s.calls.find((c) => c.method === 'setMyCommands')?.payload.commands,
    BOT_COMMANDS,
  );
  assert.deepEqual(s.calls.find((c) => c.method === 'setChatMenuButton')?.payload.menu_button, {
    type: 'commands',
  });
  for (const item of BOT_COMMANDS) await s.bot.handleUpdate(command(`/${item.command}`));
  for (const name of ['products', 'cancel']) await s.bot.handleUpdate(command(`/${name}`));
  assert.equal(s.texts().length, BOT_COMMANDS.length + 2);
  assert.deepEqual(
    BOT_COMMANDS.map((c) => c.command),
    ['start', 'menu', 'products', 'orders', 'support', 'paysupport', 'help', 'terms'],
  );
  assert.ok(BOT_COMMANDS.every((c) => !['nap', 'sodu'].includes(c.command)));
  const count = s.texts().length;
  for (const name of ['nap', 'sodu']) await s.bot.handleUpdate(command(`/${name}`));
  assert.equal(s.texts().length, count);
});

test('P17 status and refund callbacks stay owner-bound and render safe actions', async () => {
  const calls: string[] = [];
  let refundRequested = false;
  const repository = Object.create(repo) as typeof repo;
  repository.orderResolution = async (owner, code) => {
    calls.push(`status:${owner}:${code}`);
    return {
      publicCode: code,
      title: 'Sản phẩm',
      amountVnd: 25000,
      canCancel: false,
      canceledAt: null,
      paymentState: 'PAID',
      purchaseState: 'RECONCILING',
      fulfillmentState: 'NOT_READY',
      resolutionState: refundRequested ? 'REFUND_REQUESTED' : 'RECONCILING',
      refundStatus: refundRequested ? 'REQUESTED' : null,
      refundConsiderationAmountVnd: 25000,
      canRequestRefund: !refundRequested,
    };
  };
  repository.requestRefund = async (owner, code) => {
    calls.push(`refund:${owner}:${code}`);
    refundRequested = true;
    return { publicCode: code, resolutionState: 'REFUND_REQUESTED', refundStatus: 'REQUESTED' };
  };
  const s = setup({ repository });
  await s.bot.handleUpdate(callback('ordercheck:SSP17BOT'));
  assert.deepEqual(calls, ['status:101:SSP17BOT']);
  assert.match(s.texts().at(-1)!, /Mua từ nguồn: Chưa xác minh/);
  assert.match(s.texts().at(-1)!, /25\.000/);
  assert.match(buttons(s.calls.at(-1)!), /copy_text/);
  await s.bot.handleUpdate(callback('refundrequest:SSP17BOT'));
  assert.deepEqual(calls, ['status:101:SSP17BOT', 'refund:101:SSP17BOT', 'status:101:SSP17BOT']);
  assert.match(s.texts().at(-1)!, /Đã tiếp nhận yêu cầu/);
  assert.match(s.texts().at(-1)!, /25\.000/);
  await s.bot.handleUpdate(callback('ordercheck:SSP17BOT', 202));
  assert.deepEqual(calls.at(-1), 'status:202:SSP17BOT');
});

test('order open callback uses the owner-scoped link read once', async () => {
  let resolutionReads = 0;
  let linkReads = 0;
  const repository = Object.create(repo) as typeof repo;
  repository.orderResolution = async () => {
    resolutionReads += 1;
    throw new Error('order resolution should not be read for link opening');
  };
  const s = setup({
    repository,
    orderLinks: async (_owner, codes) => {
      linkReads += 1;
      return {
        [codes[0]!]: `https://shop.example.com/customer/orders/open#token=${'t'.repeat(43)}`,
      };
    },
  });
  await s.bot.handleUpdate(callback('orderopen:SSOPENONCE'));
  assert.equal(resolutionReads, 0);
  assert.equal(linkReads, 1);
  assert.match(s.texts().at(-1)!, /SSOPENONCE/);
});

test('protected recovery callbacks never edit or delete the worker notification', async () => {
  const repository = Object.create(repo) as typeof repo;
  repository.orderResolution = async (_owner, code) => ({
    publicCode: code,
    title: 'Sản phẩm',
    amountVnd: 25000,
    canCancel: false,
    canceledAt: null,
    paymentState: 'PAID',
    purchaseState: 'RECONCILING',
    fulfillmentState: 'NOT_READY',
    resolutionState: 'RECONCILING',
    refundStatus: null,
    refundConsiderationAmountVnd: null,
    canRequestRefund: false,
  });
  const s = setup({ repository });
  await s.bot.handleUpdate(callback('notice:ordercheck:SSPROTECTED'));
  assert.equal(s.calls.filter((call) => call.method === 'editMessageText').length, 0);
  assert.equal(s.calls.filter((call) => call.method === 'deleteMessage').length, 0);
  assert.equal(s.calls.filter((call) => call.method === 'sendMessage').length, 1);
  assert.match(s.texts().at(-1)!, /SSPROTECTED/);
});

test('ordinary text outside quantity entry is ignored and unavailable payment has no dead button', async () => {
  const s = setup();
  await s.bot.handleUpdate(textMessage('xin chào'));
  assert.equal(s.texts().length, 0);
  const draft = {
    token: 't'.repeat(24),
    productToken: 'pAAAAAAAAAAAAAAAAAA',
    revision: 1,
    stage: 'CONFIRM' as const,
    quantity: 1,
    unitPriceVnd: 25000,
    stock: 8,
    version: 1,
  };
  const preview = {
    productId: draft.productToken,
    title: 'Gói đã duyệt',
    quantity: 1,
    unitPriceVnd: 25000,
    totalVnd: 25000,
    paymentEnabled: false as const,
  };
  const screen = ui.confirmation(preview, draft, false);
  assert.doesNotMatch(JSON.stringify(screen.keyboard), /:pay/);
  assert.match(screen.text, /Thanh toán tạm thời chưa sẵn sàng/);
});

test('all presets create only confirmations and server totals, with two buttons per row', async () => {
  await approved();
  const p = (await repo.products(null, 1)).items[0]!;
  const s = setup();
  for (const q of [1, 2, 3, 4, 5]) {
    await s.bot.handleUpdate(callback(`qty:${p.id}`));
    const screen = s.calls.filter((c) => c.method === 'sendMessage').at(-1)!;
    const markup = screen.payload.reply_markup as {
      inline_keyboard: { callback_data?: string }[][];
    };
    assert.ok(markup.inline_keyboard.every((row) => row.length <= 2));
    assert.ok(
      markup.inline_keyboard.flat().every((b) => Buffer.byteLength(b.callback_data ?? '') <= 64),
    );
    await draftAction(s, String(q));
    assert.match(s.texts().at(-1)!, new RegExp(`Số lượng: ${q}`));
    assert.ok(
      s
        .texts()
        .at(-1)!
        .includes(ui.vnd(25000 * q)),
    );
  }
  assert.equal((await db.pool.query('SELECT count(*)::int n FROM orders')).rows[0].n, 0);
});

test('custom quantity survives restart, validates strict integers, and isolates concurrent users', async () => {
  await approved();
  const p = (await repo.products(null, 1)).items[0]!;
  const first = setup();
  await first.bot.handleUpdate(callback(`qty:${p.id}`));
  await draftAction(first, 'custom');
  const restarted = setup();
  for (const value of [
    '0',
    '-1',
    '1.2',
    '1e1',
    '0x10',
    'abc',
    '99999999999999999999',
    '101',
    '9',
  ]) {
    await restarted.bot.handleUpdate(textMessage(value));
    assert.equal((await repo.drafts.current('101', '101'))!.stage, 'CUSTOM');
  }
  await restarted.bot.handleUpdate(callback(`qty:${p.id}`, 202));
  await draftAction(restarted, 'custom', 202);
  await Promise.all([
    restarted.bot.handleUpdate(textMessage('6', 101)),
    restarted.bot.handleUpdate(textMessage('7', 202)),
  ]);
  assert.equal((await repo.drafts.current('101', '101'))!.quantity, 6);
  assert.equal((await repo.drafts.current('202', '202'))!.quantity, 7);
});

test('stale/foreign buttons, expiry, command interruption and back cannot revive drafts', async () => {
  await approved(2);
  const [p, other] = (await repo.products(null, 1)).items;
  const s = setup();
  await s.bot.handleUpdate(callback(`qty:${p!.id}`));
  const old = (await repo.drafts.current('101', '101'))!;
  const beforeForeign = s.texts().length;
  await s.bot.handleUpdate(callback(`q:${old.token}:${old.revision}:1`, 202));
  assert.equal(s.texts().length, beforeForeign);
  await s.bot.handleUpdate(callback(`qty:${other!.id}`));
  await s.bot.handleUpdate(callback(`q:${old.token}:${old.revision}:1`));
  assert.equal((await repo.drafts.current('101', '101'))!.productToken, other!.id);
  await draftAction(s, 'custom');
  await s.bot.handleUpdate(command('/menu'));
  assert.equal(await repo.drafts.current('101', '101'), null);
  await s.bot.handleUpdate(callback(`qty:${p!.id}`));
  await draftAction(s, 'custom');
  await db.pool.query("UPDATE bot_quantity_drafts SET expires_at=now()-interval '1 second'");
  await s.bot.handleUpdate(textMessage('2'));
  assert.match(s.texts().at(-1)!, /hết hạn|đã cũ/);
  await s.bot.handleUpdate(callback(`qty:${p!.id}`));
  await s.bot.handleUpdate(callback(`detail:${p!.id}`));
  assert.equal(await repo.drafts.current('101', '101'), null);
});

test('price/stock changes require a new confirmation and rapid selection has one winner', async () => {
  await approved();
  const p = (await repo.products(null, 1)).items[0]!;
  const s = setup();
  await s.bot.handleUpdate(callback(`qty:${p.id}`));
  const d = (await repo.drafts.current('101', '101'))!;
  await Promise.all(
    [1, 2].map((q) => s.bot.handleUpdate(callback(`q:${d.token}:${d.revision}:${q}`))),
  );
  const chosen = (await repo.drafts.current('101', '101'))!;
  assert.equal(chosen.revision, d.revision + 1);
  await db.pool.query('UPDATE store_products SET sale_price_vnd=30000');
  await draftAction(s, 'pay');
  assert.match(s.texts().at(-1)!, /thay đổi/);
  assert.equal((await repo.drafts.current('101', '101'))!.unitPriceVnd, 30000);
  await db.pool.query('UPDATE supplier_products SET stock_qty=7');
  await draftAction(s, 'pay');
  assert.match(s.texts().at(-1)!, /thay đổi/);
  await db.pool.query("UPDATE supplier_products SET stock_qty=0,stock_status='OUT_OF_STOCK'");
  await draftAction(s, 'pay');
  assert.match(s.texts().at(-1)!, /không còn sẵn sàng/);
  assert.equal((await db.pool.query('SELECT count(*)::int n FROM orders')).rows[0].n, 0);
});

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
test('real-token polling requires a real repository and consumer lock', async () => {
  const a = setup({ pollingEnabled: true });
  await assert.rejects(a.startPolling, /repository and consumer lock/);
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
  await assert.rejects(s.startPolling, /TELEGRAM_WEBHOOK_CONFLICT/);
  assert.equal(released, true);
  assert.equal(s.calls.length, 0);
});
test('PostgreSQL consumer lock rejects second local process and can be reacquired after release', async () => {
  const release = await pollingLock(db.pool, 'test-lock-token');
  try {
    await assert.rejects(
      pollingLock(db.pool, 'test-lock-token'),
      /TELEGRAM_CONSUMER_ALREADY_RUNNING/,
    );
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
  const startMarkup = s.calls[0]!.payload.reply_markup as {
    keyboard: Array<Array<{ text: string }>>;
    resize_keyboard: boolean;
    is_persistent: boolean;
    one_time_keyboard: boolean;
  };
  assert.deepEqual(
    startMarkup.keyboard.flat().map((button) => button.text),
    ui.replyKeyboardRoutes().map((entry) => entry.label),
  );
  assert.equal(startMarkup.resize_keyboard, true);
  assert.equal(startMarkup.is_persistent, true);
  assert.equal(startMarkup.one_time_keyboard, false);
  assert.match(s.texts()[4]!, /không thanh toán lại/);
  assert.match(s.texts()[5]!, /chưa có đơn hàng/);
  assert.equal((await db.pool.query('SELECT count(*)::int AS n FROM customers')).rows[0].n, 1);
});
test('persistent reply keyboard dispatches only exact verified routes and survives /start payloads', async () => {
  await approved();
  const s = setup();
  await s.bot.handleUpdate(command('/start referral_demo'));
  const first = s.calls.find((call) => call.method === 'sendMessage')!;
  const markup = first.payload.reply_markup as {
    keyboard: Array<Array<{ text: string }>>;
    is_persistent: boolean;
    resize_keyboard: boolean;
    one_time_keyboard: boolean;
    input_field_placeholder?: string;
  };
  assert.equal(markup.is_persistent, true);
  assert.equal(markup.resize_keyboard, true);
  assert.equal(markup.one_time_keyboard, false);
  assert.ok(markup.input_field_placeholder);
  assert.deepEqual(
    markup.keyboard.map((row) => row.length),
    [2, 2, 2],
  );
  assert.deepEqual(
    ui.replyKeyboard(['A', 'B', 'C', 'D', 'E']).keyboard.map((row) => row.length),
    [2, 2, 1],
  );
  for (const entry of ui.replyKeyboardRoutes())
    assert.equal(ui.replyKeyboardRoute(entry.label), entry.route);
  assert.equal(ui.replyKeyboardRoute('Sản phẩm'), undefined);

  const labels = ui.replyKeyboardRoutes().map((entry) => entry.label);
  await s.bot.handleUpdate(textMessage(labels[0]!));
  assert.match(s.texts().at(-1)!, /Danh mục/);
  await s.bot.handleUpdate(textMessage(labels[1]!));
  assert.match(s.texts().at(-1)!, /chưa có đơn hàng/);
  await s.bot.handleUpdate(textMessage(labels[2]!));
  assert.match(s.texts().at(-1)!, /Hỗ trợ/);
  await s.bot.handleUpdate(textMessage(labels[3]!));
  assert.match(s.texts().at(-1)!, /Hướng dẫn/);
  await s.bot.handleUpdate(textMessage(labels[4]!));
  assert.match(s.texts().at(-1)!, /Điều khoản/);
  await s.bot.handleUpdate(textMessage(labels[5]!));
  const restored = s.calls.filter((call) => call.method === 'sendMessage').at(-1)!;
  assert.ok('inline_keyboard' in (restored.payload.reply_markup as object));
  assert.equal(
    s.calls.filter(
      (c) => c.method === 'sendMessage' && 'keyboard' in (c.payload.reply_markup as object),
    ).length,
    1,
  );
  assert.equal(s.calls.filter((call) => call.method === 'answerCallbackQuery').length, 0);
});
test('empty/unpublished catalog has a helpful screen and never lists supplier items', async () => {
  const ids = await approved();
  await db.pool.query('UPDATE store_products SET sellable=false WHERE id=$1', [ids[0]]);
  const s = setup();
  await s.bot.handleUpdate(command('/products'));
  assert.match(s.texts()[0]!, /chưa có sản phẩm được mở bán/);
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
    `qty:${p.id}`,
    `detail:${p.id}`,
    `list:${c.id}:1`,
    'cats:1',
    'home',
  ])
    await s.bot.handleUpdate(callback(data));
  assert.match(s.texts()[0]!, /Danh mục/);
  assert.match(s.texts()[2]!, /25\.000/);
  assert.match(s.texts()[3]!, /Chọn số lượng/);
  assert.equal(s.calls.filter((c) => c.method === 'answerCallbackQuery').length, 7);
  assert.equal(s.calls.filter((c) => c.method === 'editMessageText').length, 0);
  assert.equal(s.calls.filter((c) => c.method === 'sendMessage').length, 8);
  assert.equal(
    s.calls.filter(
      (c) =>
        c.method === 'sendMessage' &&
        c.payload.reply_markup &&
        'keyboard' in (c.payload.reply_markup as object),
    ).length,
    1,
  );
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
    const markup = s.calls.find((c) => c.method === 'sendMessage')!.payload.reply_markup as {
      inline_keyboard: { callback_data?: string }[][];
    };
    for (const button of markup.inline_keyboard.flat())
      if (button.callback_data?.startsWith('detail:')) ids.push(button.callback_data);
    for (const button of markup.inline_keyboard.flat())
      if (button.callback_data) assert.ok(Buffer.byteLength(button.callback_data) <= 64);
  }
  assert.equal(new Set(ids).size, 8);
  assert.equal(ids.length, 8);
  const categories = Array.from({ length: 48 }, (_, i) => ({
    id: 'c' + String(i).padStart(18, 'A'),
    name: `Danh mục ${i}`,
    productCount: 1,
  }));
  const categoryCallbacks: string[] = [];
  for (const page of [1, 2]) {
    const screen = ui.categories(categories, page);
    assert.match(screen.text, new RegExp(`${page}/2`));
    const categoryRows = screen.keyboard.inline_keyboard.filter((row) =>
      row.some((button) => 'callback_data' in button && button.callback_data.startsWith('list:c')),
    );
    assert.deepEqual(
      categoryRows.map((row) => row.length),
      page === 1 ? [...Array<number>(11).fill(4), 1] : [3],
    );
    categoryCallbacks.push(
      ...categoryRows.flatMap((row) =>
        row.flatMap((button) => ('callback_data' in button ? [button.callback_data] : [])),
      ),
    );
    assert.match(JSON.stringify(screen.keyboard), /Tất cả sản phẩm/);
    assert.match(JSON.stringify(screen.keyboard), /Menu chính/);
    if (page === 1) {
      assert.doesNotMatch(JSON.stringify(screen.keyboard), /Trang trước/);
      assert.match(JSON.stringify(screen.keyboard), /Trang sau/);
    } else {
      assert.match(JSON.stringify(screen.keyboard), /Trang trước/);
      assert.doesNotMatch(JSON.stringify(screen.keyboard), /Trang sau/);
    }
    for (const row of screen.keyboard.inline_keyboard) {
      assert.ok(row.length > 0 && row.length <= 4);
      for (const button of row)
        if ('callback_data' in button)
          assert.ok(Buffer.byteLength(button.callback_data, 'utf8') <= 64);
    }
  }
  assert.deepEqual(
    categoryCallbacks,
    categories.map((category) => `list:${category.id}:1`),
  );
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
    const detail = s.calls.filter((c) => c.method === 'sendMessage').at(-2)!;
    assert.doesNotMatch(buttons(detail), /preview:/);
    assert.match(s.texts().at(-1)!, /không còn sẵn sàng/);
  }
  assert.match(s.texts()[0]!, /Đang cập nhật/);
  assert.match(s.texts()[2]!, /Tạm hết hàng/);
  assert.match(s.texts()[6]!, /Chưa có giá bán/);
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
test('P10 /orders and callback use verified sender for links; stale callback cannot override owner', async () => {
  await repo.ensureCustomer('101');
  await db.pool.query(
    "INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd,owner_telegram_snapshot) SELECT 'SSP10BOT',id,1,25000,'101' FROM customers WHERE telegram_user_id='101'",
  );
  let issued = 0;
  const s = setup({
    orderLinks: async (owner, codes) => {
      issued++;
      assert.equal(owner, '101');
      assert.deepEqual(codes, ['SSP10BOT']);
      return { SSP10BOT: `https://shop.example.com/customer/orders/open#token=${'a'.repeat(43)}` };
    },
  });
  await s.bot.handleUpdate(command('/orders', 101));
  await s.bot.handleUpdate(callback('orders', 101));
  await s.bot.handleUpdate(callback('orders:202', 101));
  assert.equal(issued, 2);
  const messages = s.calls.filter((c) => ['sendMessage', 'editMessageText'].includes(c.method));
  for (const message of messages.slice(0, 2)) {
    assert.match(String(message.payload.text), /Mở đơn/);
    assert.equal((message.payload.entities as unknown[]).length, 2);
    assert.equal(message.payload.parse_mode, undefined);
    assert.deepEqual(message.payload.link_preview_options, { is_disabled: true });
  }
  const unavailable = setup({
    orderLinks: async () => {
      throw new Error('PRIVATE_TOKEN_MUST_NOT_LOG');
    },
  });
  await unavailable.bot.handleUpdate(command('/orders', 101));
  assert.match(unavailable.texts()[0]!, /SSP10BOT/);
  assert.match(unavailable.texts()[0]!, /Chưa mở được trang chi tiết đơn/);
});
test('orders uses one sentinel read to determine pagination', async () => {
  await repo.ensureCustomer('101');
  await db.pool.query(
    "INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd) SELECT 'SENTINEL-ORDER',id,1,25000 FROM customers WHERE telegram_user_id='101'",
  );
  let reads = 0;
  const repository = new Proxy(repo, {
    get(target, property, receiver) {
      if (property === 'ordersWindow')
        return async (...args: Parameters<CustomerRepository['ordersWindow']>) => {
          reads++;
          return target.ordersWindow(...args);
        };
      return Reflect.get(target, property, receiver);
    },
  });
  const s = setup({ repository });
  await s.bot.handleUpdate(command('/orders', 101));
  assert.equal(reads, 1);
  assert.match(s.texts()[0]!, /SENTINEL-ORDER/);
});
test('P10 Telegram URL rejection preserves order list with copyable links, without leaking raw errors', async () => {
  await repo.ensureCustomer('101');
  await db.pool.query(
    "INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd,owner_telegram_snapshot) SELECT 'SSP10LOCAL',id,1,25000,'101' FROM customers WHERE telegram_user_id='101'",
  );
  const s = setup({
    orderLinks: async () => ({
      SSP10LOCAL: `http://localhost:3000/customer/orders/open#token=${'a'.repeat(43)}`,
    }),
  });
  s.rejectTextLinks();
  await s.bot.handleUpdate(command('/donhang'));
  const messages = s.calls.filter((c) => c.method === 'sendMessage');
  assert.equal(messages.length, 2);
  assert.match(String(messages[1]!.payload.text), /SSP10LOCAL/);
  assert.match(String(messages[1]!.payload.text), /Sao chép link/);
  assert.ok(
    (messages[1]!.payload.entities as Array<{ type: string }>).every((e) => e.type === 'code'),
  );
  const fallbackButtons = (
    messages[1]!.payload.reply_markup as {
      inline_keyboard: Array<Array<{ url?: string; copy_text?: { text: string } }>>;
    }
  ).inline_keyboard.flat();
  assert.ok(fallbackButtons.every((button) => !button.url));
  assert.deepEqual(
    fallbackButtons.flatMap((button) => (button.copy_text ? [button.copy_text.text] : [])),
    [`http://localhost:3000/customer/orders/open#token=${'a'.repeat(43)}`],
  );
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
  await s.bot.handleUpdate(callback('support'));
  assert.equal(s.texts().length, 1);
  assert.equal(s.calls.filter((c) => c.method === 'answerCallbackQuery').length, 1);
});
test('navigation never edits old messages even when Telegram would reject editing', async () => {
  const s = setup();
  s.setEditError(error400('Bad Request: message is not modified'));
  await s.bot.handleUpdate(callback('support'));
  assert.equal(s.calls.filter((c) => c.method === 'sendMessage').length, 1);
  s.setEditError(error400("Bad Request: message can't be edited"));
  await s.bot.handleUpdate(callback('support'));
  assert.equal(s.calls.filter((c) => c.method === 'sendMessage').length, 2);
  assert.equal(s.calls.filter((c) => c.method === 'editMessageText').length, 0);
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
  const logs: string[] = [];
  const originalInfo = console.info;
  const originalError = console.error;
  console.info = (value: string) => logs.push(value);
  console.error = (value: string) => logs.push(value);
  try {
    await s.bot.handleUpdate(command('/start'));
    assert.match(s.texts()[0]!, /Chưa tải được thông tin/);
    assert.doesNotMatch(JSON.stringify(s.calls), /PRIVATE_TOKEN_SQL/);
    const events = logs.map((line) => JSON.parse(line));
    const failure = events.find((event) => event.code === 'UPDATE_FAILED');
    const summary = events.find((event) => event.event === 'update.completed');
    const received = events.find((event) => event.event === 'update.received');
    const dbPhase = events.find((event) => event.event === 'db.repository');
    const sendPhase = events.find((event) => event.event === 'telegram.send');
    assert.equal(received.correlationId, summary.correlationId);
    assert.equal(summary.correlationId, failure.correlationId);
    assert.equal(dbPhase.correlationId, summary.correlationId);
    assert.equal(sendPhase.correlationId, summary.correlationId);
    assert.ok(Number.isFinite(dbPhase.durationMs));
    assert.ok(Number.isFinite(sendPhase.durationMs));
    assert.equal(summary.outcome, 'handler_error');
    assert.ok(Number.isFinite(summary.durationMs));
    assert.doesNotMatch(logs.join('\n'), /PRIVATE_TOKEN_SQL|updateId|first_name|username/);
  } finally {
    console.info = originalInfo;
    console.error = originalError;
  }
});
test('concurrent callbacks keep phase correlation separate and ACK before slow catalog reads', async () => {
  await approved();
  const slowRepository = new Proxy(repo, {
    get(target, property, receiver) {
      if (property === 'categories')
        return async () => {
          await new Promise((resolve) => setTimeout(resolve, 20));
          return target.categories();
        };
      const value = Reflect.get(target, property, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  const s = setup({ repository: slowRepository });
  const logs: string[] = [];
  const originalInfo = console.info;
  console.info = (line: string) => logs.push(line);
  try {
    await Promise.all([
      s.bot.handleUpdate(callback('cats:1', 101)),
      s.bot.handleUpdate(callback('cats:1', 202)),
    ]);
    const events = logs.map((line) => JSON.parse(line));
    const received = events.filter((event) => event.event === 'update.received');
    assert.equal(received.length, 2);
    assert.notEqual(received[0].correlationId, received[1].correlationId);
    for (const start of received) {
      const phases = events.filter((event) => event.correlationId === start.correlationId);
      const ack = phases.findIndex((event) => event.event === 'telegram.ack');
      const read = phases.findIndex((event) => event.event === 'db.repository');
      assert.ok(ack >= 0 && read > ack);
      const catalog = phases.find((event) => event.method === 'categories');
      assert.equal(catalog.outcome, 'succeeded');
      assert.ok(catalog.durationMs >= 15);
      assert.ok(phases.some((event) => event.event === 'telegram.send'));
      assert.equal(phases.at(-1).event, 'update.completed');
    }
    assert.doesNotMatch(
      logs.join('\n'),
      /PRIVATE_SOURCE|PRIVATE_DESCRIPTION|first_name|username|chat_instance/,
    );
  } finally {
    console.info = originalInfo;
  }
});
test('P14 trusts sender profiles, refreshes changed metadata and ignores group identities', async () => {
  let writes = 0;
  const s = setup({
    repository: {
      ensureCustomer: async (id, profile) => {
        writes++;
        await repo.ensureCustomer(id, profile);
      },
      claimUpdate: (id, hash) => repo.claimUpdate(id, hash),
      categories: () => repo.categories(),
      products: (id, page) => repo.products(id, page),
      product: (id) => repo.product(id),
      orders: (id, page, size) => repo.orders(id, page, size),
    },
  });
  const first = command('/start', 140101);
  if (!first.message?.from) throw new Error('TEST_UPDATE_REQUIRED');
  first.message.from = {
    id: 140101,
    is_bot: false,
    first_name: 'An',
    last_name: 'Nguyễn',
    username: 'an_test',
  };
  // A different chat ID must never become customer ownership, even in an isolated update.
  first.message.chat.id = 140999;
  await s.bot.handleUpdate(first);
  const repeat = structuredClone(first);
  repeat.update_id = ++sequence;
  await s.bot.handleUpdate(repeat);
  assert.equal(writes, 1);
  const changed = structuredClone(first);
  changed.update_id = ++sequence;
  changed.message!.from!.username = 'an_changed';
  await s.bot.handleUpdate(changed);
  assert.equal(writes, 2);
  const removed = command('/orders', 140101);
  await s.bot.handleUpdate(removed);
  const row = (await db.pool.query("SELECT * FROM customers WHERE telegram_user_id='140101'"))
    .rows[0];
  assert.equal(row.telegram_first_name, 'Test');
  assert.equal(row.telegram_last_name, null);
  assert.equal(row.telegram_username, null);
  await s.bot.handleUpdate(command('/start', 140202, true));
  const ids = (await db.pool.query('SELECT telegram_user_id FROM customers')).rows.map(
    (r) => r.telegram_user_id,
  );
  assert.deepEqual(ids, ['140101']);
  assert.doesNotMatch(JSON.stringify(s.calls), /an_test|an_changed|Nguyễn/);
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
test('quantity checkout -> exact total in TEST QR -> double buy -> owner-check -> captured status', async () => {
  await approved();
  const p = (await repo.products(null, 1)).items[0]!;
  const provider = new SyntheticQrProvider();
  let creates = 0;
  const create = provider.create.bind(provider);
  provider.create = async (input) => {
    creates++;
    assert.equal(input.amount, 75000);
    return create(input);
  };
  const payments = new PaymentEngine(db.pool, provider, {
    enabled: true,
    testMode: true,
    botTestMode: true,
    testUserIds: ['101', '202'],
    liveEnabled: false,
    customer: { callbackSecret: 'test-only-secret-at-least-32-characters', maxAgeSeconds: 60 },
  });
  const s = setup({ payments, testMode: true, testUserIds: ['101', '202'] });
  await s.bot.handleUpdate(command('/start'));
  await s.bot.handleUpdate(callback('cats:1'));
  await s.bot.handleUpdate(callback('list:all:1'));
  await s.bot.handleUpdate(callback(`detail:${p.id}`));
  const detail = s.calls.filter((c) => c.method === 'sendMessage').at(-1)!;
  assert.equal((detail.payload.entities as { type: string }[])[0]!.type, 'blockquote');
  await s.bot.handleUpdate(callback(`qty:${p.id}`));
  const draft = (await repo.drafts.current('101', '101'))!;
  await s.bot.handleUpdate(callback(`q:${draft.token}:${draft.revision}:3`));
  const confirmed = (await repo.drafts.current('101', '101'))!;
  const buy = `q:${confirmed.token}:${confirmed.revision}:pay`;
  await s.bot.handleUpdate(callback(buy));
  await s.bot.handleUpdate(callback(buy));
  const photos = s.calls.filter((c) => c.method === 'sendPhoto');
  assert.equal(photos.length, 1);
  assert.match(String(photos[0]!.payload.caption), /TEST — KHÔNG CHUYỂN KHOẢN/);
  assert.match(String(photos[0]!.payload.caption), /Đơn giá: 25\.000/);
  assert.match(String(photos[0]!.payload.caption), /Số lượng: 3/);
  assert.match(String(photos[0]!.payload.caption), /Tổng tiền: 75\.000/);
  assert.equal(creates, 1);
  assert.equal((await db.pool.query('SELECT count(*)::int AS n FROM orders')).rows[0]!.n, 1);
  const payment = (await payments.list()).items[0]!;
  const paymentToken = String(
    (
      await db.pool.query('SELECT callback_token FROM payment_intents WHERE order_id=$1', [
        payment.orderId,
      ])
    ).rows[0]!.callback_token,
  );
  assert.equal(payment.quantity, 3);
  assert.equal(payment.amountVnd, 75000);
  assert.match((await payments.qr(paymentToken, '101'))!, /\|75000$/);
  const before = s.calls.length;
  await s.bot.handleUpdate(callback(`paycheck:${paymentToken}`, 202));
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
  await s.bot.handleUpdate(callback(`paycheck:${paymentToken}`));
  assert.match(s.texts().at(-1)!, /Đã thanh toán, đang chờ xử lý/);
  assert.doesNotMatch(
    JSON.stringify(s.calls.map((c) => ({ ...c, payload: { ...c.payload, photo: undefined } }))),
    /PRIVATE_SOURCE|PRIVATE_DESCRIPTION|supplierCostVnd|payos_order_code/,
  );
  const qrId = Number(latestMessage.get(101));
  const beforeProducts = s.calls.length;
  await s.bot.handleUpdate(textMessage('🛍 Sản phẩm'));
  assert.match(s.texts().at(-1)!, /Danh mục/);
  assert.ok(Number(latestMessage.get(101)) > qrId);
  assert.equal(
    s.calls.slice(beforeProducts).filter((c) => c.method.startsWith('editMessage')).length,
    0,
  );
  assert.equal(
    s.calls.filter((c) => c.method === 'deleteMessage' && c.payload.message_id === qrId).length,
    0,
  );
});

test('checkout/QR phases retain correlation and failed photo timing without leaking payment data', async () => {
  await approved();
  const product = (await repo.products(null, 1)).items[0]!;
  const provider = new SyntheticQrProvider();
  let creates = 0;
  const create = provider.create.bind(provider);
  provider.create = async (input) => {
    creates++;
    return create(input);
  };
  const payments = new PaymentEngine(db.pool, provider, {
    enabled: true,
    testMode: true,
    botTestMode: true,
    testUserIds: ['101'],
    liveEnabled: false,
    customer: { callbackSecret: 'test-only-secret-at-least-32-characters', maxAgeSeconds: 60 },
  });
  const s = setup({ payments, testMode: true, testUserIds: ['101'] });
  await s.bot.handleUpdate(callback(`qty:${product.id}`));
  await draftAction(s, '1');
  const draft = (await repo.drafts.current('101', '101'))!;
  const logs: string[] = [];
  const originalInfo = console.info;
  console.info = (line: string) => logs.push(line);
  try {
    s.failNextPhoto();
    await s.bot.handleUpdate(callback(`q:${draft.token}:${draft.revision}:pay`));
    const payment = (await payments.list()).items[0]!;
    const paymentToken = String(
      (
        await db.pool.query('SELECT callback_token FROM payment_intents WHERE order_id=$1', [
          payment.orderId,
        ])
      ).rows[0]!.callback_token,
    );
    await s.bot.handleUpdate(callback(`payqr:${paymentToken}`));
    await s.bot.handleUpdate(callback(`paycheck:${paymentToken}`));
    await s.bot.handleUpdate(callback(`paycancel:${paymentToken}`));
    const events = logs.map((line) => JSON.parse(line));
    const starts = events.filter((event) => event.event === 'update.received');
    assert.equal(starts.length, 4);
    const groups = starts.map((start) =>
      events.filter((event) => event.correlationId === start.correlationId),
    );
    for (const phases of groups) {
      assert.equal(phases.at(-1).event, 'update.completed');
      assert.ok(phases.at(-1).dbQueryCount > 0);
      assert.ok(phases.at(-1).dbAcquireCount > 0);
      assert.ok(phases.at(-1).dbQueryTotalMs >= 0);
      for (const phase of phases.filter((event) => event.event !== 'update.received'))
        assert.ok(Number.isFinite(phase.durationMs) && phase.durationMs >= 0);
    }
    assert.ok(groups[0]!.some((event) => event.event === 'payment.checkout'));
    for (const phases of groups.slice(0, 2)) {
      assert.ok(phases.some((event) => event.event === 'payment.qr'));
      assert.ok(phases.some((event) => event.event === 'payment.qr_render'));
    }
    assert.deepEqual(
      groups[0]!
        .filter((event) => event.event === 'telegram.payment_send')
        .map((event) => event.outcome),
      ['failed', 'succeeded'],
    );
    assert.ok(
      groups[1]!.some(
        (event) => event.event === 'telegram.payment_send' && event.outcome === 'succeeded',
      ),
    );
    assert.ok(groups[2]!.some((event) => event.event === 'payment.check'));
    assert.ok(groups[3]!.some((event) => event.event === 'payment.status'));
    for (const phases of groups.slice(2))
      assert.ok(!phases.some((event) => event.event === 'payment.qr'));
    assert.equal(creates, 1);
    assert.equal(s.calls.filter((call) => call.method === 'sendPhoto').length, 2);
    assert.ok(s.texts().some((text) => text.includes('Chưa xác nhận được việc gửi ảnh QR')));
    const serialized = logs.join('\n');
    for (const secret of [paymentToken, payment.publicCode, draft.token, product.id])
      assert.ok(!serialized.includes(secret));
    assert.doesNotMatch(
      serialized,
      /PRIVATE_SOURCE|PRIVATE_DESCRIPTION|TEST_ONLY|ISOLATED_PHOTO_TIMEOUT|LOCAL_TEST_ONLY|first_name|username/,
    );
  } finally {
    console.info = originalInfo;
  }
});

test('LIVE adapter fixture: quantity → signed intent → photo retry → verified receipt → notification (no external I/O)', async () => {
  await approved();
  await db.pool.query('UPDATE supplier_products SET cost_price_vnd=1000,stock_qty=20');
  await db.pool.query('UPDATE store_products SET sale_price_vnd=10000');
  const requests: CreateQrRequest[] = [];
  const canceled = new Set<number>();
  let collisionCode: number | undefined;
  let remotePaid = false;
  let gets = 0;
  const sdk = liveSdk({
    clientId: 'isolated-client',
    apiKey: 'isolated-api',
    checksumKey: 'isolated-signature',
    baseURL: 'https://provider.example',
    fetchImpl: async (url, init) => {
      let data: Record<string, unknown>;
      if (String(url).endsWith('/payment-requests')) {
        const request = JSON.parse(String(init?.body)) as CreateQrRequest;
        requests.push(request);
        if (request.amount === 50000 && collisionCode === undefined) {
          collisionCode = request.orderCode;
          return new Response(JSON.stringify({ code: '231', desc: 'Historical collision' }));
        }
        data = {
          ...request,
          currency: 'VND',
          status: 'PENDING',
          paymentLinkId: `fixture-${request.orderCode}`,
          checkoutUrl: `https://provider.example/${request.orderCode}`,
          qrCode: `ISOLATED_QR_FIXTURE|${request.orderCode}|${request.amount}|${request.description}`,
        };
      } else {
        gets++;
        const orderCode = Number(String(url).match(/payment-requests\/(\d+)/)?.[1]);
        const request = requests.find((r) => r.orderCode === orderCode)!;
        assert.ok(request, 'unexpected provider access');
        if (String(url).endsWith('/cancel')) canceled.add(orderCode);
        data = {
          id: `fixture-${orderCode}`,
          orderCode,
          amount: request.amount,
          amountPaid: remotePaid ? request.amount : 0,
          amountRemaining: remotePaid ? 0 : request.amount,
          status: remotePaid ? 'PAID' : canceled.has(orderCode) ? 'CANCELLED' : 'PENDING',
          transactions: remotePaid
            ? [{ reference: 'isolated-bank-ref', amount: request.amount }]
            : [],
        };
        if (orderCode === collisionCode)
          Object.assign(data, {
            status: 'EXPIRED',
            amountPaid: 0,
            transactions: [],
            createdAt: new Date(Date.now() - 172800000).toISOString(),
            description: 'SS0000000000000000',
          });
      }
      return new Response(
        JSON.stringify({
          code: '00',
          desc: 'fixture',
          data,
          signature: await sdk.crypto.createSignatureFromObj(data, sdk.checksumKey),
        }),
      );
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
      returnUrl: 'https://shop.example/return',
      cancelUrl: 'https://shop.example/cancel',
      customer: {
        callbackSecret: 'test-only-secret-at-least-32-characters',
        maxAgeSeconds: 60,
        quantityMax: 10,
      },
    },
  );
  const s = setup({ payments });
  const product = (await repo.products(null, 1)).items[0]!;
  for (const quantity of [1, 2, 3, 5, 10]) {
    const owner = 1000 + quantity;
    await s.bot.handleUpdate(callback(`qty:${product.id}`, owner));
    await draftAction(s, 'custom', owner);
    await s.bot.handleUpdate(textMessage(String(quantity), owner));
    const draft = (await repo.drafts.current(String(owner), String(owner)))!;
    const buy = `q:${draft.token}:${draft.revision}:pay`;
    if (quantity === 3) s.failNextPhoto();
    await Promise.all(Array.from({ length: 12 }, () => s.bot.handleUpdate(callback(buy, owner))));
    const row = (
      await db.pool.query(
        'SELECT i.*,o.public_code,o.total_snapshot_vnd,o.sale_price_snapshot_vnd,o.quantity,o.payment_expires_at,p.amount_vnd,p.payos_payment_link_id FROM payment_intents i JOIN orders o ON o.id=i.order_id JOIN payments p ON p.id=i.payment_id WHERE o.owner_telegram_snapshot=$1 ORDER BY i.attempt_no DESC LIMIT 1',
        [String(owner)],
      )
    ).rows[0]!;
    const request = requests.find((r) => r.orderCode === Number(row.order_code))!;
    assert.equal(request.amount, 10000 * quantity);
    assert.equal(request.description, row.public_code);
    assert.equal(request.expiredAt, Math.floor(new Date(row.payment_expires_at).getTime() / 1000));
    assert.equal(Number(row.amount_vnd), Number(row.total_snapshot_vnd));
    assert.equal(row.quantity, quantity);
    assert.equal(row.payos_payment_link_id, `fixture-${request.orderCode}`);
    assert.equal(requests.length, [1, 2, 3, 5, 6][[1, 2, 3, 5, 10].indexOf(quantity)]);
    if (quantity === 5) {
      assert.equal(row.attempt_no, 2);
      assert.notEqual(Number(row.order_code), collisionCode);
      assert.ok(
        s.calls.some(
          (c) => c.method === 'sendPhoto' && String(c.payload.caption).includes(row.public_code),
        ),
        'replacement checkout sends the new QR photo',
      );
      const beforeJobs = (await db.pool.query('SELECT count(*)::int n FROM worker_jobs')).rows[0]!
        .n;
      const oldData = {
        orderCode: collisionCode,
        amount: request.amount,
        description: 'SS0000000000000000',
        paymentLinkId: `fixture-${collisionCode}`,
        currency: 'VND',
        reference: 'old-bank-ref',
        accountNumber: 'ISOLATED',
        transactionDateTime: new Date().toISOString(),
        code: '00',
        desc: 'fixture',
      };
      await payments.webhook({
        code: '00',
        desc: 'fixture',
        data: oldData,
        signature: await sdk.crypto.createSignatureFromObj(oldData, sdk.checksumKey),
      });
      assert.equal((await payments.status(row.callback_token, String(owner))).status, 'PENDING');
      assert.equal(
        (await db.pool.query('SELECT count(*)::int n FROM worker_jobs')).rows[0]!.n,
        beforeJobs,
      );
      assert.equal(
        (
          await db.pool.query('SELECT result FROM payment_event_inbox WHERE order_code=$1', [
            collisionCode,
          ])
        ).rows[0]!.result,
        'SUPERSEDED_ATTEMPT',
      );
      assert.equal((await repo.orders(String(owner))).length, 1);
    }
    if (quantity === 3)
      await assert.rejects(
        payments.checkout(product.id, String(owner), 'different-quantity', 2),
        /ACTIVE_ORDER_DIFFERENT_QUANTITY/,
      );
    if (quantity === 3)
      assert.ok(s.texts().some((t) => t.includes('Chưa xác nhận được việc gửi ảnh QR')));
    const getsBefore = gets;
    await s.bot.handleUpdate(callback(`payqr:${row.callback_token}`, owner));
    assert.equal(gets, getsBefore, 'resend reads persisted QR without provider I/O');
    const photo = s.calls.filter((c) => c.method === 'sendPhoto').at(-1)!;
    const png = PNG.sync.read(
      Buffer.from((await (photo.payload.photo as InputFile).toRaw()) as Uint8Array),
    );
    const decode = jsQR as unknown as (
      data: Uint8ClampedArray,
      width: number,
      height: number,
    ) => { data: string } | null;
    assert.equal(
      decode(new Uint8ClampedArray(png.data), png.width, png.height)?.data,
      row.qr_payload,
    );
    assert.equal(
      row.qr_payload,
      `ISOLATED_QR_FIXTURE|${request.orderCode}|${request.amount}|${request.description}`,
    );
    assert.match(String(photo.payload.caption), new RegExp(`Số lượng: ${quantity}`));
    assert.ok(String(photo.payload.caption).includes(ui.vnd(request.amount)));
    assert.ok(
      String(photo.payload.caption).includes(`Nội dung chuyển khoản: ${request.description}`),
    );
    assert.match(String(photo.payload.caption), /Chờ thanh toán/);
    assert.doesNotMatch(String(photo.payload.caption), /PRIVATE|apiKey|supplier|TEST_ONLY/);
    const beforeForeign = s.calls.length;
    await s.bot.handleUpdate(callback(`payqr:${row.callback_token}`, 202));
    assert.equal(s.calls.slice(beforeForeign).filter((c) => c.method === 'sendPhoto').length, 0);
    if (quantity === 3) {
      remotePaid = true;
      await s.bot.handleUpdate(callback(`paycheck:${row.callback_token}`, owner));
      assert.equal((await payments.status(row.callback_token, String(owner))).status, 'PENDING');
      const data = {
        orderCode: request.orderCode,
        amount: request.amount,
        description: request.description,
        paymentLinkId: row.payos_payment_link_id,
        currency: 'VND',
        reference: 'isolated-bank-ref',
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
      await assert.rejects(
        payments.webhook({ ...receipt, signature: '0'.repeat(64) }),
        /INVALID_WEBHOOK_SIGNATURE/,
      );
      assert.equal((await payments.status(row.callback_token, String(owner))).status, 'PENDING');
      const profilesBeforeWebhook = (await db.pool.query('SELECT * FROM customers ORDER BY id'))
        .rows;
      const ownershipBeforeWebhook = (
        await db.pool.query('SELECT id,customer_id,owner_telegram_snapshot FROM orders ORDER BY id')
      ).rows;
      const customerOrdersBefore = (await repo.orders(String(owner))).map(
        (order) => order.publicCode,
      );
      await Promise.all(Array.from({ length: 12 }, () => payments.webhook(receipt)));
      assert.equal((await payments.status(row.callback_token, String(owner))).status, 'PAID');
      assert.deepEqual(
        (await db.pool.query('SELECT * FROM customers ORDER BY id')).rows,
        profilesBeforeWebhook,
      );
      assert.deepEqual(
        (
          await db.pool.query(
            'SELECT id,customer_id,owner_telegram_snapshot FROM orders ORDER BY id',
          )
        ).rows,
        ownershipBeforeWebhook,
      );
      assert.deepEqual(
        (await repo.orders(String(owner))).map((order) => order.publicCode),
        customerOrdersBefore,
      );
      assert.equal((await repo.orders(String(owner)))[0]?.state, 'PAID');
      const notices: string[] = [];
      const notify = async (user: string, view: Awaited<ReturnType<PaymentEngine['status']>>) => {
        notices.push(`${user}:${view.status}`);
        await s.bot.api.sendMessage(Number(user), paymentCaption(view), {
          reply_markup: paymentKeyboard(view),
        });
      };
      await payments.notifications(notify);
      await payments.notifications(notify);
      assert.equal(notices.filter((n) => n === `${owner}:PAID`).length, 1);
      assert.ok(
        s
          .texts()
          .some(
            (text) =>
              text.includes(row.public_code) && text.includes('Đã thanh toán, đang chờ xử lý'),
          ),
      );
      assert.equal(
        (await db.pool.query("SELECT count(*)::int n FROM worker_jobs WHERE kind='PURCHASE'"))
          .rows[0]!.n,
        1,
      );
      remotePaid = false;
    } else {
      await s.bot.handleUpdate(callback(`paycancel:${row.callback_token}`, owner));
      assert.equal((await payments.status(row.callback_token, String(owner))).status, 'PENDING');
      assert.match(s.texts().at(-1)!, /Bạn muốn hủy đơn chưa thanh toán/);
      await s.bot.handleUpdate(callback(`paycancelconfirm:${row.callback_token}`, owner));
      assert.equal((await payments.status(row.callback_token, String(owner))).status, 'CANCELED');
    }
    console.log(
      JSON.stringify({
        check: 'ISOLATED_BOT_QR_PIPELINE',
        quantity,
        unitPriceVnd: 10000,
        amountVnd: request.amount,
        providerPostsForCheckout: quantity === 5 ? 2 : 1,
        qrDecodedMatchesPersisted: true,
        externalProviderPosts: 0,
        actualTelegramSends: 0,
      }),
    );
  }
  assert.equal(requests.length, 6);
  assert.equal((await db.pool.query('SELECT count(*)::int n FROM orders')).rows[0]!.n, 5);
});

test('P12 paginated orders, per-update content, secure links and owner isolation', async () => {
  await repo.ensureCustomer('101');
  await repo.ensureCustomer('202');
  for (let i = 0; i < 12; i++) {
    await db.pool.query(
      `INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd,owner_telegram_snapshot,product_title_snapshot,created_at,payment_state)
      SELECT $1,id,2,25000,$2,'Owner product',now()-($3::int*interval '1 minute'),$4 FROM customers WHERE telegram_user_id=$2`,
      [`P12-${i}`, '101', i, i === 1 ? 'PAID' : i === 2 ? 'PAYMENT_EXPIRED' : 'PENDING_PAYMENT'],
    );
  }
  await db.pool.query(
    "INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd,owner_telegram_snapshot) SELECT 'PRIVATE-OTHER',id,1,1000,'202' FROM customers WHERE telegram_user_id='202'",
  );
  await db.pool.query(
    "INSERT INTO admin_users(auth_subject,role) VALUES('p12-owner','OWNER') ON CONFLICT DO NOTHING",
  );
  const store = new BotContentStore(db.pool);
  const current = await store.read();
  await store.update(
    {
      revision: current.revision,
      values: { 'orders.title': 'Danh sách đã chỉnh', 'orders.openLabel': 'Xem đơn' },
    },
    'p12-owner',
  );
  const cache = new BotContentCache(store);
  const access = new CustomerOrderAccess(db.pool, 'https://shop.example.com');
  const s = setup({
    loadContent: () => cache.get(),
    orderLinks: (owner, codes) => access.issueLinks(owner, codes),
  });
  await s.bot.handleUpdate(command('/orders'));
  assert.match(s.texts()[0]!, /Danh sách đã chỉnh/);
  assert.match(s.texts()[0]!, /Thanh toán: Đã thanh toán/);
  assert.match(s.texts()[0]!, /Hết hạn/);
  assert.doesNotMatch(s.texts()[0]!, /PRIVATE-OTHER|P12-5|token=|password/);
  let message = s.calls.find((c) => c.method === 'sendMessage')!;
  const entities = (
    message.payload.entities as Array<{
      offset: number;
      length: number;
      url: string;
      type: string;
    }>
  ).filter((entity) => entity.type === 'text_link');
  assert.equal(entities.length, 5);
  const inlineKeyboard = (
    message.payload.reply_markup as {
      inline_keyboard: Array<Array<{ text: string; url?: string; copy_text?: unknown }>>;
    }
  ).inline_keyboard;
  const openButtons = inlineKeyboard.flat().filter((button) => button.url);
  assert.equal(openButtons.length, 5);
  assert.deepEqual(
    openButtons.map((button) => button.url),
    entities.map((entity) => entity.url),
  );
  assert.deepEqual(
    openButtons.map((button) => button.text),
    [
      '📄 Xem đơn P12-0',
      '📄 Xem đơn P12-1',
      '📄 Xem đơn P12-2',
      '📄 Xem đơn P12-3',
      '📄 Xem đơn P12-4',
    ],
  );
  assert.ok(inlineKeyboard.flat().every((button) => !button.copy_text));
  assert.equal(
    String(message.payload.text).slice(
      entities[0]!.offset,
      entities[0]!.offset + entities[0]!.length,
    ),
    'Xem đơn',
  );
  const token = new URL(openButtons[0]!.url!).hash.slice('#token='.length);
  const session = await access.redeem(token, undefined, 'isolated-test');
  const detail = await access.detail(session.sessionToken, 'P12-0');
  assert.equal(detail.zipAvailable, false);
  await assert.rejects(access.detail(session.sessionToken, 'PRIVATE-OTHER'), /NOT_FOUND/);
  await assert.rejects(access.redeem(token, undefined, 'isolated-test'), /LINK_EXPIRED/);
  await s.bot.handleUpdate(callback('orders:2'));
  assert.match(s.texts().at(-1)!, /P12-5/);
  assert.doesNotMatch(s.texts().at(-1)!, /P12-0|PRIVATE-OTHER/);
  await s.bot.handleUpdate(callback('orders:3'));
  assert.match(s.texts().at(-1)!, /P12-11/);
  const duplicate = callback('orders:4');
  await s.bot.handleUpdate(duplicate);
  assert.match(s.texts().at(-1)!, /không còn đơn/);
  const n = s.texts().length;
  await s.bot.handleUpdate(duplicate);
  assert.equal(s.texts().length, n);
  assert.ok(s.calls.filter((c) => c.method === 'answerCallbackQuery').length >= 4);
  await s.bot.handleUpdate(callback('orders:99999'));
  assert.match(s.texts().at(-1)!, /nút đã cũ/);
  message = s.calls.filter((c) => ['sendMessage', 'editMessageText'].includes(c.method)).at(-1)!;
  assert.equal(message.payload.parse_mode, undefined);
  for (const call of s.calls) {
    if (typeof call.payload.text === 'string') assert.ok(call.payload.text.length <= 4096);
  }
});
