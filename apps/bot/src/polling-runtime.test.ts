import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { isolatedTestDatabase } from '@sumistore/database';
import { CustomerRepository } from '@sumistore/customer';
import { createBot } from './bot.js';
import { pollingLock } from './polling-lock.js';
import type { PaymentEngine } from '@sumistore/payments';

test(
  'polling follows the live Admin switch without restarting the Bot process',
  { timeout: 10000 },
  async () => {
    let enabled = false;
    let gets = 0;
    const runtime = createBot({
      token: '12345:ISOLATED_RUNTIME_SWITCH',
      pollingEnabled: true,
      pollingEnabledCheck: async () => enabled,
      updateMode: 'polling',
      repository: {} as never,
      acquirePolling: async () => async () => {},
    });
    runtime.bot.api.config.use(async (_prev, method) => {
      if (method === 'getMe')
        return {
          ok: true,
          result: { id: 12345, is_bot: true, first_name: 'Fixture', username: 'fixture_bot' },
        } as never;
      if (method === 'getWebhookInfo') return { ok: true, result: { url: '' } } as never;
      if (method === 'getUpdates') {
        gets++;
        runtime.stopPolling();
        return { ok: true, result: [] } as never;
      }
      throw new Error(`UNEXPECTED_RUNTIME_SWITCH_METHOD_${method}`);
    });
    const running = runtime.startPolling();
    try {
      await delay(40);
      assert.equal(gets, 0);
      enabled = true;
      await running;
      assert.equal(gets, 1);
    } finally {
      runtime.stopPolling();
      await running.catch(() => {});
    }
  },
);

test(
  'payment maintenance cannot block incoming updates and shutdown drains its single active pass',
  { timeout: 10000 },
  async () => {
    const db = await isolatedTestDatabase();
    const token = '12345:ISOLATED_MAINTENANCE_ONLY';
    let releaseMaintenance!: () => void;
    const held = new Promise<void>((resolve) => {
      releaseMaintenance = resolve;
    });
    let entered!: () => void;
    const inMaintenance = new Promise<void>((resolve) => {
      entered = resolve;
    });
    let sent!: () => void;
    const delivered = new Promise<void>((resolve) => {
      sent = resolve;
    });
    let passes = 0,
      gets = 0,
      sends = 0,
      stopped = false;
    const payments = {
      enabled: true,
      paymentMode: 'LIVE',
      async expireDue() {
        passes++;
        entered();
        await held;
        return 0;
      },
      async drain() {
        return 0;
      },
      async notifications() {},
    } as unknown as PaymentEngine;
    const runtime = createBot({
      token,
      pollingEnabled: true,
      updateMode: 'polling',
      payments,
      repository: new CustomerRepository(db.pool, {
        callbackSecret: 'isolated-maintenance-secret-32-characters',
        maxAgeSeconds: 60,
      }),
      acquirePolling: () => pollingLock(db.pool, token),
    });
    runtime.bot.api.config.use(async (_prev, method) => {
      if (method === 'getMe')
        return {
          ok: true,
          result: { id: 12345, is_bot: true, first_name: 'Fixture', username: 'fixture_bot' },
        } as never;
      if (method === 'getWebhookInfo')
        return { ok: true, result: { url: '', pending_update_count: 0 } } as never;
      if (method === 'getUpdates') {
        gets++;
        if (gets === 1)
          return {
            ok: true,
            result: [
              {
                update_id: 20,
                message: {
                  message_id: 1,
                  date: 1,
                  chat: { id: 101, type: 'private' },
                  from: { id: 101, is_bot: false, first_name: 'Fixture' },
                  text: '/start',
                  entities: [{ offset: 0, length: 6, type: 'bot_command' }],
                },
              },
            ],
          } as never;
        await delay(10);
        return { ok: true, result: [] } as never;
      }
      if (method === 'sendMessage') {
        sends++;
        sent();
        return {
          ok: true,
          result: { message_id: 1, date: 1, chat: { id: 101, type: 'private' }, text: '' },
        } as never;
      }
      throw new Error('UNEXPECTED_MAINTENANCE_TEST_METHOD');
    });
    const running = runtime.startPolling().finally(() => {
      stopped = true;
    });
    try {
      await inMaintenance;
      const responsive = await Promise.race([
        delivered.then(() => true),
        delay(1000).then(() => false),
      ]);
      assert.equal(responsive, true, 'a blocked maintenance pass must not delay /start delivery');
      await delay(40);
      assert.ok(gets >= 2);
      assert.equal(passes, 1, 'maintenance stays single-flight across polling turns');
      runtime.stopPolling();
      await delay(30);
      assert.equal(stopped, false, 'shutdown waits for active maintenance');
      await assert.rejects(runtime.startPolling(), /Polling is already running/);
      await assert.rejects(pollingLock(db.pool, token), /TELEGRAM_CONSUMER_ALREADY_RUNNING/);
      releaseMaintenance();
      await running;
      assert.equal(sends, 1);
      const release = await pollingLock(db.pool, token);
      await release();
    } finally {
      runtime.stopPolling();
      releaseMaintenance();
      await running.catch(() => {});
      await db.close();
    }
  },
);

