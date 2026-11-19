import { CatalogError } from '@sumistore/catalog';
import type { CatalogSupplierId, SupplierSalesAction } from '@sumistore/contracts';
import type { CatalogApi } from './catalog-route-context.js';
import { createSupplierOperations } from './supplier-operations.js';

/** Application policy for supplier capabilities, independent of HTTP requests/replies. */
export function createCatalogSupplierService(api: CatalogApi) {
  const operations = api.supplierOperations ?? createSupplierOperations(api);
  return {
    health: (supplierId: CatalogSupplierId) => operations.health(supplierId),
    sync: (supplierId: CatalogSupplierId, actor: string) => operations.sync(supplierId, actor),
    async changeSales(
      supplierId: CatalogSupplierId,
      { action, approval }: SupplierSalesAction,
      actor: { subject: string; role: 'admin' | 'owner' },
    ) {
      const control = operations.sales(supplierId);
      if (approval && !control.requiresOwnerApproval)
        throw new CatalogError('INVALID_SALES_ACTION', 400);
      if (control.requiresOwnerApproval && action === 'enable' && actor.role !== 'owner')
        throw new CatalogError('OWNER_REQUIRED', 403);
      return action === 'enable'
        ? control.enable(actor.subject, approval)
        : control.disable(actor.subject);
    },
  };
}
