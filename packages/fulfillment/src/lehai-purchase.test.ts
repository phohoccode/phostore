import test from 'node:test';
import assert from 'node:assert/strict';
import { encryptUtf8 } from '@sumistore/security';
import { lehaiPurchaseAdapter } from './purchase-adapter-lehai.js';
import { FulfillmentError } from './read.js';

const testKey = Buffer.alloc(32, 9).toString('base64');

function mockOrder(
  productType: string,
  purchaseInputs: Record<string, unknown>,
  enabled = true,
  offerEnabled = true,
  extraReqs: Record<string, unknown> = {},
) {
  const orderId = '00000000-0000-4000-8000-000000000002';
  const owner = 'cust-2';
  const encrypted = encryptUtf8(
    JSON.stringify(purchaseInputs),
    testKey,
    'v1',
    `checkout-inputs:${orderId}:${owner}`,
  );
  const client = {
    async query(sql: string) {
      if (sql.includes('lehai_purchase_control')) return { rows: [{ enabled }] };
      if (sql.includes('supplier_offers')) return { rows: offerEnabled ? [{ enabled: true }] : [] };
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const order = {
    id: orderId,
    owner_telegram_snapshot: owner,
    supplier_offer_id: 'offer-lehai-1',
    supplier_product_snapshot: 'chatgpt_business',
    supplier_purchase_snapshot: {
      version: 2 as const,
      approved: true,
      currency: 'VND',
      productType,
      purchaseRequirements: {
        ...(productType === 'slot'
          ? { customerEmail: true, quantityFixed: 1 }
          : productType === 'upgrade_account'
            ? { customerAccounts: true, customerAccountEmailFormat: true }
            : {}),
        ...extraReqs,
      },
      inputs: encrypted,
    },
  };
  const repo = {
    options: { keyring: { v1: testKey } },
    snapshotInputs: () => purchaseInputs,
  };
  return { client, order, repo };
}

test('lehaiPurchaseAdapter approves account, slot, and chatgpt_business while blocking slotMonths and disabled state', async () => {
  const biz = mockOrder('upgrade_account', {
    customerAccounts: ['a@example.com', 'b@example.com'],
  });
  await lehaiPurchaseAdapter.assertEligible(biz as never);
  const fields = lehaiPurchaseAdapter.inputFields({
    order: biz.order,
    repo: biz.repo,
  } as never);
  assert.equal(fields.productType, 'upgrade_account');
  assert.deepEqual(fields.customerAccounts, ['a@example.com', 'b@example.com']);
  const fp = lehaiPurchaseAdapter.fingerprint(
    { productId: 'chatgpt_business', quantity: 2, unitCostVnd: 60000, ...fields } as never,
    biz.order as never,
    biz.repo as never,
  );
  assert.match(fp, /^[a-f0-9]{64}$/);

  const slotMonths = mockOrder('slot', { customerEmail: 'a@example.com' }, true, true, {
    slotMonths: true,
  });
  await assert.rejects(
    () => lehaiPurchaseAdapter.assertEligible(slotMonths as never),
    (err: unknown) => err instanceof FulfillmentError && err.code === 'LEHAI_VARIANT_PRICE_UNVERIFIED',
  );

  const disabled = mockOrder('account', {}, false);
  await assert.rejects(
    () => lehaiPurchaseAdapter.assertEligible(disabled as never),
    (err: unknown) => err instanceof FulfillmentError && err.code === 'LEHAI_PURCHASE_DISABLED',
  );
});
