import type { Pool } from 'pg';
import type { CatalogSupplierId } from '@sumistore/contracts';
import { CatalogError } from './sync-types.js';

/** Store registry cache only; operational adapter capabilities are validated separately. */
export class CatalogSupplierRegistry {
  private supplierIdsCache: { expiresAt: number; ids: Set<string> } | null = null;
  constructor(private readonly pool: Pick<Pool, 'query'>) {}
  /** Registry: supplier ids known to the store. The authority for fail-closed validation. */
  async knownSupplierIds(): Promise<CatalogSupplierId[]> {
    const now = Date.now();
    if (!this.supplierIdsCache || this.supplierIdsCache.expiresAt <= now) {
      const rows = await this.pool.query(`SELECT id FROM suppliers ORDER BY id`);
      this.supplierIdsCache = {
        expiresAt: now + 30_000,
        ids: new Set(rows.rows.map((r) => String(r.id))),
      };
    }
    return [...this.supplierIdsCache.ids].sort() as CatalogSupplierId[];
  }
  /** True only when a well-formed id is registered. Unknown ids fail closed (no SumiStore fallback). */
  async supplierKnown(id: CatalogSupplierId): Promise<boolean> {
    const ids = await this.knownSupplierIds();
    return ids.includes(id);
  }
  /** Reject any well-formed id that is not in the registry, fail-closed. */
  async requireKnownSupplier(id: CatalogSupplierId): Promise<CatalogSupplierId> {
    if (!(await this.supplierKnown(id))) throw new CatalogError('INVALID_SUPPLIER_ID', 400);
    return id;
  }
}
