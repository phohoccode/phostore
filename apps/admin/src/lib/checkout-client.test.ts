import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  getPaymentStatusMeta,
  getCheckoutErrorMessage,
  formatCheckoutError,
  fetchCartQuote,
  createCheckout,
  fetchCheckoutStatus,
  CheckoutApiError,
  checkoutPurchaseInputs,
  buildCartQuoteItems,
  DEFAULT_TELEGRAM_SUPPORT_URL,
  type PaymentStatus,
} from './checkout-client';

test('checkoutPurchaseInputs omits the purchase form draft for ordinary products', () => {
  assert.equal(
    checkoutPurchaseInputs(
      'account',
      {},
      {
        customerEmail: '',
        slotMonths: 1,
        customerAccounts: [],
      },
    ),
    undefined,
  );
});

test('checkoutPurchaseInputs keeps only fields declared by product requirements', () => {
  assert.deepEqual(
    checkoutPurchaseInputs(
      'slot_chatgpt_business',
      {
        customerEmail: true,
        slotMonths: true,
        allowedMonths: [1, 3, 6, 12],
      },
      {
        customerEmail: ' customer@example.com ',
        slotMonths: 3,
        customerAccounts: [],
      },
    ),
    { customerEmail: 'customer@example.com', slotMonths: 3 },
  );
});

test('buildCartQuoteItems normalizes purchase inputs for cart and checkout payloads', () => {
  assert.deepEqual(
    buildCartQuoteItems([
      {
        productId: 'product-1',
        quantity: 2,
        productType: 'slot_chatgpt_business',
        purchaseRequirements: { customerEmail: true, slotMonths: true },
        purchaseInputs: { customerEmail: ' customer@example.com ', slotMonths: 3 },
      },
      {
        productId: 'product-2',
        quantity: 1,
        productType: 'account',
        purchaseInputs: { slotMonths: 6 },
      },
    ]),
    [
      {
        productId: 'product-1',
        quantity: 2,
        purchaseInputs: { customerEmail: 'customer@example.com', slotMonths: 3 },
      },
      { productId: 'product-2', quantity: 1 },
    ],
  );
});

test('getPaymentStatusMeta returns correct labels and styling for all statuses', () => {
  // Pending state
  const pending = getPaymentStatusMeta('PENDING');
  assert.equal(pending.label, 'Chờ thanh toán');
  assert.equal(pending.isPending, true);
  assert.equal(pending.isPaid, false);
  assert.equal(pending.isTerminal, false);
  assert.ok(pending.badgeClass.includes('amber'));

  // Paid state
  const paid = getPaymentStatusMeta('PAID');
  assert.equal(paid.label, 'Đã thanh toán');
  assert.equal(paid.isPending, false);
  assert.equal(paid.isPaid, true);
  assert.equal(paid.isTerminal, true);
  assert.ok(paid.badgeClass.includes('emerald'));

  // Expired state
  const expired = getPaymentStatusMeta('EXPIRED');
  assert.equal(expired.label, 'Hết hạn thanh toán');
  assert.equal(expired.isPending, false);
  assert.equal(expired.isPaid, false);
  assert.equal(expired.isTerminal, true);

  // Review state
  const review = getPaymentStatusMeta('PAYMENT_REVIEW');
  assert.equal(review.label, 'Cần hỗ trợ');
  assert.equal(review.isTerminal, true);

  // Reconciling / Create Unknown state
  const unknown = getPaymentStatusMeta('CREATE_UNKNOWN');
  assert.equal(unknown.label, 'Đang kiểm tra thanh toán');
  assert.equal(unknown.isTerminal, false);

  // Undefined status fallback
  const fallback = getPaymentStatusMeta(undefined);
  assert.equal(fallback.label, 'Thanh toán thất bại');
  assert.equal(fallback.isTerminal, true);
});