test(
  'payment-maintenance failures stay redacted and do not consume Telegram polling retries',
  { timeout: 10000 },
  async () => {
    const db = await isolatedTestDatabase();
    let gets = 0;
    const errors: string[] = [];
    const originalError = console.error;
    const runtime = createBot({
      token: '12345:ISOLATED_MAINTENANCE_FAILURE',
      pollingEnabled: true,
      updateMode: 'polling',
      acquirePolling: () => pollingLock(db.pool, 'ISOLATED_MAINTENANCE_FAILURE'),
      repository: new CustomerRepository(db.pool, {
        callbackSecret: 'isolated-maintenance-secret-32-characters',
        maxAgeSeconds: 60,
      }),
      payments: {
        enabled: true,
        paymentMode: 'LIVE',
        async expireDue() {
          throw new Error('PRIVATE_MAINTENANCE_DATABASE_URL');
        },
      } as unknown as PaymentEngine,
    });
    runtime.bot.api.config.use(async (_prev, method) => {
      if (method === 'getMe')
        return {
          ok: true,
          result: { id: 12345, is_bot: true, first_name: 'Fixture', username: 'fixture_bot' },
        } as never;
      if (method === 'getWebhookInfo')
        return { ok: true, result: { url: '', pending_update_count: 0 } } as never;
      if (method === 'getUpdates') {
        if (++gets === 5) runtime.stopPolling();
        await delay(5);
        return { ok: true, result: [] } as never;
      }
      throw new Error('UNEXPECTED_MAINTENANCE_FAILURE_TEST_METHOD');
    });
    console.error = (line: string) => errors.push(line);
    try {
      await runtime.startPolling();
      assert.equal(gets, 5);
      assert.ok(errors.length > 0);
      assert.ok(errors.every((line) => JSON.parse(line).code === 'PAYMENT_MAINTENANCE_FAILED'));
      assert.doesNotMatch(errors.join('\n'), /PRIVATE_MAINTENANCE_DATABASE_URL/);
    } finally {
      console.error = originalError;
      runtime.stopPolling();
      await db.close();
    }
  },
);

test(
  'real polling loop consumes /start and callbacks once, drains SIGTERM-style stop and reacquires DB lock',
  { timeout: 15000 },
  async () => {
    const db = await isolatedTestDatabase();
    const token = '12345:ISOLATED_POLLING_ONLY';
    const repo = new CustomerRepository(db.pool, {
      callbackSecret: 'isolated-polling-secret-32-characters',
      maxAgeSeconds: 60,
    });
    const user = { id: 101, is_bot: false, first_name: 'Fixture' };
    const chat = { id: 101, type: 'private' as const, first_name: 'Fixture' };
    let sends = 0,
      gets = 0,
      healthy = 0,
      releaseSend!: () => void;
    const blocked = new Promise<void>((r) => {
      releaseSend = r;
    });
    let entered!: () => void;
    const inSend = new Promise<void>((r) => {
      entered = r;
    });
    const runtime = createBot({
      token,
      pollingEnabled: true,
      updateMode: 'polling',
      repository: repo,
      acquirePolling: () => pollingLock(db.pool, token),
      pollingHealth: async (ready) => {
        if (ready) healthy++;
      },
    });
    runtime.bot.api.config.use(async (_prev, method, _payload) => {
      if (method === 'getMe')
        return {
          ok: true,
          result: { id: 12345, is_bot: true, first_name: 'Fixture', username: 'fixture_bot' },
        } as never;
      if (method === 'getWebhookInfo')
        return { ok: true, result: { url: '', pending_update_count: 0 } } as never;
      if (method === 'getUpdates') {
        gets++;
        if (gets === 1)
          return {
            ok: true,
            result: [
              {
                update_id: 10,
                message: {
                  message_id: 1,
                  date: 1,
                  chat,
                  from: user,
                  text: '/start',
                  entities: [{ offset: 0, length: 6, type: 'bot_command' }],
                },
              },
              {
                update_id: 10,
                message: {
                  message_id: 1,
                  date: 1,
                  chat,
                  from: user,
                  text: '/start',
                  entities: [{ offset: 0, length: 6, type: 'bot_command' }],
                },
              },
              {
                update_id: 11,
                callback_query: {
                  id: 'fixture',
                  from: user,
                  chat_instance: 'fixture',
                  data: 'support',
                  message: { message_id: 1, date: 1, chat, text: 'Fixture' },
                },
              },
            ],
          } as never;
        await delay(10);
        return { ok: true, result: [] } as never;
      }
      if (method === 'sendMessage') {
        sends++;
        if (sends === 2) {
          entered();
          await blocked;
        }
        return { ok: true, result: { message_id: sends, date: 1, chat, text: '' } } as never;
      }
      if (method === 'answerCallbackQuery' || method === 'deleteMessage')
        return { ok: true, result: true } as never;
      throw new Error(`UNEXPECTED_TEST_METHOD_${method}`);
    });
    const running = runtime.startPolling();
    try {
      await inSend;
      runtime.stopPolling();
      await assert.rejects(pollingLock(db.pool, token), /TELEGRAM_CONSUMER_ALREADY_RUNNING/);
      releaseSend();
      await running;
      assert.equal(sends, 2);
      assert.ok(healthy > 0);
      assert.equal(
        (await db.pool.query('SELECT count(*)::int n FROM telegram_updates')).rows[0].n,
        2,
      );
      const release = await pollingLock(db.pool, token);
      await release();
      const restarted = runtime.startPolling();
      await delay(40);
      runtime.stopPolling();
      await restarted;
      assert.ok(gets >= 2);
      assert.equal(sends, 2);
    } finally {
      runtime.stopPolling();
      releaseSend();
      await running.catch(() => {});
      await db.close();
    }
  },
);

