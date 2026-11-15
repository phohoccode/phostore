import { CatalogError } from './sync.js';

export const PRODUCT_IMAGE_BUCKET = 'product-images';
export const PRODUCT_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const pathPattern = new RegExp(
  `^(${uuid})/([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})[.]webp$`,
);

export function validProductImagePath(path: string, productId?: string): boolean {
  const match = pathPattern.exec(path);
  return Boolean(match && (!productId || match[1] === productId));
}

export function productImageOrigin(env: NodeJS.ProcessEnv = process.env): string | null {
  try {
    const url = new URL(env.SUPABASE_URL ?? '');
    const local =
      env.NODE_ENV !== 'production' &&
      env.APP_ENV !== 'production' &&
      url.protocol === 'http:' &&
      ['localhost', '127.0.0.1'].includes(url.hostname);
    if (
      (!local && (url.protocol !== 'https:' || !/^[a-z0-9-]+\.supabase\.co$/.test(url.hostname))) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname !== '/' ||
      (!local && url.port) ||
      url.hostname === 'example.supabase.co'
    )
      return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function productImagePublicUrl(
  path: unknown,
  productId: string,
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  const origin = productImageOrigin(env);
  if (!origin || typeof path !== 'string' || !validProductImagePath(path, productId)) return null;
  return `${origin}/storage/v1/object/public/${PRODUCT_IMAGE_BUCKET}/${path}`;
}

export interface ProductImageStorage {
  upload(path: string, bytes: Buffer): Promise<void>;
  remove(path: string): Promise<void>;
}

/** Server-only Storage REST adapter; never accepts a client URL, bucket or object key. */
export class SupabaseProductImageStorage implements ProductImageStorage {
  constructor(
    private readonly env: NodeJS.ProcessEnv = process.env,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}
  private config() {
    const origin = productImageOrigin(this.env);
    const secret = [this.env.SUPABASE_SECRET_KEY, this.env.SUPABASE_SERVICE_ROLE_KEY].find(
      (value) => value && !/^(replace_me|placeholder)/i.test(value),
    );
    if (
      !origin ||
      !secret ||
      /\s/.test(secret) ||
      Array.from(secret).some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)
    )
      throw new CatalogError('PRODUCT_IMAGE_STORAGE_UNCONFIGURED', 503);
    return { origin, secret };
  }
  private async call(path: string, init: RequestInit): Promise<Response> {
    const { origin, secret } = this.config();
    try {
      const response = await this.fetchImpl(`${origin}/storage/v1/${path}`, {
        ...init,
        headers: { apikey: secret, authorization: `Bearer ${secret}`, ...init.headers },
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error();
      }
      return response;
    } catch {
      throw new CatalogError('PRODUCT_IMAGE_STORAGE_UNAVAILABLE', 503);
    }
  }
  async upload(path: string, bytes: Buffer): Promise<void> {
    if (!validProductImagePath(path) || !bytes.length || bytes.length > PRODUCT_IMAGE_MAX_BYTES)
      throw new CatalogError('PRODUCT_IMAGE_INVALID', 400);
    // A private/missing bucket must fail before persisting an unusable public URL.
    const bucket = await this.call(`bucket/${PRODUCT_IMAGE_BUCKET}`, { method: 'GET' });
    let metadata: unknown;
    try {
      metadata = await bucket.json();
    } catch {
      /* fixed error below */
    }
    if (
      !metadata ||
      typeof metadata !== 'object' ||
      !('public' in metadata) ||
      metadata.public !== true
    )
      throw new CatalogError('PRODUCT_IMAGE_BUCKET_NOT_PUBLIC', 503);
    const response = await this.call(`object/${PRODUCT_IMAGE_BUCKET}/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'image/webp', 'cache-control': '31536000', 'x-upsert': 'false' },
      body: new Uint8Array(bytes),
    });
    await response.body?.cancel();
  }
  async remove(path: string): Promise<void> {
    if (!validProductImagePath(path)) throw new CatalogError('PRODUCT_IMAGE_INVALID', 400);
    const response = await this.call(`object/${PRODUCT_IMAGE_BUCKET}`, {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prefixes: [path] }),
    });
    await response.body?.cancel();
  }
}
