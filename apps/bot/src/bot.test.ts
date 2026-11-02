import test from 'node:test';
import assert from 'node:assert/strict';
import { createBot } from './bot.js';

test('bot foundation does not call Telegram by default', async () => {
  const runtime = createBot({
    token: '123456:TESTTOKEN',
    pollingEnabled: false,
    updateMode: 'polling',
  });
  assert.ok(runtime.bot);
  await assert.rejects(runtime.startPolling, /BOT_POLLING_ENABLED=false/);
});
test('polling and webhook modes are mutually exclusive', () => {
  assert.throws(
    () =>
      createBot({
        token: '123456:TESTTOKEN',
        pollingEnabled: true,
        updateMode: 'webhook',
        webhookUrl: 'https://example.test/tg',
      }),
    /cannot be enabled together/,
  );
  assert.throws(
    () => createBot({ token: '123456:TESTTOKEN', pollingEnabled: false, updateMode: 'webhook' }),
    /TELEGRAM_WEBHOOK_URL/,
  );
});
test('missing token is rejected before Bot construction', () => {
  assert.throws(
    () => createBot({ token: '', pollingEnabled: false, updateMode: 'polling' }),
    /TELEGRAM_BOT_TOKEN/,
  );
});

test('polling refuses an already active remote webhook without modifying it', async () => {
  const runtime = createBot({
    token: '123456:TESTTOKEN',
    pollingEnabled: true,
    updateMode: 'polling',
  });
  runtime.bot.botInfo = {
    id: 123456,
    is_bot: true,
    first_name: 'Test',
    username: 'test_bot',
  } as typeof runtime.bot.botInfo;
  runtime.bot.api.getWebhookInfo = async () => ({
    url: 'https://active.example.test/webhook',
    has_custom_certificate: false,
    pending_update_count: 0,
  });
  let updates = 0;
  runtime.bot.api.getUpdates = async () => {
    updates += 1;
    return [];
  };
  await assert.rejects(runtime.startPolling, /webhook is active/);
  assert.equal(updates, 0);
});

test('start/help command router replies only through a stubbed Telegram transport', async () => {
  const messages: string[] = [];
  const runtime = createBot({
    token: '123456:TESTTOKEN',
    pollingEnabled: false,
    updateMode: 'polling',
    reply: async (_ctx, text) => {
      messages.push(text);
    },
  });
  runtime.bot.botInfo = {
    id: 123456,
    is_bot: true,
    first_name: 'Test',
    username: 'test_bot',
  } as typeof runtime.bot.botInfo;
  for (const [index, command] of ['/start', '/help'].entries()) {
    await runtime.bot.handleUpdate({
      update_id: index + 1,
      message: {
        message_id: index + 1,
        date: 1,
        chat: { id: 700, type: 'private', first_name: 'Local test' },
        from: { id: 700, is_bot: false, first_name: 'Local test' },
        text: command,
        entities: [{ offset: 0, length: command.length, type: 'bot_command' }],
      },
    });
  }
  assert.equal(messages.length, 2);
  assert.ok(messages.every((message) => message.includes('P01')));
  assert.ok(messages.every((message) => !message.includes('pay.payos.vn')));
});
