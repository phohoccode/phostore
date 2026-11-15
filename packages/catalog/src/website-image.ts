import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import type { Pool, PoolClient } from 'pg';
import type { CatalogProductImageDto } from '@sumistore/contracts';
import { CatalogError } from './sync.js';
import {
  PRODUCT_IMAGE_MAX_BYTES,
  productImagePublicUrl,
  validProductImagePath,
  type ProductImageStorage,
} from './website-image-storage.js';

const MAX_PIXELS = 16_000_000;
const MAX_DIMENSION = 8192;

function completeJpeg(bytes: Buffer): boolean {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return false;
  let offset = 2;
  while (offset < bytes.length) {
    if (bytes[offset++] !== 0xff) return false;
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    if (marker === 0xd9) return offset === bytes.length;
    if (
      marker === undefined ||
      marker === 0 ||
      marker === 0xd8 ||
      marker === 1 ||
      (marker >= 0xd0 && marker <= 0xd7) ||
      offset + 2 > bytes.length
    )
      return false;
    const length = bytes.readUInt16BE(offset);
    if (length < 2 || offset + length > bytes.length) return false;
    offset += length;
    if (marker === 0xda) {
      // Entropy-coded scan: FF00 is escaped data, FFD0..D7 are restart markers.
      while (offset < bytes.length) {
        if (bytes[offset] !== 0xff) {
          offset++;
          continue;
        }
        let next = offset + 1;
        while (bytes[next] === 0xff) next++;
        const value = bytes[next];
        if (value === 0 || (value !== undefined && value >= 0xd0 && value <= 0xd7)) {
          offset = next + 1;
          continue;
        }
        break;
      }
    }
  }
  return false;
}

/** Check full container boundaries before decode; trailing polyglot content is rejected. */
function imageFormat(bytes: Buffer): 'jpeg' | 'png' | 'webp' {
  if (completeJpeg(bytes)) return 'jpeg';
  if (bytes.length >= 20 && bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) {
    let offset = 8;
    while (offset + 12 <= bytes.length) {
      const length = bytes.readUInt32BE(offset);
      const type = bytes.toString('ascii', offset + 4, offset + 8);
      if (length > bytes.length - offset - 12 || ['acTL', 'fcTL', 'fdAT'].includes(type)) break;
      offset += length + 12;
      if (type === 'IEND') {
        if (length === 0 && offset === bytes.length) return 'png';
        break;
      }
    }
  }
  if (
    bytes.length >= 20 &&
    bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP' &&
    bytes.readUInt32LE(4) + 8 === bytes.length
  ) {
    let offset = 12;
    while (offset + 8 <= bytes.length) {
      const type = bytes.toString('ascii', offset, offset + 4);
      const size = bytes.readUInt32LE(offset + 4);
      if (
        !['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ICCP', 'EXIF', 'XMP '].includes(type) ||
        size > bytes.length - offset - 8
      )
        break;
      offset += 8 + size + (size % 2);
      if (offset === bytes.length) return 'webp';
    }
  }
  throw new CatalogError('PRODUCT_IMAGE_INVALID_TYPE', 415);
}

export async function normalizeProductImage(bytes: Buffer): Promise<Buffer> {
  if (!bytes.length) throw new CatalogError('PRODUCT_IMAGE_INVALID', 400);
  if (bytes.length > PRODUCT_IMAGE_MAX_BYTES)
    throw new CatalogError('PRODUCT_IMAGE_TOO_LARGE', 413);
  const format = imageFormat(bytes);
  try {
    const image = sharp(bytes, {
      failOn: 'warning',
      limitInputPixels: MAX_PIXELS,
      sequentialRead: true,
    });
    const meta = await image.metadata();
    if (
      meta.format !== format ||
      !meta.width ||
      !meta.height ||
      meta.width > MAX_DIMENSION ||
      meta.height > MAX_DIMENSION ||
      meta.width * meta.height > MAX_PIXELS ||
      (meta.pages ?? 1) !== 1
    )
      throw new Error();
    // Re-encoding strips metadata and any non-pixel payload. Never use withMetadata/keepMetadata.
    const output = await image
      .rotate()
      .resize({
        width: 1200,
        height: 1200,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 85, effort: 4 })
      .toBuffer();
    if (output.length > PRODUCT_IMAGE_MAX_BYTES) throw new Error();
    return output;
  } catch {
    throw new CatalogError('PRODUCT_IMAGE_INVALID', 400);
  }
}

