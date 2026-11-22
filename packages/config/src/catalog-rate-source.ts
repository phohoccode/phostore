import { createHmac, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';

export const catalogRateSourceHeader = 'x-phostore-catalog-source';

function signature(secret: string, value: string) {
  return createHmac('sha256', secret).update('phostore:catalog-source:v1:').update(value).digest();
}

export function signCatalogRateSource(
  forwarded: string | null,
  hops: number,
  secret: string,
  now = Date.now(),
) {
  if (
    !forwarded ||
    forwarded.length > 1024 ||
    !Number.isInteger(hops) ||
    hops < 1 ||
    hops > 10 ||
    secret.length < 32
  )
    return undefined;
  const addresses = forwarded.split(',');
  const source = addresses.at(-hops)?.trim();
  if (!source || !isIP(source)) return undefined;
  const value = `${Math.floor(now / 1000)}|${source}`;
  return `${value}|${signature(secret, value).toString('hex')}`;
}

export function verifyCatalogRateSource(header: unknown, secret: string, now = Date.now()) {
  if (secret.length < 32 || typeof header !== 'string' || header.length > 128) return undefined;
  const [timestamp, address, mac, extra] = header.split('|');
  if (
    extra !== undefined ||
    !timestamp ||
    !/^\d{1,12}$/.test(timestamp) ||
    !address ||
    !isIP(address) ||
    !mac ||
    !/^[0-9a-f]{64}$/.test(mac) ||
    Math.abs(Math.floor(now / 1000) - Number(timestamp)) > 30
  )
    return undefined;
  return timingSafeEqual(Buffer.from(mac, 'hex'), signature(secret, `${timestamp}|${address}`))
    ? address
    : undefined;
}
