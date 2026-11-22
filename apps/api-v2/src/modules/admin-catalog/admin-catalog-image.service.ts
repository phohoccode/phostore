import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import {
  CatalogError,
  normalizeProductImage,
  productImageOrigin,
  productImagePublicUrl,
  SupabaseProductImageStorage,
  validProductImagePath,
} from '@sumistore/catalog';
import { requireMembership } from '../../common/auth/admin-auth.js';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { AdminWriteDatabaseService } from '../../common/database/admin-write-database.service.js';
import { DatabaseService } from '../../common/database/database.service.js';
import { ProductImageError } from '../../common/filters/http-errors.js';

function parseVersion(header: string | string[] | undefined) {
  const match = typeof header === 'string' && /^"([1-9][0-9]{0,9})"$/.exec(header);
  if (!match || Number(match[1]) > 2147483646)
    throw new ProductImageError('PRODUCT_IMAGE_VERSION_REQUIRED', 400);
  return Number(match[1]);
}

@Injectable()
export class AdminCatalogImageService {
  private readonly logger = new Logger(AdminCatalogImageService.name);
  private readonly env: NodeJS.ProcessEnv;
  private readonly storage: SupabaseProductImageStorage;
  private readonly windows = new Map<string, { at: number; count: number }>();
  private active = 0;

  constructor(
    @Inject(AdminWriteDatabaseService) private readonly writer: AdminWriteDatabaseService,
    @Inject(DatabaseService) private readonly reader: DatabaseService,
    @Inject(API_V2_CONFIG) config: ApiV2Config,
  ) {
    this.env = {
      SUPABASE_URL: config.API_V2_SUPABASE_URL,
      SUPABASE_SECRET_KEY: config.API_V2_SUPABASE_SERVICE_KEY,
      NODE_ENV: config.APP_ENV,
      APP_ENV: config.APP_ENV,
    };
    this.storage = new SupabaseProductImageStorage(this.env);
  }

  async replace(id: string, header: string | string[] | undefined, body: unknown, actor: string) {
    this.rateLimit(actor);
    const expected = parseVersion(header);
    if (!Buffer.isBuffer(body)) throw new ProductImageError('PRODUCT_IMAGE_INVALID_TYPE', 415);
    this.requireStorage();
    if (this.active >= 2) throw new ProductImageError('PRODUCT_IMAGE_BUSY', 429);
    this.active++;
    try {
      await this.reader.read(async (db) => {
        await requireMembership(db, actor);
        const row = (await db.query<{ version: number }>(
          'SELECT version FROM store_products WHERE id=$1', [id],
        )).rows[0];
        if (!row) throw new ProductImageError('PRODUCT_NOT_FOUND', 404);
        if (row.version !== expected) throw new ProductImageError('STALE_PRODUCT_VERSION', 409);
      });
      const bytes = await normalizeProductImage(body);
      return await this.change(id, expected, actor, { path: id + '/' + randomUUID() + '.webp', bytes });
    } catch (error) {
      if (error instanceof CatalogError) throw new ProductImageError(error.code, error.httpStatus);
      if (error instanceof ServiceUnavailableException)
        throw new ProductImageError('PRODUCT_IMAGE_UPDATE_FAILED', 503);
      throw error;
    } finally {
      this.active--;
    }
  }

  async remove(id: string, header: string | string[] | undefined, body: unknown, actor: string) {
    this.rateLimit(actor);
    const expected = parseVersion(header);
    if (body !== undefined) throw new ProductImageError('PRODUCT_IMAGE_BODY_PROHIBITED', 400);
    this.requireStorage();
    try {
      return await this.change(id, expected, actor);
    } catch (error) {
      if (error instanceof ServiceUnavailableException)
        throw new ProductImageError('PRODUCT_IMAGE_UPDATE_FAILED', 503);
      throw error;
    }
  }

  private requireStorage() {
    if (!productImageOrigin(this.env) || !this.env.SUPABASE_SECRET_KEY ||
        /^(replace_me|placeholder)/i.test(this.env.SUPABASE_SECRET_KEY))
      throw new ProductImageError('PRODUCT_IMAGE_STORAGE_UNCONFIGURED', 503);
  }

  private rateLimit(actor: string) {
    const now = Date.now();
    for (const [key, value] of this.windows)
      if (now - value.at >= 60_000) this.windows.delete(key);
    const current = this.windows.get(actor);
    if (current ? current.count >= 12 : this.windows.size >= 2048)
      throw new ProductImageError('PRODUCT_IMAGE_RATE_LIMITED', 429);
    if (current) current.count++;
    else this.windows.set(actor, { at: now, count: 1 });
  }

  private async change(
    id: string,
    expected: number,
    actor: string,
    replacement?: { path: string; bytes: Buffer },
  ) {
    let cleanupPath: string | null = null;
    const path = replacement?.path ?? null;
    try {
      const { oldPath, ...result } = await this.writer.transaction(async (db) => {
        await requireMembership(db, actor);
        const row = (await db.query<{ version: number; website_image_path: string | null }>(
          'SELECT version,website_image_path FROM store_products WHERE id=$1 FOR UPDATE',
          [id],
        )).rows[0];
        if (!row) throw new ProductImageError('PRODUCT_NOT_FOUND', 404);
        if (row.version !== expected) throw new ProductImageError('STALE_PRODUCT_VERSION', 409);
        if (replacement) {
          cleanupPath = replacement.path;
          try {
            await this.storage.upload(replacement.path, replacement.bytes);
          } catch (error) {
            if (error instanceof CatalogError)
              throw new ProductImageError(error.code, error.httpStatus);
            throw error;
          }
        }
        const updated = (await db.query<{ version: number }>(
          'UPDATE store_products SET website_image_path=$2,version=version+1 WHERE id=$1 RETURNING version',
          [id, path],
        )).rows[0]!;
        await db.query(
          `INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata)
           VALUES($1,'store_product',$2,$3,jsonb_build_object('version',$4::integer))`,
          [path ? 'WEBSITE_PRODUCT_IMAGE_REPLACED' : 'WEBSITE_PRODUCT_IMAGE_REMOVED',
            id, actor, updated.version],
        );
        return {
          productId: id,
          websiteImageUrl: productImagePublicUrl(path, id, this.env),
          version: updated.version,
          oldPath: row.website_image_path,
        };
      });
      cleanupPath = oldPath;
      return result;
    } finally {
      if (cleanupPath) await this.cleanup(id, cleanupPath);
    }
  }

  private async cleanup(id: string, path: string) {
    if (!validProductImagePath(path, id)) return;
    try {
      await this.writer.transaction(async (db) => {
        // Lock the product before deciding whether an ambiguous commit published this object.
        await db.query('SELECT id FROM store_products WHERE id=$1 FOR UPDATE', [id]);
        const reference = await db.query('SELECT 1 FROM store_products WHERE website_image_path=$1', [path]);
        if (!reference.rows.length) await this.storage.remove(path);
      });
    } catch {
      this.logger.warn('PRODUCT_IMAGE_CLEANUP_PENDING');
    }
  }
}
