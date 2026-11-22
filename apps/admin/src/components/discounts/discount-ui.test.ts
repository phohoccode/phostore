import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDiscountStatus,
} from './discount-status-badge.js';
import { getCheckoutErrorMessage } from '../../lib/checkout-client.js';
import type { AdminDiscountCode } from '@sumistore/contracts';

const mockBaseDiscount: AdminDiscountCode = {
  id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
  code: 'SAVE10',
  discountType: 'PERCENT',
  discountValue: 10,
  maxDiscountVnd: 50000,
  minOrderVnd: 100000,
  startsAt: '2026-01-01T00:00:00.000Z',
  expiresAt: '2026-12-31T23:59:59.000Z',
  isActive: true,
  visibility: 'PUBLIC',
  scope: 'ALL',
  scopeIds: [],
  totalUsageLimit: 100,
  perCustomerLimit: 1,
  revision: 1,
  createdBy: 'admin@phostore.vn',
  updatedBy: 'admin@phostore.vn',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  usage: { reserved: 0, redeemed: 0, released: 0 },
};

test('computeDiscountStatus: inactive code has priority', () => {
  const inactive: AdminDiscountCode = { ...mockBaseDiscount, isActive: false };
  const res = computeDiscountStatus(inactive);
  assert.equal(res.status, 'INACTIVE');
  assert.equal(res.label, 'Tạm tắt');
});

test('computeDiscountStatus: expired code', () => {
  const expired: AdminDiscountCode = {
    ...mockBaseDiscount,
    isActive: true,
    expiresAt: '2020-01-01T00:00:00.000Z',
  };
  const res = computeDiscountStatus(expired);
  assert.equal(res.status, 'EXPIRED');
  assert.equal(res.label, 'Hết hạn');
});

test('computeDiscountStatus: upcoming code', () => {
  const upcoming: AdminDiscountCode = {
    ...mockBaseDiscount,
    isActive: true,
    startsAt: '2099-01-01T00:00:00.000Z',
    expiresAt: '2099-12-31T00:00:00.000Z',
  };
  const res = computeDiscountStatus(upcoming);
  assert.equal(res.status, 'UPCOMING');
  assert.equal(res.label, 'Chưa bắt đầu');
});

test('computeDiscountStatus: active in-window code', () => {
  const active: AdminDiscountCode = {
    ...mockBaseDiscount,
    isActive: true,
    startsAt: '2020-01-01T00:00:00.000Z',
    expiresAt: '2099-12-31T00:00:00.000Z',
  };
  const res = computeDiscountStatus(active);
  assert.equal(res.status, 'ACTIVE');
  assert.equal(res.label, 'Đang hoạt động');
});

test('getCheckoutErrorMessage: maps all discount error codes to Vietnamese messages', () => {
  assert.equal(
    getCheckoutErrorMessage('DISCOUNT_INVALID'),
    'Mã giảm giá không hợp lệ hoặc không tồn tại.',
  );
  assert.equal(
    getCheckoutErrorMessage('DISCOUNT_UNAVAILABLE'),
    'Mã giảm giá hiện chưa có hiệu lực hoặc đã hết hạn sử dụng.',
  );
  assert.equal(
    getCheckoutErrorMessage('DISCOUNT_NOT_APPLICABLE'),
    'Mã giảm giá không áp dụng cho sản phẩm trong đơn hàng này.',
  );
  assert.equal(
    getCheckoutErrorMessage('DISCOUNT_MIN_ORDER'),
    'Đơn hàng chưa đạt giá trị tối thiểu để áp dụng mã giảm giá này.',
  );
  assert.equal(
    getCheckoutErrorMessage('DISCOUNT_LIMIT_REACHED'),
    'Mã giảm giá đã hết lượt sử dụng hoặc vượt quá giới hạn của tài khoản.',
  );
  assert.equal(
    getCheckoutErrorMessage('DISCOUNT_PAYMENT_MINIMUM'),
    'Số tiền thanh toán sau giảm không đạt mức tối thiểu qua cổng ngân hàng.',
  );
  assert.equal(
    getCheckoutErrorMessage('DISCOUNT_RATE_LIMITED'),
    'Bạn đang thao tác thử mã quá nhanh. Vui lòng thử lại sau giây lát.',
  );
  assert.equal(
    getCheckoutErrorMessage('DISCOUNTS_UNAVAILABLE'),
    'Hệ thống mã giảm giá đang tạm thời bảo trì.',
  );
  assert.equal(
    getCheckoutErrorMessage('QUOTE_CHANGED'),
    'Giá sản phẩm hoặc điều kiện áp dụng đã thay đổi. Vui lòng kiểm tra lại trước khi thanh toán.',
  );
  assert.equal(
    getCheckoutErrorMessage('INVALID_QUOTE'),
    'Giá tạm tính đã hết hạn. Hệ thống đang cập nhật lại thông tin mới nhất...',
  );
  assert.equal(
    getCheckoutErrorMessage('MULTI_ITEM_DISCOUNT_UNSUPPORTED'),
    'Mã giảm giá chỉ áp dụng cho đơn hàng một sản phẩm tại một thời điểm.',
  );
});

test('code normalization and regex safety', () => {
  const regex = /^[A-Z0-9][A-Z0-9_-]{2,31}$/;
  // Valid codes
  assert.ok(regex.test('SAVE10'));
  assert.ok(regex.test('PHO_2026'));
  assert.ok(regex.test('DISCOUNT-VND'));
  assert.ok(regex.test('A12')); // 3 chars
  assert.ok(regex.test('A'.repeat(32))); // 32 chars

  // Invalid codes
  assert.equal(regex.test('AB'), false); // too short
  assert.equal(regex.test('A'.repeat(33)), false); // too long
  assert.equal(regex.test('-SAVE'), false); // starts with -
  assert.equal(regex.test('_SAVE'), false); // starts with _
  assert.equal(regex.test('save10'), false); // lowercase
  assert.equal(regex.test('MÃGIẢM'), false); // unicode
  assert.equal(regex.test('SAVE 10'), false); // space
});
