import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeRetryAfterSeconds,
  DEFAULT_RETRY_AFTER_SECONDS,
  isCustomerWebApiPath,
  isMaintenanceExemptPath,
} from './maintenance-policy';

test('isMaintenanceExemptPath allows admin, legal policies, complaints, health, maintenance, and static assets', () => {
  const exemptPaths = [
    '/admin',
    '/admin/settings',
    '/admin/login',
    '/api/admin/settings',
    '/api/admin/auth/session',
    '/api/ready',
    '/api/health',
    '/api/site-maintenance',
    '/policies',
    '/policies/owner',
    '/policies/privacy',
    '/policies/service-termination',
    '/support/complaints',
    '/maintenance',
    '/_next/static/chunks/main.js',
    '/icons/icon-192x192.png',
    '/favicon.ico',
    '/manifest.webmanifest',
  ];

  for (const path of exemptPaths) {
    assert.equal(isMaintenanceExemptPath(path), true, `Expected ${path} to be exempt`);
  }
});

test('isMaintenanceExemptPath blocks storefront and customer APIs and prevents prefix spoofing', () => {
  const blockedPaths = [
    '/',
    '/products',
    '/products/chatgpt-plus',
    '/cart',
    '/checkout',
    '/account',
    '/account/orders',
    '/login',
    '/register',
    '/guide/purchase',
    '/announcements',
    '/api/checkout',
    '/api/checkout/quote',
    '/api/customer/orders',
    '/api/catalog/home',
    '/api/announcements',
    '/admin-fake',
    '/policies-fake',
    '/maintenance-fake',
  ];

  for (const path of blockedPaths) {
    assert.equal(isMaintenanceExemptPath(path), false, `Expected ${path} to be blocked`);
  }
});

test('isCustomerWebApiPath classifies non-exempt /api/* routes only', () => {
  assert.equal(isCustomerWebApiPath('/api/checkout'), true);
  assert.equal(isCustomerWebApiPath('/api/customer/orders'), true);
  assert.equal(isCustomerWebApiPath('/api/catalog/home'), true);
  assert.equal(isCustomerWebApiPath('/api/admin/settings'), false);
  assert.equal(isCustomerWebApiPath('/api/ready'), false);
  assert.equal(isCustomerWebApiPath('/api/site-maintenance'), false);
  assert.equal(isCustomerWebApiPath('/products'), false);
  assert.equal(isCustomerWebApiPath('/'), false);
});

test('computeRetryAfterSeconds clamps valid future timestamps and falls back cleanly', () => {
  const now = Date.parse('2026-12-08T10:00:00.000Z');
  assert.equal(computeRetryAfterSeconds(null, now), DEFAULT_RETRY_AFTER_SECONDS);
  assert.equal(computeRetryAfterSeconds('invalid-date', now), DEFAULT_RETRY_AFTER_SECONDS);
  assert.equal(computeRetryAfterSeconds('2026-12-08T10:10:00.000Z', now), 600);
  assert.equal(computeRetryAfterSeconds('2026-12-08T09:50:00.000Z', now), 60);
  assert.equal(computeRetryAfterSeconds('2026-12-15T10:00:00.000Z', now), 86_400);
});