test('getCheckoutErrorMessage provides clear Vietnamese messages for business error codes', () => {
  assert.equal(
    getCheckoutErrorMessage('CUSTOMER_AUTH_REQUIRED'),
    'Vui lòng đăng nhập tài khoản để tiếp tục thanh toán.',
  );
  assert.equal(
    getCheckoutErrorMessage('MULTI_ITEM_CHECKOUT_UNSUPPORTED'),
    'Hiện tại mỗi đơn hàng chỉ thanh toán được 1 sản phẩm để hệ thống giao hàng tự động chính xác hơn.',
  );
  assert.equal(
    getCheckoutErrorMessage('QUANTITY_UNAVAILABLE'),
    'Số lượng trong kho không đủ đáp ứng yêu cầu đặt hàng của bạn.',
  );
  assert.equal(
    getCheckoutErrorMessage('PRODUCT_UNAVAILABLE'),
    'Sản phẩm hiện không khả dụng hoặc đã tạm ngừng phân phối.',
  );
  assert.equal(
    getCheckoutErrorMessage('WEBSITE_CHECKOUT_UNAVAILABLE'),
    'Cổng thanh toán trực tuyến đang bảo trì. Bạn có thể liên hệ Telegram để đặt mua.',
  );
  assert.equal(
    getCheckoutErrorMessage('SUPPLIER_BALANCE_INSUFFICIENT'),
    'Sản phẩm này tạm thời chưa thể thanh toán tự động. Vui lòng liên hệ hỗ trợ để được kiểm tra và hướng dẫn.',
  );
  assert.equal(
    getCheckoutErrorMessage('SUPPLIER_BALANCE_UNAVAILABLE'),
    'Chưa thể kiểm tra tình trạng đặt hàng lúc này. Vui lòng thử lại sau hoặc liên hệ hỗ trợ.',
  );
});

test('formatCheckoutError extracts error code and message properly', () => {
  const apiError = new CheckoutApiError(
    'MULTI_ITEM_CHECKOUT_UNSUPPORTED',
    422,
    'Hệ thống chỉ hỗ trợ thanh toán 1 sản phẩm.',
  );
  const formatted = formatCheckoutError(apiError);
  assert.equal(formatted.code, 'MULTI_ITEM_CHECKOUT_UNSUPPORTED');
  assert.equal(formatted.message, 'Hệ thống chỉ hỗ trợ thanh toán 1 sản phẩm.');

  const stdError = new Error('Standard failure');
  assert.equal(formatCheckoutError(stdError).message, 'Standard failure');

  const unknown = formatCheckoutError('unknown error');
  assert.equal(unknown.message, 'Đã xảy ra lỗi không xác định.');
});

