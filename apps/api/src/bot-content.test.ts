import test from 'node:test';
import assert from 'node:assert/strict';
import pino from 'pino';
import { isolatedTestDatabase } from '@sumistore/database';
import { BotContentStore, BotContentCache } from '@sumistore/customer';
import { botContentRegistry, validateBotText, renderBotText } from '@sumistore/contracts';
import { BotContentService } from './bot-content-routes.js';
import { createApi } from './server.js';

test('P12 registry rejects unknown placeholders, markup, controls, missing variables and length', () => {
  for (const f of botContentRegistry) assert.equal(validateBotText(f.key, f.default), f.default);
  for (const [key, value] of [
    ['orders.title', '{totalVnd}'],
    ['welcome.title', 'Missing name'],
    ['welcome.title', '{storeName}{secret}'],
    ['orders.title', '<script>bad</script>'],
    ['orders.title', '\u202Ebad'],
    ['orders.title', 'x'.repeat(81)],
    ['commands.orders.description', 'bad\nline'],
    ['unknown', 'x'],
  ])
    assert.throws(() => validateBotText(key!, value!));
  assert.equal(
    renderBotText({ 'welcome.title': 'Hello {storeName}' }, 'welcome.title', {
      storeName: '<b>Literal & *</b>',
    }),
    'Hello <b>Literal & *</b>',
  );
  assert.throws(() => renderBotText({}, 'welcome.title'));
  assert.equal(
    renderBotText({ 'orders.title': '*Literal* _Markdown_' }, 'orders.title'),
    '*Literal* _Markdown_',
  );
});