test(
  'per-chat 403 on non-private updates advances offset without crashing polling while getUpdates 409 stays fatal',
  { timeout: 10000 },
  async () => {
    const { GrammyError } = await import('grammy');
    const db = await isolatedTestDatabase();
    const token = '12345:ISOLATED_GROUP_403_ONLY';
    const repo = new CustomerRepository(db.pool, {
      callbackSecret: 'isolated-group-403-secret-32-chars!',
      maxAgeSeconds: 60,
    });
    const offsets: Array<number | undefined> = [];
    let privateSends = 0;
    let gets = 0;
    const runtime = createBot({
      token,
      pollingEnabled: true,
      updateMode: 'polling',
      repository: repo,
      acquirePolling: () => pollingLock(db.pool, token),
    });
    runtime.bot.api.config.use(async (_prev, method, payload) => {
      if (method === 'getMe')
        return {
          ok: true,
          result: { id: 12345, is_bot: true, first_name: 'Fixture', username: 'fixture_bot' },
        } as never;
      if (method === 'getWebhookInfo')
        return { ok: true, result: { url: '', pending_update_count: 0 } } as never;
      if (method === 'getUpdates') {
        gets++;
        const offset = (payload as { offset?: number } | undefined)?.offset;
        offsets.push(offset);
        if (gets === 1) {
          return {
            ok: true,
            result: [
              {
                update_id: 50,
                message: {
                  message_id: 1,
                  date: 1,
                  chat: { id: -100999, type: 'supergroup', title: 'Blocked' },
                  from: { id: 202, is_bot: false, first_name: 'GroupUser' },
                  text: '/start',
                },
              },
              {
                update_id: 51,
                message: {
                  message_id: 2,
                  date: 1,
                  chat: { id: 303, type: 'private', first_name: 'PrivateUser' },
                  from: { id: 303, is_bot: false, first_name: 'PrivateUser' },
                  text: '/start',
                  entities: [{ offset: 0, length: 6, type: 'bot_command' }],
                },
              },
            ],
          } as never;
        }
        runtime.stopPolling();
        return { ok: true, result: [] } as never;
      }
      if (method === 'sendMessage') {
        const chatId = Number((payload as { chat_id?: number | string }).chat_id);
        if (chatId === -100999) {
          throw new GrammyError(
            'Call failed',
            { ok: false, error_code: 403, description: 'Forbidden: bot was kicked from the supergroup chat' },
            'sendMessage',
            payload as Record<string, unknown>,
          );
        }
        privateSends++;
        return {
          ok: true,
          result: { message_id: 10, date: 1, chat: { id: 303, type: 'private' }, text: '' },
        } as never;
      }
      throw new Error(`UNEXPECTED_METHOD_${method}`);
    });
    const originalWarn = console.warn;
    console.warn = () => {};
    try {
      await runtime.startPolling();
      assert.equal(privateSends, 1);
      assert.deepEqual(offsets, [undefined, 52]);
    } finally {
      console.warn = originalWarn;
      runtime.stopPolling();
      await db.close();
    }

    const conflictRuntime = createBot({
      token: '12345:CONFLICT',
      pollingEnabled: true,
      updateMode: 'polling',
      repository: {} as never,
      acquirePolling: async () => async () => {},
    });
    conflictRuntime.bot.api.config.use(async (_prev, method, payload) => {
      if (method === 'getMe')
        return {
          ok: true,
          result: { id: 12345, is_bot: true, first_name: 'Fixture', username: 'fixture_bot' },
        } as never;
      if (method === 'getWebhookInfo')
        return { ok: true, result: { url: '', pending_update_count: 0 } } as never;
      if (method === 'getUpdates') {
        throw new GrammyError(
          'Conflict',
          { ok: false, error_code: 409, description: 'Conflict: terminated by other getUpdates request' },
          'getUpdates',
          payload as Record<string, unknown>,
        );
      }
      throw new Error(`UNEXPECTED_${method}`);
    });
    await assert.rejects(
      conflictRuntime.startPolling(),
      /TELEGRAM_POLLING_CONFLICT_OR_UNAUTHORIZED/,
    );
  },
);
