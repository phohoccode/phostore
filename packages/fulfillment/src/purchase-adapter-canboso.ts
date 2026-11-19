import type { SupplierPurchaseAdapter } from './purchase-adapters.js';
import { canbosoPurchaseInputFingerprint } from '@sumistore/sumistore';
import { FulfillmentError } from './read.js';
export const canbosoPurchaseAdapter: SupplierPurchaseAdapter = {
  evidenceReference: 'REQUIRED',
  async assertEligible({ client, order, repo }) {
    const control = (
      await client.query('SELECT enabled FROM canboso_purchase_control WHERE singleton')
    ).rows[0];
    const terms = order.supplier_purchase_snapshot;
    if (
      !control?.enabled ||
      terms?.approved !== true ||
      terms?.currency !== 'VND' ||
      (terms?.version !== 2 &&
        (terms?.productType !== 'account' ||
          Object.entries(terms?.purchaseRequirements ?? {}).some(
            ([name, value]) =>
              ['customerEmail', 'customerAccounts', 'slotMonths'].includes(name) && value === true,
          )))
    )
      throw new FulfillmentError('CANBOSO_INPUT_UI_NOT_READY');
    if (terms?.version === 2) {
      if (
        order.supplier_product_snapshot === 'slot_chatgpt_business' ||
        terms.purchaseRequirements?.slotMonths
      )
        throw new FulfillmentError('CANBOSO_VARIANT_PRICE_UNVERIFIED');
      repo.snapshotInputs(order);
    }
    const offer = (
      await client.query(
        "SELECT enabled FROM supplier_offers WHERE id=$1 AND supplier_id='canboso' AND external_product_id=$2",
        [order.supplier_offer_id, order.supplier_product_snapshot],
      )
    ).rows[0];
    if (!offer?.enabled) throw new FulfillmentError('SUPPLIER_OFFER_DISABLED');
  },
  inputFields({ order, repo }) {
    const terms = order.supplier_purchase_snapshot;
    const requirements = terms?.purchaseRequirements;
    return {
      ...(terms?.productType ? { productType: String(terms.productType) } : {}),
      ...(requirements && typeof requirements === 'object'
        ? { purchaseRequirements: requirements }
        : {}),
      ...repo.snapshotInputs(order),
    };
  },
  fingerprint(input, order, repo) {
    const terms = order.supplier_purchase_snapshot;
    const key = terms?.version === 2 ? repo.options.keyring[terms.inputs?.keyVersion] : undefined;
    if (terms?.version === 2 && !key) throw new FulfillmentError('ENCRYPTION_KEY_UNAVAILABLE');
    return canbosoPurchaseInputFingerprint(input, key);
  },
};
