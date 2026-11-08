import { readFileSync, statSync } from 'node:fs';

type KeyEnvironment = {
  FULFILLMENT_ENCRYPTION_KEY_VERSION?: string | undefined;
  FULFILLMENT_ENCRYPTION_KEY_BASE64?: string | undefined;
  FULFILLMENT_KEYRING_FILE?: string | undefined;
  ADMIN_SESSION_ENCRYPTION_KEY_BASE64?: string | undefined;
};

/** Server-only provisioned secret file. Ciphertext selects exactly one version, never trial keys. */
export function loadFulfillmentKeyring(env: KeyEnvironment | NodeJS.ProcessEnv) {
  const currentKeyVersion = env.FULFILLMENT_ENCRYPTION_KEY_VERSION || 'v1';
  const validVersion = (v: string) => /^[A-Za-z0-9_-]{1,64}$/.test(v);
  const keyring: Record<string, string> = Object.create(null) as Record<string, string>;
  try {
    if (!validVersion(currentKeyVersion)) throw new Error();
    if (env.FULFILLMENT_KEYRING_FILE) {
      const file = statSync(env.FULFILLMENT_KEYRING_FILE);
      if (!file.isFile() || file.size > 8192) throw new Error();
      const value: unknown = JSON.parse(readFileSync(env.FULFILLMENT_KEYRING_FILE, 'utf8'));
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
      const entries = Object.entries(value);
      if (!entries.length || entries.length > 16) throw new Error();
      for (const [version, key] of entries) {
        if (!validVersion(version) || typeof key !== 'string') throw new Error();
        keyring[version] = key;
      }
    }
    if (env.FULFILLMENT_ENCRYPTION_KEY_BASE64) {
      if (
        keyring[currentKeyVersion] &&
        keyring[currentKeyVersion] !== env.FULFILLMENT_ENCRYPTION_KEY_BASE64
      )
        throw new Error();
      keyring[currentKeyVersion] = env.FULFILLMENT_ENCRYPTION_KEY_BASE64;
    }
    if (!keyring[currentKeyVersion]) throw new Error();
    const sessionKey = env.ADMIN_SESSION_ENCRYPTION_KEY_BASE64 || '';
    const sessionKeyBytes = Buffer.from(
      sessionKey,
      /^[a-f0-9]{64}$/i.test(sessionKey) ? 'hex' : 'base64',
    );
    for (const key of Object.values(keyring)) {
      const decoded = Buffer.from(key, 'base64');
      if (
        decoded.length !== 32 ||
        decoded.toString('base64') !== key ||
        decoded.equals(sessionKeyBytes)
      )
        throw new Error();
    }
  } catch {
    // Never include paths, JSON, values or the original exception in logs.
    throw new Error('INVALID_ENCRYPTION_KEYRING');
  }
  return { currentKeyVersion, keyring: Object.freeze(keyring) };
}

export function fulfillmentKey(keyring: Readonly<Record<string, string>>, version: string): string {
  const key = Object.hasOwn(keyring, version) ? keyring[version] : undefined;
  if (!key) throw new Error('FULFILLMENT_PREVIOUS_KEY_REQUIRED');
  return key;
}
