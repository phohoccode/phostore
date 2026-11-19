const publishReasonCodes = new Set([
  'PRICE_REQUIRED',
  'COST_UNKNOWN',
  'MARGIN_BELOW_MINIMUM',
  'COST_INCREASE_REVIEW_REQUIRED',
  'SUPPLIER_DATA_STALE',
  'SUPPLIER_UNAVAILABLE',
  'STOCK_UNKNOWN',
  'OUT_OF_STOCK',
  'TITLE_APPROVAL_REQUIRED',
]);

export function safePublishReasonCodes(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is string => typeof item === 'string' && publishReasonCodes.has(item),
  );
}

export function validateOrigin(origin: string): URL {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    throw new Error('ADMIN_API_ORIGIN_INVALID');
  }
  const local = new Set(['localhost', '127.0.0.1', '[::1]']);
  const composeApi = url.hostname === 'api' && url.port === '3001' && url.pathname === '/';
  if (
    url.protocol !== 'https:' &&
    !(url.protocol === 'http:' && (local.has(url.hostname) || composeApi))
  )
    throw new Error('ADMIN_API_ORIGIN_MUST_BE_HTTPS');
  if (url.username || url.password || url.search || url.hash)
    throw new Error('ADMIN_API_ORIGIN_MUST_NOT_CONTAIN_CREDENTIALS');
  return new URL(url.origin + (url.pathname === '/' ? '' : url.pathname.replace(/\/$/, '')));
}

export function retryAfter(value: string | null): number {
  const seconds = value ? Number(value) : 0;
  return Number.isInteger(seconds) && seconds >= 0 && seconds <= 5 ? seconds * 1000 : 0;
}

export function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

export async function sleep(ms: number) {
  if (ms > 0) await new Promise<void>((resolve) => setTimeout(resolve, ms));
}
