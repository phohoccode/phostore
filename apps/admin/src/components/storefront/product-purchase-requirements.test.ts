import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ProductPurchaseRequirements,
  validatePurchaseInputs,
  type PurchaseInputs,
} from './product-purchase-requirements';

test('validatePurchaseInputs: normal/account products require no additional inputs', () => {
  const cases = [
    { type: 'account', reqs: null },
    { type: 'normal', reqs: null },
    { type: null, reqs: null },
    { type: undefined, reqs: { customerEmail: false, customerAccounts: false, slotMonths: false } },
  ];

  for (const c of cases) {
    const res = validatePurchaseInputs(c.type, c.reqs, 1, {});
    assert.equal(res.isValid, true);
    assert.deepEqual(res.errors, {});
  }
});

test('validatePurchaseInputs: slot requires valid customer_email only', () => {
  // Missing email
  const emptyRes = validatePurchaseInputs('slot', { customerEmail: true }, 1, {});
  assert.equal(emptyRes.isValid, false);
  assert.ok(emptyRes.errors.customerEmail);

  // Invalid email format
  const invalidRes = validatePurchaseInputs('slot', { customerEmail: true }, 1, {
    customerEmail: 'not-an-email',
  });
  assert.equal(invalidRes.isValid, false);
  assert.match(invalidRes.errors.customerEmail, /định dạng/i);

  // Valid email passes
  const validRes = validatePurchaseInputs('slot', { customerEmail: true }, 1, {
    customerEmail: 'customer@phostore.vn',
  });
  assert.equal(validRes.isValid, true);
  assert.deepEqual(validRes.errors, {});
});

test('validatePurchaseInputs: slot_chatgpt_business requires customer_email and allowed slot_months', () => {
  const reqs = { customerEmail: true, slotMonths: true, allowedMonths: [1, 3, 6, 12] };

  // Missing email and slotMonths
  const emptyRes = validatePurchaseInputs('slot_chatgpt_business', reqs, 1, {});
  assert.equal(emptyRes.isValid, false);
  assert.ok(emptyRes.errors.customerEmail);
  assert.ok(emptyRes.errors.slotMonths);

  // Invalid duration
  const badDurationRes = validatePurchaseInputs('slot_chatgpt_business', reqs, 1, {
    customerEmail: 'user@example.com',
    slotMonths: 5,
  });
  assert.equal(badDurationRes.isValid, false);
  assert.ok(badDurationRes.errors.slotMonths);

  // Valid email and duration passes
  const validRes = validatePurchaseInputs('slot_chatgpt_business', reqs, 1, {
    customerEmail: 'user@example.com',
    slotMonths: 3,
  });
  assert.equal(validRes.isValid, true);
  assert.deepEqual(validRes.errors, {});
});

test('validatePurchaseInputs: upgrade_account enforces exact quantity matching, non-empty and unique accounts', () => {
  const reqs = { customerAccounts: true };

  // Quantity 2 but only 1 provided
  const insufficientRes = validatePurchaseInputs('upgrade_account', reqs, 2, {
    customerAccounts: ['account_one'],
  });
  assert.equal(insufficientRes.isValid, false);
  assert.match(insufficientRes.errors.customerAccounts, /đủ 2 tài khoản/i);

  // Whitespace / empty account
  const emptyItemRes = validatePurchaseInputs('upgrade_account', reqs, 2, {
    customerAccounts: ['account_one', '   '],
  });
  assert.equal(emptyItemRes.isValid, false);
  assert.match(emptyItemRes.errors.customerAccounts, /không được để trống/i);

  // Duplicate accounts (case-insensitive)
  const dupRes = validatePurchaseInputs('upgrade_account', reqs, 2, {
    customerAccounts: ['my_account', 'MY_ACCOUNT'],
  });
  assert.equal(dupRes.isValid, false);
  assert.match(dupRes.errors.customerAccounts, /không được trùng lặp/i);

  // Valid distinct accounts matching quantity
  const validRes = validatePurchaseInputs('upgrade_account', reqs, 2, {
    customerAccounts: ['user_alpha', 'user_beta'],
  });
  assert.equal(validRes.isValid, true);
  assert.deepEqual(validRes.errors, {});
});

test('validatePurchaseInputs: customerAccountEmailFormat validates multi-email ChatGPT Business inputs', () => {
  const reqs = { customerAccounts: true, customerAccountEmailFormat: true };
  const invalidEmail = validatePurchaseInputs('upgrade_account', reqs, 2, {
    customerAccounts: ['not-an-email', 'ok@example.com'],
  });
  assert.equal(invalidEmail.isValid, false);
  assert.match(invalidEmail.errors.customerAccounts, /email hợp lệ/i);

  const validEmails = validatePurchaseInputs('upgrade_account', reqs, 2, {
    customerAccounts: ['first@example.com', 'second@example.com'],
  });
  assert.equal(validEmails.isValid, true);
  assert.deepEqual(validEmails.errors, {});
});

test('validatePurchaseInputs: unknown product type blocks checkout unconditionally', () => {
  const res = validatePurchaseInputs('unknown', null, 1, {
    customerEmail: 'test@example.com',
  });
  assert.equal(res.isValid, false);
  assert.ok(res.errors.general);
  assert.match(res.errors.general, /bộ phận hỗ trợ|kiểm tra trước khi mua/i);
});

test('ProductPurchaseRequirements: renders null when no requirements exist', () => {
  const html = renderToStaticMarkup(
    React.createElement(ProductPurchaseRequirements, {
      productType: 'account',
      purchaseRequirements: null,
      quantity: 1,
      inputs: {},
      onChange: () => {},
    }),
  );
  assert.equal(html, '');
});

test('ProductPurchaseRequirements: renders strict flat UI with security notice, email input and slot duration buttons', () => {
  const html = renderToStaticMarkup(
    React.createElement(ProductPurchaseRequirements, {
      productType: 'slot_chatgpt_business',
      purchaseRequirements: { customerEmail: true, slotMonths: true, allowedMonths: [1, 3, 6, 12] },
      quantity: 1,
      inputs: { customerEmail: 'test@domain.com', slotMonths: 1 },
      onChange: () => {},
    }),
  );

  // Strictly Flat UI - no cards, clean inputs
  assert.ok(!html.includes('rounded-2xl bg-white shadow-'), 'Must not render dashboard card classes');
  assert.match(html, /Thông tin kích hoạt dịch vụ/);
  assert.match(html, /Email nhận lời mời/);
  assert.match(html, /type="email"/);
  assert.match(html, /Thời hạn gói/);
  assert.match(html, /1 Tháng/);
  assert.match(html, /3 Tháng/);
  assert.match(html, /6 Tháng/);
  assert.match(html, /12 Tháng/);

  // Security notice invariant: guarantees we never ask for password or OTP
  assert.match(html, /Không bao giờ yêu cầu mật khẩu email hay mã xác thực OTP/i);
});

test('ProductPurchaseRequirements: renders multiple account input fields matching quantity for upgrade_account', () => {
  const html = renderToStaticMarkup(
    React.createElement(ProductPurchaseRequirements, {
      productType: 'upgrade_account',
      purchaseRequirements: { customerAccounts: true },
      quantity: 3,
      inputs: { customerAccounts: ['acc1', '', ''] },
      onChange: () => {},
    }),
  );

  assert.match(html, /Tài khoản 1:/);
  assert.match(html, /Tài khoản 2:/);
  assert.match(html, /Tài khoản 3:/);
  assert.match(html, /Yêu cầu 3 tài khoản/);
});
