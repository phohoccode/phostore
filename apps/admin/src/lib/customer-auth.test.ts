import { createHash, createHmac } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { assertBotLinkProof, assertCustomerRateLimit, assertTelegramNonce, authErrorResponse, beginTelegramLogin, safeCustomerRedirect, validateCredentials } from './server/customer-auth';

test('customer redirects are local and never enter Admin', () => {
  assert.equal(safeCustomerRedirect('/account?tab=security'), '/account?tab=security');
  assert.equal(safeCustomerRedirect('//evil.example'), '/account');
  assert.equal(safeCustomerRedirect('/admin'), '/account');
  assert.equal(safeCustomerRedirect('https://evil.example'), '/account');
});

test('customer credential validator normalizes email and rejects weak input', () => {
  assert.deepEqual(validateCredentials(' User@example.com ', '12345678'), { email: 'user@example.com', password: '12345678' });
  assert.throws(() => validateCredentials('bad', '12345678'), /AUTH_INPUT_INVALID/);
  assert.throws(() => validateCredentials('user@example.com', 'short'), /AUTH_INPUT_INVALID/);
});

test('customer errors are generic and Telegram is explicitly disabled by default', async () => {
  assert.deepEqual(authErrorResponse(new Error('AUTH_INVALID_CREDENTIALS')), { status: 401, code: 'AUTH_INVALID_CREDENTIALS', message: 'Email hoặc mật khẩu không đúng.' });
  process.env.CUSTOMER_TELEGRAM_OIDC_ENABLED = 'false';
  await assert.rejects(() => beginTelegramLogin('/account'), /TELEGRAM_LOGIN_UNAVAILABLE/);
});

test('customer auth rate limiter rejects repeated attempts in one window', () => {
  const key = `rate-test-${Date.now()}-${Math.random()}`;
  for (let i = 0; i < 3; i++) assert.doesNotThrow(() => assertCustomerRateLimit(key, 3, 1000));
  assert.throws(() => assertCustomerRateLimit(key, 3, 1000), /AUTH_RATE_LIMITED/);
  assert.doesNotThrow(() => assertCustomerRateLimit(key, 3, 62001));
});

test('Telegram callback requires the exact stored nonce', () => {
  const nonce = 'nonce-for-callback-test';
  const hash = createHash('sha256').update(nonce).digest('hex');
  assert.doesNotThrow(() => assertTelegramNonce(hash, nonce));
  assert.throws(() => assertTelegramNonce(hash, undefined), /AUTH_STATE_INVALID/);
  assert.throws(() => assertTelegramNonce(hash, 'different-nonce'), /AUTH_STATE_INVALID/);
});

test('Bot link bridge requires an internal HMAC proof', () => {
  const previous = process.env.CUSTOMER_BOT_LINK_CONFIRM_SECRET;
  const secret = 'test-bot-link-secret-with-at-least-32-bytes';
  const token = 'A'.repeat(43);
  const telegramUserId = '987654321';
  process.env.CUSTOMER_BOT_LINK_CONFIRM_SECRET = secret;
  const proof = createHmac('sha256', secret).update(`${token}.${telegramUserId}`).digest('hex');
  assert.doesNotThrow(() => assertBotLinkProof(new Request('http://localhost', { headers: { 'x-customer-bot-link-proof': proof } }), token, telegramUserId));
  assert.throws(() => assertBotLinkProof(new Request('http://localhost', { headers: { 'x-customer-bot-link-proof': '00'.repeat(32) } }), token, telegramUserId), /LINK_PROOF_INVALID/);
  if (previous === undefined) delete process.env.CUSTOMER_BOT_LINK_CONFIRM_SECRET;
  else process.env.CUSTOMER_BOT_LINK_CONFIRM_SECRET = previous;
});
