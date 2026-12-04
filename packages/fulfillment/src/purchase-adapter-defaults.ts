import { SupplierPurchaseAdapters, standardPurchaseFingerprint } from './purchase-adapters.js';
import { canbosoPurchaseAdapter } from './purchase-adapter-canboso.js';
import { nghienaiPurchaseAdapter } from './purchase-adapter-nghienai.js';
import { lehaiPurchaseAdapter } from './purchase-adapter-lehai.js';
import { vuaviaPurchaseAdapter } from './purchase-adapter-vuavia.js';
/** Composition only: new providers register here or inject a registry through FulfillmentOptions. */
export function createDefaultPurchaseAdapters(): SupplierPurchaseAdapters {
  return new SupplierPurchaseAdapters()
    .register('sumistore', {
      evidenceReference: 'WHEN_KNOWN',
      assertEligible: async () => {},
      inputFields: () => ({}),
      fingerprint: standardPurchaseFingerprint,
    })
    .register('canboso', canbosoPurchaseAdapter)
    .register('vuavia', vuaviaPurchaseAdapter)
    .register('nghienai', nghienaiPurchaseAdapter)
    .register('lehai', lehaiPurchaseAdapter);
}