test('P12 persisted owner copy, optimistic conflict, cache refresh/failure, preview, sync success/failure audit', async () => {
  const db = await isolatedTestDatabase();
  try {
    await db.pool.query(
      "INSERT INTO admin_users(auth_subject,role) VALUES('owner','OWNER'),('reader','ADMIN')",
    );
    const store = new BotContentStore(db.pool);
    let clock = 0,
      reads = 0;
    let failRead = false;
    const cache = new BotContentCache(
      {
        read: async () => {
          reads++;
          if (failRead) throw new Error();
          return store.read();
        },
      },
      {},
      15000,
      () => clock,
    );
    assert.equal((await store.read()).revision, 0);
    await Promise.all(Array.from({ length: 20 }, () => cache.get()));
    assert.equal(reads, 1);
    let calls = 0;
    let failTelegram = false;
    const sent: unknown[] = [];
    let commands: unknown;
    const service = new BotContentService(store, 'TEST_ONLY', async (url, init) => {
      calls++;
      const body = JSON.parse(String(init?.body));
      sent.push(body);
      if (String(url).endsWith('/setMyCommands')) commands = body.commands;
      return new Response(
        JSON.stringify(
          failTelegram
            ? {
                ok: false,
                error_code: 429,
                parameters: { retry_after: 30 },
                description: 'PRIVATE_TOKEN',
              }
            : { ok: true, result: String(url).endsWith('/getMyCommands') ? commands : true },
        ),
        { status: failTelegram ? 429 : 200 },
      );
    });
    const app = createApi({
      logger: pino({ level: 'silent' }),
      botContent: service,
      verifyAdmin: async (request) =>
        request.headers.authorization === 'Bearer owner'
          ? { subject: 'owner', role: 'owner' }
          : request.headers.authorization === 'Bearer reader'
            ? { subject: 'reader', role: 'admin' }
            : null,
    });
    const owner = { authorization: 'Bearer owner' };
    try {
      for (const path of ['/admin/bot-content', '/admin/bot-commands']) {
        assert.equal((await app.inject({ url: path })).statusCode, 401);
        assert.equal(
          (await app.inject({ url: path, headers: { authorization: 'Bearer reader' } })).statusCode,
          403,
        );
        assert.equal((await app.inject({ url: path, headers: owner })).statusCode, 200);
      }
      const patch = {
        revision: 0,
        values: { 'orders.title': 'Đơn của bạn', 'commands.orders.description': 'Xem đơn đã mua' },
      };
      const denied = await app.inject({
        method: 'PATCH',
        url: '/admin/bot-content',
        headers: { authorization: 'Bearer reader' },
        payload: patch,
      });
      assert.equal(denied.statusCode, 403);
      const response = await app.inject({
        method: 'PATCH',
        url: '/admin/bot-content',
        headers: owner,
        payload: patch,
      });
      assert.equal(response.statusCode, 200, response.body);
      assert.equal(response.json().data.revision, 1);
      assert.equal(calls, 0); // save never syncs Telegram
      assert.equal(
        (
          await app.inject({
            method: 'PATCH',
            url: '/admin/bot-content',
            headers: owner,
            payload: patch,
          })
        ).statusCode,
        409,
      );
      await assert.rejects(
        store.update({ revision: 1, values: { 'orders.title': 'no' } }, 'reader'),
        /ADMIN_OWNER_REQUIRED/,
      );
      assert.notEqual((await cache.get())['orders.title'], 'Đơn của bạn');
      clock = 15001;
      assert.equal((await cache.get())['orders.title'], 'Đơn của bạn');
      failRead = true;
      clock += 15001;
      assert.equal((await cache.get())['orders.title'], 'Đơn của bạn');
      const before = reads;
      await Promise.all(Array.from({ length: 20 }, () => cache.get()));
      assert.equal(reads, before);
      const preview = await app.inject({
        method: 'POST',
        url: '/admin/bot-content/preview',
        headers: owner,
        payload: { key: 'welcome.title', value: 'Xin chào {storeName}' },
      });
      assert.equal(preview.statusCode, 200);
      assert.equal(preview.json().data.example, true);
      assert.equal(preview.json().data.parseMode, 'plain_text');
      for (const value of ['{orderCode}', '<b>unsafe</b>'])
        assert.equal(
          (
            await app.inject({
              method: 'POST',
              url: '/admin/bot-content/preview',
              headers: owner,
              payload: { key: 'orders.title', value },
            })
          ).statusCode,
          400,
        );
      const synced = await service.sync(1, 'owner');
      assert.equal(synced.sync.status, 'SYNCED');
      assert.equal(calls, 4);
      assert.deepEqual(
        sent.map((v) => (v as { scope: unknown }).scope),
        [
          { type: 'default' },
          { type: 'default' },
          { type: 'all_private_chats' },
          { type: 'all_private_chats' },
        ],
      );
      await service.sync(1, 'owner');
      assert.equal(calls, 4);
      const reset = await app.inject({
        method: 'POST',
        url: '/admin/bot-content/reset',
        headers: owner,
        payload: { revision: 1, keys: ['orders.title'], confirm: true },
      });
      assert.equal(reset.statusCode, 200);
      assert.equal(reset.json().data.revision, 2);
      assert.equal((await service.commands()).sync.status, 'UNKNOWN');
      failTelegram = true;
      const failed = await app.inject({
        method: 'POST',
        url: '/admin/bot-commands/sync',
        headers: owner,
        payload: { revision: 2 },
      });
      assert.equal(failed.statusCode, 503);
      assert.doesNotMatch(failed.body, /PRIVATE_TOKEN|TEST_ONLY/);
      assert.equal((await service.commands()).sync.status, 'FAILED');
      assert.equal(calls, 5);
      assert.equal(
        (
          await db.pool.query(
            "SELECT count(*)::int n FROM audit_logs WHERE action='BOT_COMMANDS_SYNC'",
          )
        ).rows[0].n,
        2,
      );
      assert.equal(
        (
          await app.inject({
            method: 'POST',
            url: '/admin/bot-content/reset',
            headers: owner,
            payload: { revision: 2, keys: ['orders.title'] },
          })
        ).statusCode,
        400,
      );
      await db.pool.query("DELETE FROM settings WHERE key='bot_content_v1'");
      assert.equal((await new BotContentStore(db.pool).read()).revision, 0);
    } finally {
      await app.close();
    }
  } finally {
    await db.close();
  }
});
