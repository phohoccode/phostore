import { test, expect } from 'vitest';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadFulfillmentKeyring, fulfillmentKey, encryptUtf8, decryptUtf8 } from './index.js';

test('versioned secret file dual-reads V1/V2, new encrypt V2, restart and rollback restore', () => {
  const dir = mkdtempSync(join(tmpdir(), 'keyring-test-'));
  const file = join(dir, 'keyring.json');
  const v1 = randomBytes(32).toString('base64'),
    v2 = randomBytes(32).toString('base64');
  try {
    writeFileSync(file, JSON.stringify({ v1, v2 }), { mode: 0o600 });
    const env = { FULFILLMENT_KEYRING_FILE: file, FULFILLMENT_ENCRYPTION_KEY_VERSION: 'v2' };
    const old = encryptUtf8('ISOLATED_OLD', v1, 'v1', 'order:101');
    const now = loadFulfillmentKeyring(env);
    const fresh = encryptUtf8(
      'ISOLATED_NEW',
      fulfillmentKey(now.keyring, now.currentKeyVersion),
      now.currentKeyVersion,
      'order:101',
    );
    expect(fresh.keyVersion).toBe('v2');
    for (const ring of [
      loadFulfillmentKeyring(env),
      loadFulfillmentKeyring({ ...env, FULFILLMENT_ENCRYPTION_KEY_VERSION: 'v1' }),
    ]) {
      expect(decryptUtf8(old, fulfillmentKey(ring.keyring, old.keyVersion), 'order:101')).toBe(
        'ISOLATED_OLD',
      );
      expect(decryptUtf8(fresh, fulfillmentKey(ring.keyring, fresh.keyVersion), 'order:101')).toBe(
        'ISOLATED_NEW',
      );
    }
    expect(() => fulfillmentKey(now.keyring, 'toString')).toThrow(
      'FULFILLMENT_PREVIOUS_KEY_REQUIRED',
    );
    expect(() => decryptUtf8(old, v2, 'order:101')).toThrow();
    expect(() => decryptUtf8({ ...old, keyVersion: 'v2' }, v1, 'order:101')).toThrow();
    expect(() => decryptUtf8(old, v1, 'other:101')).toThrow();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test('key configuration rejects malformed/missing/reused/ambiguous keys with sanitized error', () => {
  const key = randomBytes(32).toString('base64');
  for (const env of [
    {},
    { FULFILLMENT_ENCRYPTION_KEY_BASE64: 'bad' },
    { FULFILLMENT_ENCRYPTION_KEY_BASE64: key, ADMIN_SESSION_ENCRYPTION_KEY_BASE64: key },
    {
      FULFILLMENT_ENCRYPTION_KEY_BASE64: key,
      ADMIN_SESSION_ENCRYPTION_KEY_BASE64: Buffer.from(key, 'base64').toString('hex'),
    },
    { FULFILLMENT_ENCRYPTION_KEY_BASE64: key, FULFILLMENT_ENCRYPTION_KEY_VERSION: '../bad' },
    { FULFILLMENT_KEYRING_FILE: '/missing/secret.json' },
  ])
    expect(() => loadFulfillmentKeyring(env)).toThrow('INVALID_ENCRYPTION_KEYRING');
});
