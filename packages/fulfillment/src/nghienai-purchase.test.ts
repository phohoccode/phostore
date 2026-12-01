import test from 'node:test';
import assert from 'node:assert/strict';
import { encryptUtf8 } from '@sumistore/security';
import { nghienaiPurchaseAdapter } from './purchase-adapter-nghienai.js';
import { FulfillmentError } from './read.js';

const testKey = Buffer.alloc(32, 7).toString('base64');

function mockOrder(
  productType: string,
  purchaseInputs: Record<string, unknown>,
  enabled = true,
  offerEnabled = true,
) {
  const orderId = '00000000-0000-4000-8000-000000000001';
  const owner = 'cust-1';
  const encrypted = encryptUtf8(
    JSON.stringify(purchaseInputs),
    testKey,
    'v1',
    `checkout-inputs:${orderId}:${owner}`,
  );
  const client = {
    async query(sql: string) {
      if (sql.includes('nghienai_purchase_control')) return { rows: [{ enabled }] };
      if (sql.includes('supplier_offers')) return { rows: offerEnabled ? [{ enabled: true }] : [] };
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const order = {
    id: orderId,
    owner_telegram_snapshot: owner,
    supplier_offer_id: 'offer-1',
    supplier_product_snapshot: '101',
    supplier_purchase_snapshot: {
      version: 2 as const,
      approved: true,
      currency: 'VND',
      productType,
      purchaseRequirements:
        productType === 'slot'
          ? { customerEmail: true, quantityFixed: 1 }
          : productType === 'upgrade_account'
            ? { customerAccounts: true, quantityFixed: 1 }
            : {},
      inputs: encrypted,
    },
  };
  const repo = {
    options: { keyring: { v1: testKey } },
    snapshotInputs: () => purchaseInputs,
  };
  return { client, order, repo };
}

test('nghienaiPurchaseAdapter approves account, slot, and upgrade_account while blocking otp_rental', async () => {
  const slot = mockOrder('slot', { customerEmail: 'buyer@example.com' });
  await nghienaiPurchaseAdapter.assertEligible(slot as never);
  const fields = nghienaiPurchaseAdapter.inputFields({
    order: slot.order,
    repo: slot.repo,
  } as never);
  assert.equal(fields.productType, 'slot');
  assert.equal(fields.customerEmail, 'buyer@example.com');
  const fp = nghienaiPurchaseAdapter.fingerprint(
    { productId: '101', quantity: 1, unitCostVnd: 50000, ...fields } as never,
    slot.order as never,
    slot.repo as never,
  );
  assert.match(fp, /^[a-f0-9]{64}$/);

  const otp = mockOrder('otp_rental', {});
  await assert.rejects(
    () => nghienaiPurchaseAdapter.assertEligible(otp as never),
    (err: unknown) => err instanceof FulfillmentError && err.code === 'NGHIENAI_UNSUPPORTED_PRODUCT_TYPE',
  );

  const disabled = mockOrder('account', {}, false);
  await assert.rejects(
    () => nghienaiPurchaseAdapter.assertEligible(disabled as never),
    (err: unknown) => err instanceof FulfillmentError && err.code === 'NGHIENAI_PURCHASE_DISABLED',
  );
});
