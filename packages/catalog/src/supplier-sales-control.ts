import type { SupplierApproval, SupplierSalesControlDto } from '@sumistore/contracts';
import { isSupplierId } from '@sumistore/contracts';
import { CatalogError } from './sync-types.js';

/** Runtime registered id; implementations are discovered through the map. */
export type ManagedSupplierId = string;

/** Common operator contract. Provider-specific gates stay inside each adapter. */
export type SupplierSalesControlAdapter = {
  status(): Promise<SupplierSalesControlDto>;
  enable(actor: string, approval?: SupplierApproval): Promise<SupplierSalesControlDto>;
  disable(actor: string): Promise<SupplierSalesControlDto>;
  requiresOwnerApproval?: boolean;
};

/** Shared operator switch for every supplier source. */
export class SupplierSalesControl {
  private readonly controls = new Map<string, SupplierSalesControlAdapter>();

  constructor(adapters: Iterable<readonly [string, SupplierSalesControlAdapter]> = []) {
    for (const [supplierId, adapter] of adapters) this.register(supplierId, adapter);
  }

  /** Add a supplier implementation without changing the dispatch methods. */
  register(supplierId: string, adapter: SupplierSalesControlAdapter): this {
    if (!isSupplierId(supplierId)) throw new CatalogError('INVALID_SUPPLIER_ID', 400);
    if (this.controls.has(supplierId))
      throw new CatalogError('SUPPLIER_SALES_CONTROL_ALREADY_REGISTERED', 409);
    this.controls.set(supplierId, adapter);
    return this;
  }

  supports(supplierId: string): boolean {
    return this.controls.has(supplierId);
  }

  requiresOwnerApproval(supplierId: string): boolean {
    return this.controls.get(supplierId)?.requiresOwnerApproval === true;
  }

  private controlFor(supplierId: string): SupplierSalesControlAdapter {
    const control = this.controls.get(supplierId);
    if (!control) throw new CatalogError('SUPPLIER_SALES_CONTROL_UNAVAILABLE', 503);
    return control;
  }

  async status(supplierId: string): Promise<SupplierSalesControlDto> {
    return this.controlFor(supplierId).status();
  }

  async enable(
    supplierId: string,
    actor: string,
    approval?: SupplierApproval,
  ): Promise<SupplierSalesControlDto> {
    return this.controlFor(supplierId).enable(actor, approval);
  }

  async disable(supplierId: string, actor: string): Promise<SupplierSalesControlDto> {
    return this.controlFor(supplierId).disable(actor);
  }
}
