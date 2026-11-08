import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
export { loadFulfillmentKeyring, fulfillmentKey } from './fulfillment-keyring.js';

export type EncryptedValue = {
  ciphertext: string;
  nonce: string;
  authTag: string;
  keyVersion: string;
};
function decodeBase64(value: string, expectedLength?: number): Buffer {
  const buffer = Buffer.from(value, 'base64');
  if (
    buffer.toString('base64') !== value ||
    (expectedLength !== undefined && buffer.length !== expectedLength)
  ) {
    throw new Error('Invalid encrypted value or key encoding');
  }
  return buffer;
}
function context(version: string, aad: string): Buffer {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(version) || !aad)
    throw new Error('Key version and nonempty order context are required');
  return Buffer.from(JSON.stringify(['sumistore-fulfillment-v1', version, aad]), 'utf8');
}
export function encryptUtf8(
  plaintext: string,
  keyBase64: string,
  keyVersion: string,
  aad: string,
): EncryptedValue {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', decodeBase64(keyBase64, 32), nonce);
  cipher.setAAD(context(keyVersion, aad));
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return {
    ciphertext: ciphertext.toString('base64'),
    nonce: nonce.toString('base64'),
    authTag: cipher.getAuthTag().toString('base64'),
    keyVersion,
  };
}
export function decryptUtf8(value: EncryptedValue, keyBase64: string, aad: string): string {
  const decipher = createDecipheriv(
    'aes-256-gcm',
    decodeBase64(keyBase64, 32),
    decodeBase64(value.nonce, 12),
  );
  decipher.setAAD(context(value.keyVersion, aad));
  decipher.setAuthTag(decodeBase64(value.authTag, 16));
  return Buffer.concat([
    decipher.update(decodeBase64(value.ciphertext)),
    decipher.final(),
  ]).toString('utf8');
}
