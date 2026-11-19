import type { SupplierPurchaseAdapter } from './purchase-adapters.js';
import { standardPurchaseFingerprint } from './purchase-adapters.js';
import { FulfillmentError } from './read.js';
export const vuaviaPurchaseAdapter: SupplierPurchaseAdapter = {
  evidenceReference: 'REQUIRED',
  async assertEligible({ client, order, policy }) {
    const gate = (
      await client.query(
        `SELECT 1 FROM vuavia_purchase_control pc
      JOIN supplier_offers f ON f.id=$1 AND f.supplier_id='vuavia' AND f.external_product_id=$2
      WHERE pc.singleton AND pc.enabled AND pc.currency_verified AND f.enabled
        AND f.price_currency='VND' AND COALESCE(f.metadata->>'deliveryType','') IN ('AUTO','MANUAL')`,
        [order.supplier_offer_id, order.supplier_product_snapshot],
      )
    ).rowCount;
    if (
      !gate ||
      (policy.requiresApproval &&
        (order.supplier_purchase_snapshot?.approved !== true ||
          order.supplier_purchase_snapshot?.currency !== 'VND'))
    )
      throw new FulfillmentError(policy.purchaseDisabledReason ?? 'SUPPLIER_PURCHASE_DISABLED');
  },
  inputFields: () => ({}),
  fingerprint: standardPurchaseFingerprint,
};
