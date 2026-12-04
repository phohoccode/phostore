import type { PurchaseInputs, PurchaseRequirements } from './catalog.js';

export type PurchaseValidationContext = {
  supplierId: string;
  externalProductId: string;
  productType: string | null | undefined;
  purchaseRequirements: PurchaseRequirements | null | undefined;
  quantity: number;
};

export type PurchaseValidation =
  | { ok: true; inputs: PurchaseInputs | undefined }
  | { ok: false; code: string };

/** Trim only transport whitespace; never lowercase or otherwise rewrite a user account. */
export function normalizePurchaseInputs(value: PurchaseInputs | undefined): PurchaseInputs | undefined {
  if (!value) return undefined;
  const inputs: PurchaseInputs = {};
  if (value.customerEmail !== undefined) inputs.customerEmail = value.customerEmail.trim();
  if (value.slotMonths !== undefined) inputs.slotMonths = value.slotMonths;
  if (value.customerAccounts !== undefined)
    inputs.customerAccounts = value.customerAccounts.map((account) => account.trim());
  return Object.keys(inputs).length ? inputs : undefined;
}

/**
 * Shared server-side rules for a locked catalog snapshot. API code performs
 * strict shape/size parsing; this function applies supplier/product semantics.
 */
export function validatePurchaseInputs(
  context: PurchaseValidationContext,
  raw: PurchaseInputs | undefined,
): PurchaseValidation {
  const inputs = normalizePurchaseInputs(raw);
  const hasAny = Boolean(inputs && Object.keys(inputs).length);
  if (context.quantity < 1 || !Number.isSafeInteger(context.quantity))
    return { ok: false, code: 'INVALID_QUANTITY' };
  if (
    context.supplierId !== 'canboso' &&
    context.supplierId !== 'nghienai' &&
    context.supplierId !== 'lehai'
  )
    return hasAny ? { ok: false, code: 'PURCHASE_INPUT_NOT_APPLICABLE' } : { ok: true, inputs };

  const type = (context.productType || '').trim().toLowerCase();
  if (!['account', 'slot', 'upgrade_account'].includes(type))
    return { ok: false, code: 'UNSUPPORTED_PRODUCT_TYPE' };
  const requirements = context.purchaseRequirements || {};
  const isBusiness =
    context.supplierId === 'canboso' && context.externalProductId === 'slot_chatgpt_business';
  // PurchaseRequest describes catalog slot email and quantity=1 explicitly.
  const needEmail = Boolean(requirements.customerEmail || type === 'slot' || isBusiness);
  const needMonths = Boolean(requirements.slotMonths || isBusiness);
  const needAccounts = Boolean(requirements.customerAccounts || type === 'upgrade_account');

  if ((type === 'slot' || isBusiness) && context.quantity !== 1)
    return { ok: false, code: 'QUANTITY_FIXED_MISMATCH' };
  if (type !== 'slot' && type !== 'upgrade_account' && requirements.quantityFixed !== undefined && context.quantity !== requirements.quantityFixed)
    return { ok: false, code: 'QUANTITY_FIXED_MISMATCH' };

  if (!inputs && (needEmail || needMonths || needAccounts)) return { ok: false, code: 'PURCHASE_INPUT_REQUIRED' };
  if (!inputs) return { ok: true, inputs };
  if (inputs.customerEmail !== undefined &&
      (inputs.customerEmail.length < 3 || inputs.customerEmail.length > 320 ||
       !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inputs.customerEmail)))
    return { ok: false, code: 'INVALID_CUSTOMER_EMAIL' };
  if (needEmail && !inputs.customerEmail) return { ok: false, code: 'PURCHASE_INPUT_REQUIRED' };
  if (!needEmail && inputs.customerEmail !== undefined) return { ok: false, code: 'PURCHASE_INPUT_NOT_APPLICABLE' };

  if (inputs.slotMonths !== undefined && (!Number.isSafeInteger(inputs.slotMonths) || inputs.slotMonths < 1 || inputs.slotMonths > 120))
    return { ok: false, code: 'INVALID_SLOT_MONTHS' };
  if (needMonths) {
    if (inputs.slotMonths === undefined) return { ok: false, code: 'PURCHASE_INPUT_REQUIRED' };
    if (!requirements.allowedMonths?.length || !requirements.allowedMonths.includes(inputs.slotMonths))
      return { ok: false, code: 'SLOT_MONTHS_UNVERIFIED' };
  } else if (inputs.slotMonths !== undefined) return { ok: false, code: 'PURCHASE_INPUT_NOT_APPLICABLE' };

  if (inputs.customerAccounts !== undefined) {
    if (inputs.customerAccounts.length > 100 || inputs.customerAccounts.some((x) => !x || x.length > 500))
      return { ok: false, code: 'INVALID_CUSTOMER_ACCOUNTS' };
    if (
      requirements.customerAccountEmailFormat &&
      inputs.customerAccounts.some(
        (x) => x.length < 3 || x.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x),
      )
    )
      return { ok: false, code: 'INVALID_CUSTOMER_EMAIL' };
    const folded = inputs.customerAccounts.map((x) => x.toLocaleLowerCase());
    if (new Set(folded).size !== folded.length) return { ok: false, code: 'DUPLICATE_CUSTOMER_ACCOUNTS' };
  }
  if (needAccounts) {
    if (!inputs.customerAccounts || inputs.customerAccounts.length !== context.quantity)
      return { ok: false, code: 'CUSTOMER_ACCOUNTS_QUANTITY_MISMATCH' };
    if (requirements.quantityFixed !== undefined && context.quantity !== requirements.quantityFixed)
      return { ok: false, code: 'QUANTITY_FIXED_MISMATCH' };
  } else if (inputs.customerAccounts !== undefined)
    return { ok: false, code: 'PURCHASE_INPUT_NOT_APPLICABLE' };
  if (requirements.quantityFixed !== undefined && context.quantity !== requirements.quantityFixed)
    return { ok: false, code: 'QUANTITY_FIXED_MISMATCH' };
  return { ok: true, inputs };
}
