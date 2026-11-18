import test from 'node:test';
import assert from 'node:assert/strict';
import { isRouteExcludedFromModal } from './customer-announcements-context';

test('isRouteExcludedFromModal - strictly suppresses modal on sensitive / payment / auth / admin routes', () => {
  // Checkout & VietQR payment routes
  assert.equal(isRouteExcludedFromModal('/checkout'), true);
  assert.equal(isRouteExcludedFromModal('/checkout/pay_token_123'), true);
  assert.equal(isRouteExcludedFromModal('/checkout/status/polling'), true);

  // Customer order status & QR routes
  assert.equal(isRouteExcludedFromModal('/customer/orders/ORD-9876'), true);
  assert.equal(isRouteExcludedFromModal('/customer/orders/open'), true);

  // Authentication & credential recovery routes
  assert.equal(isRouteExcludedFromModal('/login'), true);
  assert.equal(isRouteExcludedFromModal('/register'), true);
  assert.equal(isRouteExcludedFromModal('/forgot-password'), true);
  assert.equal(isRouteExcludedFromModal('/reset-password'), true);
  assert.equal(isRouteExcludedFromModal('/auth/callback'), true);
  assert.equal(isRouteExcludedFromModal('/auth/confirm'), true);

  // Admin surface routes
  assert.equal(isRouteExcludedFromModal('/admin'), true);
  assert.equal(isRouteExcludedFromModal('/admin/announcements'), true);
  assert.equal(isRouteExcludedFromModal('/admin/orders'), true);
  assert.equal(isRouteExcludedFromModal('/admin/payments'), true);
});

test('isRouteExcludedFromModal - permits announcement modal on normal storefront pages', () => {
  assert.equal(isRouteExcludedFromModal('/'), false);
  assert.equal(isRouteExcludedFromModal('/products'), false);
  assert.equal(isRouteExcludedFromModal('/products/chatgpt-plus'), false);
  assert.equal(isRouteExcludedFromModal('/cart'), false);
  assert.equal(isRouteExcludedFromModal('/announcements'), false);
  assert.equal(isRouteExcludedFromModal('/policies'), false);
  assert.equal(isRouteExcludedFromModal('/policies/warranty'), false);
  assert.equal(isRouteExcludedFromModal('/support/complaints'), false);
  assert.equal(isRouteExcludedFromModal(null), false);
});
