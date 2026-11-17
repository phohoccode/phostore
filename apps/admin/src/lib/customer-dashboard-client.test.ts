import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatVnd,
  formatDateTime,
  formatDate,
  getChannelMeta,
  getOrderStatusBadgeStyle,
  fetchCustomerOverview,
  fetchCustomerOrders,
  fetchCustomerOrderDetail,
  fetchCustomerOrderDelivery,
  fetchCustomerConnections,
  downloadCustomerOrderArtifact,
  CustomerDashboardError,
} from './customer-dashboard-client';

test('formatVnd formats Vietnamese currency correctly', () => {
  const zero = formatVnd(0);
  assert.ok(zero.includes('0') && (zero.includes('₫') || zero.includes('VND')));
  const amount = formatVnd(150000);
  assert.ok(amount.includes('150') && (amount.includes('₫') || amount.includes('VND')));
});

test('formatDateTime formats ISO strings and falls back safely on invalid dates', () => {
  const formatted = formatDateTime('2026-11-14T08:30:00.000Z');
  assert.ok(formatted.length > 5);
  // Invalid string should fallback
  assert.equal(formatDateTime('invalid-date'), 'invalid-date');
  assert.equal(formatDate('invalid-date'), 'invalid-date');
});

test('getChannelMeta correctly maps channels to labels and styling', () => {
  const telegram = getChannelMeta('TELEGRAM_QR');
  assert.equal(telegram.key, 'TELEGRAM_QR');
  assert.equal(telegram.label, 'Telegram Bot');
  assert.ok(telegram.badgeClass.includes('2AABEE'));

  const website = getChannelMeta('WEBSITE');
  assert.equal(website.key, 'WEBSITE');
  assert.equal(website.label, 'Website PhoStore');
  assert.ok(website.badgeClass.includes('emerald'));

  const unknown = getChannelMeta(null);
  assert.equal(unknown.label, 'Kênh khác');
});

test('getOrderStatusBadgeStyle provides distinct tones and pulsing indicators', () => {
  const delivered = getOrderStatusBadgeStyle('DELIVERED');
  assert.ok(delivered.badgeClass.includes('emerald'));

  const paid = getOrderStatusBadgeStyle('PAID');
  assert.ok(paid.badgeClass.includes('blue'));

  const processing = getOrderStatusBadgeStyle('PROCESSING');
  assert.ok(processing.badgeClass.includes('amber'));
  assert.ok(processing.dotClass.includes('animate-pulse'));

  const pending = getOrderStatusBadgeStyle('PENDING_PAYMENT');
  assert.ok(pending.badgeClass.includes('orange'));

  const canceled = getOrderStatusBadgeStyle('CANCELED');
  assert.ok(canceled.badgeClass.includes('slate'));
});

test('fetchCustomerOrders serializes query parameters accurately', async () => {
  const originalFetch = global.fetch;
  let requestedUrl = '';

  global.fetch = async (input: RequestInfo | URL) => {
    requestedUrl = String(input);
    return new Response(
      JSON.stringify({
        data: {
          items: [
            {
              publicCode: 'PHO-1234',
              productTitle: 'ChatGPT Plus 1 Tháng',
              quantity: 1,
              amountVnd: 290000,
              state: 'DELIVERED',
              statusLabel: 'Đã giao hàng',
              paymentState: 'PAID',
              purchaseState: 'PURCHASED',
              fulfillmentState: 'DELIVERED',
              salesChannel: 'WEBSITE',
              createdAt: '2026-11-14T00:00:00.000Z',
            },
          ],
          page: 2,
          limit: 10,
          total: 15,
          hasNext: false,
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    const page = await fetchCustomerOrders({
      page: 2,
      limit: 10,
      channel: 'WEBSITE',
      status: 'DELIVERED',
    });
    assert.ok(requestedUrl.includes('/api/customer/orders?'));
    assert.ok(requestedUrl.includes('page=2'));
    assert.ok(requestedUrl.includes('limit=10'));
    assert.ok(requestedUrl.includes('channel=WEBSITE'));
    assert.ok(requestedUrl.includes('status=DELIVERED'));
    assert.equal(page.items.length, 1);
    assert.equal(page.items[0].publicCode, 'PHO-1234');
    assert.equal(page.total, 15);
  } finally {
    global.fetch = originalFetch;
  }
});

test('fetchCustomerOverview extracts overview stats correctly', async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => {
    return new Response(
      JSON.stringify({
        data: {
          orderCount: 8,
          paidOrderCount: 6,
          deliveredOrderCount: 5,
          pendingOrderCount: 1,
          paidAmountVnd: 1250000,
          currency: 'VND',
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    const overview = await fetchCustomerOverview();
    assert.equal(overview.orderCount, 8);
    assert.equal(overview.paidOrderCount, 6);
    assert.equal(overview.deliveredOrderCount, 5);
    assert.equal(overview.paidAmountVnd, 1250000);
    assert.equal(overview.currency, 'VND');
  } finally {
    global.fetch = originalFetch;
  }
});

test('downloadCustomerOrderArtifact enforces CSRF header and extracts filename', async () => {
  const originalFetch = global.fetch;
  let sentHeaders: Record<string, string> = {};

  global.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    sentHeaders = (init?.headers as Record<string, string>) || {};
    return new Response(new Uint8Array([80, 75, 3, 4]), {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': 'attachment; filename="PhoStore_PHO-5678_Credentials.zip"',
      },
    });
  };

  try {
    const result = await downloadCustomerOrderArtifact('PHO-5678', 'valid-csrf-token-123');
    assert.equal(sentHeaders['x-csrf-token'], 'valid-csrf-token-123');
    assert.equal(result.filename, 'PhoStore_PHO-5678_Credentials.zip');
    assert.ok(result.blob.size > 0);
  } finally {
    global.fetch = originalFetch;
  }
});

test('downloadCustomerOrderArtifact throws CustomerDashboardError on HTTP failure', async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => {
    return new Response(
      JSON.stringify({
        error: { code: 'FORBIDDEN', message: 'Tải xuống bị từ chối' },
      }),
      { status: 403, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    await assert.rejects(
      async () => {
        await downloadCustomerOrderArtifact('PHO-9999', 'token');
      },
      (err: unknown) => {
        return (
          err instanceof CustomerDashboardError &&
          err.code === 'FORBIDDEN' &&
          err.statusCode === 403
        );
      },
    );
  } finally {
    global.fetch = originalFetch;
  }
});

test('Customer order consolidated status options cover all fulfillment states', () => {
  const allStates = [
    'DELIVERED',
    'PAID',
    'PROCESSING',
    'PENDING_PAYMENT',
    'ATTENTION',
    'CANCELING',
    'CANCELED',
    'EXPIRED',
  ];
  for (const state of allStates) {
    const style = getOrderStatusBadgeStyle(state);
    assert.ok(style.badgeClass, `Missing badgeClass for ${state}`);
    assert.ok(style.dotClass, `Missing dotClass for ${state}`);
  }
});
