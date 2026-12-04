import { lehaiPurchaseInputFingerprint } from '@sumistore/sumistore';
import type { SupplierPurchaseAdapter } from './purchase-adapters.js';
import { FulfillmentError } from './read.js';

const SUPPORTED_LEHAI_TYPES = new Set(['account', 'slot', 'upgrade_account']);

export const lehaiPurchaseAdapter: SupplierPurchaseAdapter = {
  evidenceReference: 'REQUIRED',
  async assertEligible({ client, order, repo }) {
    const control = (
      await client.query('SELECT enabled FROM lehai_purchase_control WHERE singleton')
    ).rows[0];
    if (!control?.enabled) throw new FulfillmentError('LEHAI_PURCHASE_DISABLED');

    const terms = order.supplier_purchase_snapshot;
    const productType = String(terms?.productType ?? '');
    if (
      terms?.version !== 2 ||
      terms?.approved !== true ||
      terms?.currency !== 'VND' ||
      !SUPPORTED_LEHAI_TYPES.has(productType)
    )
      throw new FulfillmentError('LEHAI_INPUT_UI_NOT_READY');

    if (terms.purchaseRequirements?.slotMonths)
      throw new FulfillmentError('LEHAI_VARIANT_PRICE_UNVERIFIED');

    repo.snapshotInputs(order);

    const offer = (
      await client.query(
        `SELECT enabled FROM supplier_offers
         WHERE id=$1 AND supplier_id='lehai' AND external_product_id=$2
           AND price_currency='VND' AND COALESCE(product_type,'') IN ('account','slot','upgrade_account')
           AND COALESCE(metadata->>'unsupportedReason','')=''`,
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
    return lehaiPurchaseInputFingerprint(input, key);
  },
};