export class ProductWebsiteImages {
  private active = 0;
  constructor(
    private readonly pool: Pool,
    private readonly storage: ProductImageStorage,
    private readonly env: NodeJS.ProcessEnv = process.env,
  ) {}

  async replace(
    id: string,
    version: number,
    input: Buffer,
    actor: string,
  ): Promise<CatalogProductImageDto> {
    if (this.active >= 2) throw new CatalogError('PRODUCT_IMAGE_BUSY', 429);
    this.active++;
    try {
      // Validate existence/version before expensive decode or any Storage writes.
      const current = (
        await this.pool.query('SELECT version FROM store_products WHERE id=$1', [id])
      ).rows[0];
      if (!current) throw new CatalogError('PRODUCT_NOT_FOUND', 404);
      if (current.version !== version) throw new CatalogError('STALE_PRODUCT_VERSION');
      const bytes = await normalizeProductImage(input);
      const path = `${id}/${randomUUID()}.webp`;
      const url = productImagePublicUrl(path, id, this.env);
      if (!url) throw new CatalogError('PRODUCT_IMAGE_STORAGE_UNCONFIGURED', 503);
      return await this.change(id, version, path, actor, bytes);
    } finally {
      this.active--;
    }
  }

  async remove(id: string, version: number, actor: string): Promise<CatalogProductImageDto> {
    return this.change(id, version, null, actor);
  }

  private async change(
    id: string,
    version: number,
    path: string | null,
    actor: string,
    bytes?: Buffer,
  ) {
    const c = await this.pool.connect();
    let old: string | null = null;
    let uploadAttempted = false;
    try {
      await c.query('BEGIN');
      const row = (
        await c.query(
          'SELECT website_image_path,version FROM store_products WHERE id=$1 FOR UPDATE',
          [id],
        )
      ).rows[0];
      if (!row) throw new CatalogError('PRODUCT_NOT_FOUND', 404);
      if (row.version !== version) throw new CatalogError('STALE_PRODUCT_VERSION');
      old = row.website_image_path as string | null;
      if (path && bytes) {
        uploadAttempted = true;
        await this.storage.upload(path, bytes);
      }
      const updated = (
        await c.query(
          'UPDATE store_products SET website_image_path=$2,version=version+1 WHERE id=$1 RETURNING version',
          [id, path],
        )
      ).rows[0]!;
      await c.query(
        `INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata)
         VALUES($1,'store_product',$2,$3,jsonb_build_object('version',$4::integer))`,
        [
          path ? 'WEBSITE_PRODUCT_IMAGE_REPLACED' : 'WEBSITE_PRODUCT_IMAGE_REMOVED',
          id,
          actor,
          updated.version,
        ],
      );
      await c.query('COMMIT');
      return {
        productId: id,
        websiteImageUrl: productImagePublicUrl(path, id, this.env),
        version: Number(updated.version),
      };
    } catch (error) {
      await c.query('ROLLBACK').catch(() => {});
      // Never delete on an assumed rollback: a lost COMMIT response may mean the new path is live.
      // Cleanup below reacquires a row lock and checks the authoritative reference first.
      if (uploadAttempted && path) old = path;
      else old = null;
      if (error instanceof CatalogError) throw error;
      throw new CatalogError('PRODUCT_IMAGE_UPDATE_FAILED', 503);
    } finally {
      c.release();
      if (old) await this.cleanup(id, old);
    }
  }

  private async cleanup(id: string, path: string) {
    if (!validProductImagePath(path, id)) return;
    let c: PoolClient | undefined;
    try {
      c = await this.pool.connect();
      await c.query('BEGIN');
      // Wait for any ambiguous commit and concurrent replacement to settle.
      await c.query('SELECT id FROM store_products WHERE id=$1 FOR UPDATE', [id]);
      const referenced = await c.query('SELECT 1 FROM store_products WHERE website_image_path=$1', [
        path,
      ]);
      if (!referenced.rowCount) await this.storage.remove(path);
      await c.query('COMMIT');
    } catch {
      await c?.query('ROLLBACK').catch(() => {});
      // Retain an orphan for operator cleanup; never make a successful DB update look failed.
      console.warn(
        JSON.stringify({ service: 'product-image', code: 'PRODUCT_IMAGE_CLEANUP_PENDING' }),
      );
    } finally {
      c?.release();
    }
  }
}
