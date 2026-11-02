import { test, expect } from 'vitest';
import { randomBytes } from 'node:crypto';
import { decryptUtf8, encryptUtf8 } from './index.js';
test('AES-GCM roundtrip authenticates the order context and key version', () => {
  const key = randomBytes(32).toString('base64');
  const value = encryptUtf8('synthetic secret', key, 'v1', 'order:synthetic:customer:synthetic');
  expect(decryptUtf8(value, key, 'order:synthetic:customer:synthetic')).toBe('synthetic secret');
  expect(() => decryptUtf8(value, key, 'order:other:customer:other')).toThrow();
  expect(() =>
    decryptUtf8({ ...value, keyVersion: 'v2' }, key, 'order:synthetic:customer:synthetic'),
  ).toThrow();
  expect(() =>
    decryptUtf8(value, randomBytes(32).toString('base64'), 'order:synthetic:customer:synthetic'),
  ).toThrow();
});
test('rejects modified ciphertext, nonce and auth tag', () => {
  const key = randomBytes(32).toString('base64');
  const value = encryptUtf8('synthetic', key, 'v1', 'order:1');
  for (const field of ['ciphertext', 'nonce', 'authTag'] as const) {
    const bytes = Buffer.from(value[field], 'base64');
    bytes[0] = bytes[0]! ^ 1;
    expect(() =>
      decryptUtf8({ ...value, [field]: bytes.toString('base64') }, key, 'order:1'),
    ).toThrow();
  }
});
test('uses random nonces and rejects malformed keys and missing context', () => {
  const key = randomBytes(32).toString('base64');
  expect(encryptUtf8('a', key, 'v1', 'order:1').nonce).not.toBe(
    encryptUtf8('a', key, 'v1', 'order:1').nonce,
  );
  expect(() => encryptUtf8('a', 'invalid', 'v1', 'order:1')).toThrow();
  expect(() => encryptUtf8('a', key, 'v1', '')).toThrow();
});
