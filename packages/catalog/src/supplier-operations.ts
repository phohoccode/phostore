import type { CatalogSupplierHealth, CatalogSupplierSyncResult } from '@sumistore/contracts';
import { isSupplierId } from '@sumistore/contracts';
import { CatalogError } from './sync-types.js';
import type { SupplierSalesControlAdapter } from './supplier-sales-control.js';

export type SupplierOperationsAdapter = {
  health?: () => Promise<CatalogSupplierHealth>;
  sync?: (actor: string) => Promise<CatalogSupplierSyncResult>;
  sales?: SupplierSalesControlAdapter;
};

/** Explicit capability registration; a DB supplier row alone grants no operations. */
export class SupplierOperationsRegistry {
  private readonly adapters = new Map<string, SupplierOperationsAdapter>();

  register(id: string, adapter: SupplierOperationsAdapter): this {
    if (!isSupplierId(id)) throw new CatalogError('INVALID_SUPPLIER_ID', 400);
    if (this.adapters.has(id))
      throw new CatalogError('SUPPLIER_OPERATIONS_ALREADY_REGISTERED', 409);
    this.adapters.set(id, adapter);
    return this;
  }

  async health(id: string): Promise<CatalogSupplierHealth> {
    const adapter = this.adapters.get(id);
    if (!adapter?.health) throw new CatalogError('SUPPLIER_HEALTH_UNAVAILABLE', 503);
    const health = await adapter.health();
    if (health.supplierId !== id)
      throw new CatalogError('SUPPLIER_OPERATION_IDENTITY_MISMATCH', 503);
    return { ...health, ...(adapter.sales ? { sales: await adapter.sales.status() } : {}) };
  }

  async sync(id: string, actor: string): Promise<CatalogSupplierSyncResult> {
    const adapter = this.adapters.get(id);
    if (!adapter?.sync) throw new CatalogError('SUPPLIER_SYNC_UNAVAILABLE', 503);
    const result = await adapter.sync(actor);
    if (
      result.supplierId !== id ||
      (result.mode === 'SNAPSHOT' && result.snapshot.supplier_id !== id)
    )
      throw new CatalogError('SUPPLIER_OPERATION_IDENTITY_MISMATCH', 503);
    return result;
  }

  sales(id: string): SupplierSalesControlAdapter {
    const sales = this.adapters.get(id)?.sales;
    if (!sales) throw new CatalogError('SUPPLIER_SALES_CONTROL_UNAVAILABLE', 503);
    return sales;
  }
}
