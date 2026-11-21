import { Injectable } from '@nestjs/common';
import { FulfillmentV2Error } from '../../common/filters/http-errors.js';

/** Metadata only. This phase registers no supplier HTTP transport or queue consumer. */
export class PurchaseCapabilities {
  private readonly suppliers = new Set<string>();
  register(id: string): this {
    if (!/^[a-z][a-z0-9_-]{1,63}$/.test(id) || this.suppliers.has(id))
      throw new Error('V2_PURCHASE_CAPABILITY_INVALID');
    this.suppliers.add(id);
    return this;
  }
  require(id: string) {
    if (!this.suppliers.has(id)) throw new FulfillmentV2Error('SUPPLIER_CAPABILITY_UNAVAILABLE');
    return {
      supplierId: id,
      livePost: false as const,
      automaticPostRetry: false as const,
      providerIdempotency: 'UNVERIFIED' as const,
      providerLookup: 'UNVERIFIED' as const,
    };
  }
  ids() {
    return [...this.suppliers].sort();
  }
}
@Injectable()
export class FulfillmentCapabilities extends PurchaseCapabilities {
  constructor() {
    super();
    for (const id of ['sumistore', 'canboso', 'vuavia']) this.register(id);
  }
}
