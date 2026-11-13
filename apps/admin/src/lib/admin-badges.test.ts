import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ADMIN_BADGES_STALE_MS,
  INITIAL_ADMIN_BADGES,
  isAdminBadgeRoute,
  isValidAdminBadgesDto,
  mergeAdminBadgesDto,
  patchAdminBadges,
  shouldFetchAdminBadges,
} from './admin-badges';

test('isValidAdminBadgesDto accepts valid nullable counts and rejects malformed payloads', () => {
  assert.equal(
    isValidAdminBadgesDto({
      attentionCount: 1,
      paymentReviewCount: 0,
      fulfillmentAttentionCount: 3,
      isLowBalance: true,
    }),
    true,
  );
  assert.equal(
    isValidAdminBadgesDto({
      attentionCount: null,
      paymentReviewCount: 2,
      fulfillmentAttentionCount: null,
      isLowBalance: false,
    }),
    true,
  );
  assert.equal(
    isValidAdminBadgesDto({
      attentionCount: -1,
      paymentReviewCount: 0,
      fulfillmentAttentionCount: 0,
      isLowBalance: false,
    }),
    false,
  );
  assert.equal(
    isValidAdminBadgesDto({
      attentionCount: 1.5,
      paymentReviewCount: 0,
      fulfillmentAttentionCount: 0,
      isLowBalance: false,
    }),
    false,
  );
  assert.equal(
    isValidAdminBadgesDto({
      attentionCount: 0,
      paymentReviewCount: 0,
      fulfillmentAttentionCount: 0,
      isLowBalance: 'yes',
    }),
    false,
  );
  assert.equal(isValidAdminBadgesDto(null), false);
});

test('mergeAdminBadgesDto preserves prior values on partial null and avoids unnecessary re-renders', () => {
  const populated = mergeAdminBadgesDto(INITIAL_ADMIN_BADGES, {
    attentionCount: 1,
    paymentReviewCount: 2,
    fulfillmentAttentionCount: 3,
    isLowBalance: true,
  });

  assert.deepEqual(populated, {
    attentionCount: 1,
    paymentReviewCount: 2,
    fulfillmentAttentionCount: 3,
    isLowBalance: true,
    hasLoaded: true,
  });

  // Identical payload returns exact same reference
  assert.equal(
    mergeAdminBadgesDto(populated, {
      attentionCount: 1,
      paymentReviewCount: 2,
      fulfillmentAttentionCount: 3,
      isLowBalance: true,
    }),
    populated,
  );

  // Partial failure (null) keeps prior known values instead of losing badges
  const partial = mergeAdminBadgesDto(populated, {
    attentionCount: null,
    paymentReviewCount: 4,
    fulfillmentAttentionCount: null,
    isLowBalance: null,
  });

  assert.deepEqual(partial, {
    attentionCount: 1,
    paymentReviewCount: 4,
    fulfillmentAttentionCount: 3,
    isLowBalance: true,
    hasLoaded: true,
  });

  // Explicit 0 / false clears badges cleanly
  const cleared = mergeAdminBadgesDto(partial, {
    attentionCount: 0,
    paymentReviewCount: 0,
    fulfillmentAttentionCount: 0,
    isLowBalance: false,
  });

  assert.deepEqual(cleared, {
    attentionCount: 0,
    paymentReviewCount: 0,
    fulfillmentAttentionCount: 0,
    isLowBalance: false,
    hasLoaded: true,
  });
});

test('patchAdminBadges updates only targeted badge fields while retaining others across routes', () => {
  const initial = patchAdminBadges(INITIAL_ADMIN_BADGES, {
    attentionCount: 2,
  });
  assert.deepEqual(initial, {
    attentionCount: 2,
    paymentReviewCount: 0,
    fulfillmentAttentionCount: 0,
    isLowBalance: false,
    hasLoaded: true,
  });

  const withPayment = patchAdminBadges(initial, {
    paymentReviewCount: 5,
  });
  assert.deepEqual(withPayment, {
    attentionCount: 2,
    paymentReviewCount: 5,
    fulfillmentAttentionCount: 0,
    isLowBalance: false,
    hasLoaded: true,
  });

  // Unchanged patch returns same object reference
  assert.equal(patchAdminBadges(withPayment, { paymentReviewCount: 5 }), withPayment);
});

test('isAdminBadgeRoute and shouldFetchAdminBadges enforce auth, route guards, and staleness window', () => {
  assert.equal(isAdminBadgeRoute('/'), false);
  assert.equal(isAdminBadgeRoute('/admin'), true);
  assert.equal(isAdminBadgeRoute('/admin/orders'), true);
  assert.equal(isAdminBadgeRoute('/admin/payments'), true);
  assert.equal(isAdminBadgeRoute('/login'), false);
  assert.equal(isAdminBadgeRoute('/customer/orders/abc'), false);
  assert.equal(isAdminBadgeRoute(null), false);

  const base = {
    status: 'authenticated',
    pathname: '/admin/payments',
    lastFetchedAt: 100_000,
    now: 105_000,
  };

  assert.equal(shouldFetchAdminBadges(base), false);
  assert.equal(shouldFetchAdminBadges({ ...base, force: true }), true);
  assert.equal(
    shouldFetchAdminBadges({ ...base, now: 100_000 + ADMIN_BADGES_STALE_MS }),
    true,
  );
  assert.equal(shouldFetchAdminBadges({ ...base, lastFetchedAt: 0 }), true);
  assert.equal(
    shouldFetchAdminBadges({ ...base, lastFetchedAt: 0, status: 'loading' }),
    false,
  );
  assert.equal(
    shouldFetchAdminBadges({ ...base, lastFetchedAt: 0, status: 'unauthenticated' }),
    false,
  );
  assert.equal(
    shouldFetchAdminBadges({ ...base, lastFetchedAt: 0, pathname: '/login', force: true }),
    false,
  );
  assert.equal(
    shouldFetchAdminBadges({
      ...base,
      lastFetchedAt: 0,
      pathname: '/customer/orders/SS-1',
      force: true,
    }),
    false,
  );
});

