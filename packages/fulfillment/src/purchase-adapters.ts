import type { PoolClient } from 'pg';
import type { PurchaseInput, SupplierPurchasePolicy } from '@sumistore/sumistore';
import { isSupplierId } from '@sumistore/contracts';
import type { FulfillmentRepository } from './fulfillment-repository.js';
import type { Row } from './fulfillment-types.js';
import { digest, FulfillmentError } from './read.js';

export type PurchaseAdapterContext = {
  repo: FulfillmentRepository;
  order: Row;
  policy: SupplierPurchasePolicy;
};
/** Provider-specific gates and immutable request semantics; no purchase POST is permitted here. */
export type SupplierPurchaseAdapter = {
  /** Missing reference is allowed only when the provider authenticates exact original request identity. */
  evidenceReference: 'REQUIRED' | 'WHEN_KNOWN';
  assertEligible(context: PurchaseAdapterContext & { client: PoolClient }): Promise<void>;
  inputFields(
    context: PurchaseAdapterContext,
  ): Pick<
    PurchaseInput,
    'productType' | 'customerEmail' | 'customerAccounts' | 'slotMonths' | 'purchaseRequirements'
  >;
  fingerprint(input: PurchaseInput, order: Row, repo: FulfillmentRepository): string;
};
export class SupplierPurchaseAdapters {
  private readonly adapters = new Map<string, SupplierPurchaseAdapter>();
  register(id: string, adapter: SupplierPurchaseAdapter): this {
    if (!isSupplierId(id)) throw new FulfillmentError('INVALID_SUPPLIER_ID');
    if (this.adapters.has(id)) throw new FulfillmentError('SUPPLIER_PURCHASE_ADAPTER_DUPLICATE');
    this.adapters.set(id, adapter);
    return this;
  }
  require(id: string): SupplierPurchaseAdapter {
    const adapter = this.adapters.get(id);
    if (!adapter) throw new FulfillmentError('SUPPLIER_FULFILLMENT_CAPABILITY_UNAVAILABLE');
    return adapter;
  }
}
export function standardPurchaseFingerprint(input: PurchaseInput, order: Row): string {
  return digest(
    JSON.stringify({
      supplierId: order.supplier_id,
      productId: input.productId,
      quantity: input.quantity,
      partnerRef: input.partnerRef,
      unitCostVnd: input.unitCostVnd,
    }),
  );
}
/** Explicit reusable capability for sources with ordinary VND offers and no customer input. */
export const standardOfferPurchaseAdapter: SupplierPurchaseAdapter = {
  evidenceReference: 'REQUIRED',
  async assertEligible({ client, order }) {
    const offer = await client.query(
      'SELECT 1 FROM supplier_offers WHERE id=$1 AND supplier_id=$2 AND external_product_id=$3 AND enabled',
      [order.supplier_offer_id, order.supplier_id, order.supplier_product_snapshot],
    );
    if (!offer.rowCount) throw new FulfillmentError('SUPPLIER_OFFER_DISABLED');
  },
  inputFields: () => ({}),
  fingerprint: standardPurchaseFingerprint,
};
