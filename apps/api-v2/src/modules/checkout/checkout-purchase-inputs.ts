import { createHmac } from 'node:crypto';
import { HttpException } from '@nestjs/common';
import { validatePurchaseInputs, type PurchaseInputs, type PurchaseRequirements } from '@sumistore/contracts';
import { parsePurchaseInputs } from '@sumistore/payments';
import { decryptUtf8, encryptUtf8, fulfillmentKey, type EncryptedValue } from '@sumistore/security';
import type { ApiV2Config } from '../../common/config/config.js';
import type { ReadExecutor } from '../../common/database/database.service.js';
import { fulfillmentKeyring } from '../fulfillment/fulfillment-keyring.js';
import { CheckoutError } from '../../common/filters/http-errors.js';

type Terms = {
  supplierId: string;
  externalProductId: string;
  productType: string;
  purchaseRequirements: unknown;
};

export function validateCheckoutPurchaseInputs(
  config: ApiV2Config, binding: Terms, quantity: number, inputs: PurchaseInputs | undefined,
) {
  const requirements = binding.purchaseRequirements as PurchaseRequirements | null;
  const validated = validatePurchaseInputs({ ...binding, quantity, purchaseRequirements: requirements }, inputs);
  if (!validated.ok) throw new HttpException(validated.code, 422);
  if (binding.supplierId === 'canboso' &&
      (binding.externalProductId === 'slot_chatgpt_business' || requirements?.slotMonths || inputs?.slotMonths !== undefined))
    throw new HttpException('CANBOSO_VARIANT_PRICE_UNVERIFIED', 422);
  if (binding.supplierId !== 'canboso' && binding.productType !== 'account')
    throw new HttpException('UNSUPPORTED_PRODUCT_TYPE', 422);
  if (validated.inputs && !config.API_V2_FULFILLMENT_ENABLED)
    throw new HttpException('PURCHASE_INPUT_ENCRYPTION_UNAVAILABLE', 503);
  return validated.inputs;
}

export function purchaseInputFingerprint(config: ApiV2Config, inputs: PurchaseInputs | undefined) {
  if (!inputs) return undefined;
  if (!config.API_V2_CHECKOUT_QUOTE_SECRET) throw new CheckoutError('CHECKOUT_DISABLED');
  return createHmac('sha256', config.API_V2_CHECKOUT_QUOTE_SECRET)
    .update('api-v2:checkout-inputs:v1:' + JSON.stringify(inputs)).digest('hex');
}

function associatedData(intentId: string, customerId: string) {
  return JSON.stringify(['api-v2:checkout-inputs:v1', intentId, customerId]);
}

export async function storePurchaseInputs(
  db: ReadExecutor, config: ApiV2Config, intentId: string, customerId: string, inputs: PurchaseInputs,
) {
  const { keyring, currentKeyVersion } = fulfillmentKeyring(config);
  const sealed = encryptUtf8(JSON.stringify(inputs), fulfillmentKey(keyring, currentKeyVersion),
    currentKeyVersion, associatedData(intentId, customerId));
  await db.query('INSERT INTO api_v2_checkout_purchase_inputs(intent_id,sealed) VALUES($1,$2::jsonb)',
    [intentId, JSON.stringify(sealed)]);
}

export async function readPurchaseInputs(
  db: ReadExecutor, config: ApiV2Config, intentId: string, customerId: string,
) {
  const row = (await db.query<{ sealed: EncryptedValue }>(
    'SELECT sealed FROM api_v2_checkout_purchase_inputs WHERE intent_id=$1', [intentId],
  )).rows[0];
  if (!row) return undefined;
  try {
    const { keyring } = fulfillmentKeyring(config);
    const plaintext = decryptUtf8(row.sealed, fulfillmentKey(keyring, row.sealed.keyVersion),
      associatedData(intentId, customerId));
    const inputs = parsePurchaseInputs(JSON.parse(plaintext));
    if (inputs) return inputs;
  } catch {
    throw new HttpException('PURCHASE_INPUT_UNREADABLE', 422);
  }
  throw new HttpException('PURCHASE_INPUT_UNREADABLE', 422);
}
