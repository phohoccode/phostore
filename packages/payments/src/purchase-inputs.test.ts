import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePurchaseInputs, type PurchaseInputs } from '@sumistore/contracts';
import { purchaseInputsSchema, checkoutInputFingerprint } from './purchase-inputs.js';

const base = { supplierId: 'canboso', externalProductId: 'fixture', productType: 'account', purchaseRequirements: {}, quantity: 1 };
const code = (context: Parameters<typeof validatePurchaseInputs>[0], inputs?: PurchaseInputs) => {
  const result = validatePurchaseInputs(context, inputs);
  return result.ok ? 'OK' : result.code;
};

test('server input contract rejects unknown names, wrong types and size limits', () => {
  for (const value of [
    { customer_email: 'fixture@example.invalid' }, { supplierId: 'sumistore' },
    { customerEmail: 'invalid' }, { customerEmail: 'x'.repeat(321) },
    { customerAccounts: Array(101).fill('fixture') }, { customerAccounts: [''] },
    { customerAccounts: ['x'.repeat(501)] }, { slotMonths: 1.5 }, { slotMonths: 121 },
  ]) assert.equal(purchaseInputsSchema.safeParse(value).success, false);
  assert.equal(purchaseInputsSchema.safeParse({ customerEmail: ' fixture@example.invalid ' }).success, true);
});

test('server semantic rules keep SumiStore compatible and reject cross-source, unknown, missing and mismatched inputs', () => {
  assert.equal(code({ ...base, supplierId: 'sumistore' }), 'OK');
  assert.equal(code({ ...base, supplierId: 'sumistore' }, { customerEmail: 'fixture@example.invalid' }), 'PURCHASE_INPUT_NOT_APPLICABLE');
  assert.equal(code(base), 'OK');
  assert.equal(code(base, { customerAccounts: ['fixture'] }), 'PURCHASE_INPUT_NOT_APPLICABLE');
  assert.equal(code({ ...base, productType: 'future' }), 'UNSUPPORTED_PRODUCT_TYPE');
  assert.equal(code({ ...base, productType: 'slot' }), 'PURCHASE_INPUT_REQUIRED');
  assert.equal(code({ ...base, productType: 'slot', quantity: 2 }, { customerEmail: 'fixture@example.invalid' }), 'QUANTITY_FIXED_MISMATCH');
  assert.equal(code({ ...base, productType: 'upgrade_account', quantity: 2 }, { customerAccounts: ['one'] }), 'CUSTOMER_ACCOUNTS_QUANTITY_MISMATCH');
  assert.equal(code({ ...base, productType: 'upgrade_account', quantity: 2 }, { customerAccounts: [' one ', 'ONE'] }), 'DUPLICATE_CUSTOMER_ACCOUNTS');
  assert.equal(code({ ...base, productType: 'upgrade_account' }, { customerAccounts: [' '] }), 'INVALID_CUSTOMER_ACCOUNTS');
  assert.equal(code({ ...base, productType: 'upgrade_account', quantity: 2, purchaseRequirements: { quantityFixed: 1 } }, { customerAccounts: ['one', 'two'] }), 'QUANTITY_FIXED_MISMATCH');
});

test('business metadata validates the chosen month without inventing price or rewriting account meaning', () => {
  const context = { ...base, productType: 'slot', externalProductId: 'slot_chatgpt_business', purchaseRequirements: { allowedMonths: [1, 3] } };
  assert.equal(code(context, { customerEmail: 'fixture@example.invalid' }), 'PURCHASE_INPUT_REQUIRED');
  assert.equal(code(context, { customerEmail: 'fixture@example.invalid', slotMonths: 6 }), 'SLOT_MONTHS_UNVERIFIED');
  assert.equal(code(context, { customerEmail: 'fixture@example.invalid', slotMonths: 3 }), 'OK');
  assert.deepEqual(validatePurchaseInputs({ ...base, productType: 'upgrade_account' }, { customerAccounts: [' MixedCase:Secret '] }), { ok: true, inputs: { customerAccounts: ['MixedCase:Secret'] } });
});

test('keyed identity canonicalizes order/whitespace and binds every input without containing plaintext', () => {
  const secret = 'isolated-input-key';
  const fingerprint = checkoutInputFingerprint({ customerEmail: ' fixture@example.invalid ', slotMonths: 3 }, secret);
  assert.match(fingerprint, /^[a-f0-9]{64}$/);
  assert.equal(fingerprint, checkoutInputFingerprint({ slotMonths: 3, customerEmail: 'fixture@example.invalid' }, secret));
  assert.notEqual(fingerprint, checkoutInputFingerprint({ customerEmail: 'fixture@example.invalid', slotMonths: 1 }, secret));
  assert.notEqual(fingerprint, checkoutInputFingerprint({ customerEmail: 'fixture@example.invalid', slotMonths: 3 }, 'other-key'));
  assert.equal(checkoutInputFingerprint(undefined, secret), checkoutInputFingerprint({}, secret));
});

test('nghienai accepts account, slot (email), and upgrade_account (username) while rejecting otp_rental and slotMonths', () => {
  const nghienai = { supplierId: 'nghienai', externalProductId: '101', productType: 'account', purchaseRequirements: {}, quantity: 1 };
  assert.equal(code(nghienai), 'OK');
  assert.equal(code({ ...nghienai, productType: 'slot', purchaseRequirements: { customerEmail: true, quantityFixed: 1 } }, { customerEmail: 'user@example.com' }), 'OK');
  assert.equal(code({ ...nghienai, productType: 'slot', purchaseRequirements: { customerEmail: true, quantityFixed: 1 } }, { customerEmail: 'user@example.com', slotMonths: 1 }), 'PURCHASE_INPUT_NOT_APPLICABLE');
  assert.equal(code({ ...nghienai, productType: 'upgrade_account', purchaseRequirements: { customerAccounts: true, quantityFixed: 1 } }, { customerAccounts: ['username123'] }), 'OK');
  assert.equal(code({ ...nghienai, productType: 'otp_rental' }), 'UNSUPPORTED_PRODUCT_TYPE');
});

test('lehai accepts account, slot (email), and chatgpt_business multi-email while rejecting invalid or duplicate emails', () => {
  const lehai = { supplierId: 'lehai', externalProductId: 'cdk_plus_1m', productType: 'account', purchaseRequirements: {}, quantity: 1 };
  assert.equal(code(lehai), 'OK');
  assert.equal(code({ ...lehai, productType: 'slot', purchaseRequirements: { customerEmail: true, quantityFixed: 1 } }, { customerEmail: 'user@example.com' }), 'OK');
  const biz = {
    ...lehai,
    externalProductId: 'chatgpt_business',
    productType: 'upgrade_account',
    purchaseRequirements: { customerAccounts: true, customerAccountEmailFormat: true },
    quantity: 2,
  };
  assert.equal(code(biz, { customerAccounts: ['a@example.com', 'b@example.com'] }), 'OK');
  assert.equal(code(biz, { customerAccounts: ['not-an-email', 'b@example.com'] }), 'INVALID_CUSTOMER_EMAIL');
  assert.equal(code(biz, { customerAccounts: ['a@example.com', 'A@example.com'] }), 'DUPLICATE_CUSTOMER_ACCOUNTS');
});
