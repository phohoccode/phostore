import type { PurchaseCapabilities } from './fulfillment-registry.js';

export type SupplierCapabilityFixture = {
  supplierId: 'sumistore' | 'canboso' | 'vuavia';
  post: false;
  lookup: 'UNVERIFIED';
  idempotency: 'UNVERIFIED';
};

/** Contract fixtures make provider uncertainty explicit without opening sockets. */
export const supplierCapabilityFixtures: readonly SupplierCapabilityFixture[] = [
  { supplierId: 'sumistore', post: false, lookup: 'UNVERIFIED', idempotency: 'UNVERIFIED' },
  { supplierId: 'canboso', post: false, lookup: 'UNVERIFIED', idempotency: 'UNVERIFIED' },
  { supplierId: 'vuavia', post: false, lookup: 'UNVERIFIED', idempotency: 'UNVERIFIED' },
];

export function dispatchApproval(capabilities: ReturnType<PurchaseCapabilities['require']>) {
  return (
    (capabilities.livePost as boolean) &&
    (capabilities.providerIdempotency as string) === 'VERIFIED'
  );
}