test('fetchCartQuote sends correct payload to /api/checkout/quote', async () => {
  const originalFetch = global.fetch;
  let requestedUrl = '';
  let requestedOptions: RequestInit | undefined;

  global.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    requestedUrl = String(input);
    requestedOptions = init;
    return new Response(
      JSON.stringify({
        data: {
          currency: 'VND',
          lines: [
            {
              productId: 'prod-001',
              title: 'ChatGPT Plus 1 Tháng',
              quantity: 2,
              unitPriceVnd: 250000,
              lineTotalVnd: 500000,
              availableStock: 5,
              version: 1,
            },
          ],
          totalVnd: 500000,
          quotedAt: '2026-11-14T00:00:00.000Z',
          expiresAt: '2026-11-14T00:00:30.000Z',
          checkoutAllowed: true,
          checkoutBlockReason: null,
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    const quote = await fetchCartQuote([{ productId: 'prod-001', quantity: 2 }]);
    assert.equal(requestedUrl, '/api/checkout/quote');
    assert.equal(requestedOptions?.method, 'POST');
    assert.equal(quote.totalVnd, 500000);
    assert.equal(quote.checkoutAllowed, true);
    assert.equal(quote.lines.length, 1);
  } finally {
    global.fetch = originalFetch;
  }
});

test('createCheckout posts single SKU payload to /api/checkout', async () => {
  const originalFetch = global.fetch;
  let requestedUrl = '';
  let requestBody = '';
  let requestedCsrf = '';

  global.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    requestedUrl = String(input);
    requestBody = String(init?.body || '');
    requestedCsrf = new Headers(init?.headers).get('x-csrf-token') || '';
    return new Response(
      JSON.stringify({
        data: {
          token: 'pay_token_123',
          publicCode: 'ORD-9876',
          title: 'Claude Pro 1 Tháng',
          unitPriceVnd: 500000,
          quantity: 1,
          amountVnd: 500000,
          expiresAt: '2026-11-14T01:00:00.000Z',
          status: 'PENDING',
          mode: 'WEBSITE',
          policy: 'DIGITAL_GOODS',
          checkoutUrl: 'https://pay.payos.vn/web/123',
          qrPayload: '00020101021238570010A000000727...',
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    const payment = await createCheckout(
      {
        productId: 'prod-002',
        quantity: 1,
        idempotencyKey: 'idemp-xyz-123',
      },
      undefined,
      'csrf-checkout-token',
    );

    assert.equal(requestedUrl, '/api/checkout');
    const parsedBody = JSON.parse(requestBody);
    assert.equal(parsedBody.productId, 'prod-002');
    assert.equal(parsedBody.quantity, 1);
    assert.equal(parsedBody.idempotencyKey, 'idemp-xyz-123');
    assert.equal(requestedCsrf, 'csrf-checkout-token');

    assert.equal(payment.token, 'pay_token_123');
    assert.equal(payment.publicCode, 'ORD-9876');
    assert.equal(payment.status, 'PENDING');
  } finally {
    global.fetch = originalFetch;
  }
});

test('checkout preserves maintenance codes from string and object error responses', async () => {
  const originalFetch = global.fetch;
  try {
    for (const error of ['SALES_MAINTENANCE', { code: 'SALES_MAINTENANCE' }]) {
      global.fetch = async () =>
        Response.json({ error, requestId: 'fixture-request' }, { status: 503 });
      await assert.rejects(
        createCheckout({ productId: 'prod-002', quantity: 1, idempotencyKey: 'maintenance-test' }),
        (cause: unknown) => {
          assert.ok(cause instanceof CheckoutApiError);
          assert.equal(cause.code, 'SALES_MAINTENANCE');
          assert.equal(cause.status, 503);
          assert.equal(cause.message, 'Cửa hàng đang tạm dừng nhận đơn mới. Vui lòng thử lại sau.');
          return true;
        },
      );
    }
    global.fetch = async () => Response.json({ error: {} }, { status: 503 });
    await assert.rejects(
      createCheckout({ productId: 'prod-002', quantity: 1, idempotencyKey: 'server-test' }),
      { code: 'HTTP_503', message: 'Hệ thống thanh toán đang bận. Vui lòng thử lại sau giây lát.' },
    );
  } finally {
    global.fetch = originalFetch;
  }
});

test('fetchCheckoutStatus fetches payment status by token', async () => {
  const originalFetch = global.fetch;
  let requestedUrl = '';

  global.fetch = async (input: RequestInfo | URL) => {
    requestedUrl = String(input);
    return new Response(
      JSON.stringify({
        data: {
          token: 'token_abc',
          publicCode: 'ORD-1111',
          title: 'GitHub Copilot 1 Năm',
          unitPriceVnd: 1200000,
          quantity: 1,
          amountVnd: 1200000,
          expiresAt: '2026-11-14T02:00:00.000Z',
          status: 'PAID',
          mode: 'WEBSITE',
          policy: 'DIGITAL_GOODS',
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    const payment = await fetchCheckoutStatus('token_abc');
    assert.equal(requestedUrl, '/api/checkout/token_abc');
    assert.equal(payment.status, 'PAID');
    assert.equal(payment.publicCode, 'ORD-1111');
  } finally {
    global.fetch = originalFetch;
  }
});

test('DEFAULT_TELEGRAM_SUPPORT_URL points to official Telegram link', () => {
  assert.equal(DEFAULT_TELEGRAM_SUPPORT_URL, 'https://t.me/phohoccode');
});

test('CheckoutApiError and formatCheckoutError preserve supportUrl and requestId', () => {
  const error = new CheckoutApiError(
    'SUPPLIER_BALANCE_INSUFFICIENT',
    409,
    'Sản phẩm hiện tạm thời chưa thể thanh toán. Vui lòng liên hệ hỗ trợ.',
    'https://t.me/phohoccode',
    'req-balance-01',
  );
  assert.equal(error.code, 'SUPPLIER_BALANCE_INSUFFICIENT');
  assert.equal(error.status, 409);
  assert.equal(error.supportUrl, 'https://t.me/phohoccode');
  assert.equal(error.requestId, 'req-balance-01');

  const formatted = formatCheckoutError(error);
  assert.equal(formatted.code, 'SUPPLIER_BALANCE_INSUFFICIENT');
  assert.equal(formatted.status, 409);
  assert.equal(formatted.supportUrl, 'https://t.me/phohoccode');
  assert.equal(formatted.requestId, 'req-balance-01');
});

test('fetchCartQuote propagates Fastify V1 SUPPLIER_BALANCE_INSUFFICIENT error', async () => {
  const originalFetch = global.fetch;
  global.fetch = async () =>
    Response.json(
      {
        error: {
          code: 'SUPPLIER_BALANCE_INSUFFICIENT',
          message: 'Sản phẩm hiện tạm thời chưa thể thanh toán. Vui lòng liên hệ hỗ trợ.',
          supportUrl: 'https://t.me/phohoccode',
        },
        requestId: 'req-quote-balance-insufficient',
      },
      { status: 409 },
    );

  try {
    await assert.rejects(
      fetchCartQuote([{ productId: 'prod-001', quantity: 1 }]),
      (err: unknown) => {
        assert.ok(err instanceof CheckoutApiError);
        assert.equal(err.code, 'SUPPLIER_BALANCE_INSUFFICIENT');
        assert.equal(err.status, 409);
        assert.equal(err.supportUrl, 'https://t.me/phohoccode');
        assert.equal(err.requestId, 'req-quote-balance-insufficient');
        assert.equal(
          err.message,
          'Sản phẩm hiện tạm thời chưa thể thanh toán. Vui lòng liên hệ hỗ trợ.',
        );
        return true;
      },
    );
  } finally {
    global.fetch = originalFetch;
  }
});

test('createCheckout propagates Fastify V1 SUPPLIER_BALANCE_UNAVAILABLE error', async () => {
  const originalFetch = global.fetch;
  global.fetch = async () =>
    Response.json(
      {
        error: {
          code: 'SUPPLIER_BALANCE_UNAVAILABLE',
          message: 'Sản phẩm hiện tạm thời chưa thể thanh toán. Vui lòng liên hệ hỗ trợ.',
          supportUrl: 'https://t.me/phohoccode',
        },
        requestId: 'req-checkout-balance-unavailable',
      },
      { status: 503 },
    );

  try {
    await assert.rejects(
      createCheckout({ productId: 'prod-001', quantity: 1, idempotencyKey: 'idem-bal-01' }),
      (err: unknown) => {
        assert.ok(err instanceof CheckoutApiError);
        assert.equal(err.code, 'SUPPLIER_BALANCE_UNAVAILABLE');
        assert.equal(err.status, 503);
        assert.equal(err.supportUrl, 'https://t.me/phohoccode');
        assert.equal(err.requestId, 'req-checkout-balance-unavailable');
        return true;
      },
    );
  } finally {
    global.fetch = originalFetch;
  }
});
