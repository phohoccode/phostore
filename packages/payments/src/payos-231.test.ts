import test, { before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { isolatedTestDatabase, createLocalPool } from '@sumistore/database';
import { CatalogRepository } from '@sumistore/catalog';
import { CustomerRepository } from '@sumistore/customer';
import {
  PayosCreateError,
  PayosProviderError,
  LiveQrPayosAdapter,
  liveSdk,
  type PayosFact,
  type QrPayosPort,
  type CreateQrRequest,
  type PayosDiagnostics,
} from '@sumistore/payos';
import { PaymentEngine, type PaymentOptions } from './index.js';

let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
let clock: Date;
let product: string;
const customer = {
  callbackSecret: 'isolated-test-secret-at-least-32-characters',
  maxAgeSeconds: 3600,
};
const logs: Record<string, unknown>[] = [];
const record = (fields: Record<string, unknown>) => {
  logs.push(fields);
};
const options = (): PaymentOptions => ({
  enabled: true,
  mode: 'LIVE',
  testMode: false,
  botTestMode: false,
  testUserIds: [],
  customer,
  now: () => clock,
  ttlSeconds: 900,
  returnUrl: 'https://shop.example/return',
  cancelUrl: 'https://shop.example/cancel',
  logger: { info: record, warn: record, error: record },
});
const diagnostics = (overrides: Partial<PayosDiagnostics> = {}): PayosDiagnostics => ({
  failureCategory: 'PROVIDER_BUSINESS_REJECTED',
  providerCode: '231',
  providerDescSafe: 'Đơn thanh toán đã tồn tại',
  httpStatus: 200,
  networkCauseCode: null,
  phase: 'request',
  outcome: 'rejected',
  reconciliationNeeded: false,
  isOutcomeAmbiguous: false,
  sdkErrorName: null,
  ...overrides,
});
const collision = () => new PayosCreateError('PROVIDER_REQUEST', diagnostics());
class Fixture implements QrPayosPort {
  readonly mode = 'LIVE' as const;
  merchantFingerprint = 'a'.repeat(64);
  posts = 0;
  gets = 0;
  request!: CreateQrRequest;
  onCreate: () => Promise<void> = async () => {
    throw collision();
  };
  onGet: () => Promise<PayosFact> = async () => this.fact();
  async create(request: CreateQrRequest) {
    this.posts++;
    this.request = request;
    await this.onCreate();
    return {
      ...request,
      paymentLinkId: `link-${request.orderCode}`,
      qrCode: 'PRIVATE_QR_PAYLOAD',
      checkoutUrl: 'https://provider.example/private-checkout',
    };
  }
  async get() {
    this.gets++;
    return this.onGet();
  }
  async cancel(): Promise<PayosFact> {
    throw new Error('UNEXPECTED_CANCEL');
  }
  async verify(_body: unknown): Promise<PayosFact> {
    throw new Error('UNEXPECTED_VERIFY');
  }
  fact(overrides: Partial<PayosFact> = {}): PayosFact {
    return {
      orderCode: this.request.orderCode,
      linkAmount: this.request.amount,
      amount: 0,
      linkId: `link-${this.request.orderCode}`,
      currency: 'VND',
      reference: 'fixture-reference',
      eventKey: randomUUID(),
      status: 'PENDING',
      ...overrides,
    };
  }
  async persistBinding(material = true) {
    await db.pool.query('UPDATE payments SET payos_payment_link_id=$2 WHERE payos_order_code=$1', [
      this.request.orderCode,
      `link-${this.request.orderCode}`,
    ]);
    if (material)
      await db.pool.query(
        "UPDATE payment_intents SET qr_payload='PRIVATE_QR_PAYLOAD',checkout_url='https://provider.example/private-checkout' WHERE order_code=$1",
        [this.request.orderCode],
      );
  }
}
before(async () => {
  db = await isolatedTestDatabase();
});
beforeEach(async () => {
  logs.length = 0;
  clock = new Date();
  await db.pool.query(
    'TRUNCATE customers,categories,payment_event_inbox,payment_events,payment_notifications,payment_intents,payments,worker_jobs,orders,payos_code_authority CASCADE',
  );
  const category = (
    await db.pool.query(
      "INSERT INTO categories(supplier_category_id,name) VALUES($1,'Fixture') RETURNING id",
      [randomUUID()],
    )
  ).rows[0]!.id;
  const supplier = (
    await db.pool.query(
      "INSERT INTO supplier_products(supplier_product_id,category_id,name,cost_price_vnd,stock_qty,stock_status,supplier_active) VALUES($1,$2,'Fixture',10000,1000,'IN_STOCK',true) RETURNING id",
      [randomUUID(), category],
    )
  ).rows[0]!.id;
  const shop = (
    await db.pool.query(
      "INSERT INTO store_products(supplier_product_id,display_name) VALUES($1,'Fixture') RETURNING id",
      [supplier],
    )
  ).rows[0]!.id;
  await new CatalogRepository(db.pool, {
    minMarginBps: 1000,
    maxAgeSeconds: 3600,
    lowBalanceVnd: 1,
  }).update(
    shop,
    {
      version: 1,
      title: 'Fixture',
      description: 'Fixture',
      salePriceVnd: 25000,
      isPublished: true,
    },
    'test:admin',
  );
  product = (await new CustomerRepository(db.pool, customer).products(null, 1)).items[0]!.id;
});
after(async () => {
  await db?.close();
});
async function noPurchase() {
  assert.equal(
    (await db.pool.query("SELECT count(*)::int n FROM worker_jobs WHERE kind='PURCHASE'")).rows[0]!
      .n,
    0,
  );
}

test('100 LIVE checkouts across independent pools/instances share one allocator and exact bindings', async () => {
  const otherPool = createLocalPool(process.env, { options: `-c search_path=${db.schema},public` });
  try {
    const a = new Fixture(),
      b = new Fixture();
    a.onCreate = b.onCreate = async () => {};
    const engines = [
      new PaymentEngine(db.pool, a, options()),
      new PaymentEngine(otherPool, b, options()),
    ];
    const views = await Promise.all(
      Array.from({ length: 100 }, (_, n) =>
        engines[n % 2]!.checkout(product, String(1000 + n), `instance-${n}`),
      ),
    );
    assert.equal(new Set(views.map((v) => v.token)).size, 100);
    const rows = (
      await db.pool.query(
        'SELECT i.order_code,i.order_id,p.order_id AS payment_order,p.payos_order_code,i.merchant_fingerprint FROM payment_intents i JOIN payments p ON p.id=i.payment_id',
      )
    ).rows;
    assert.equal(rows.length, 100);
    assert.equal(new Set(rows.map((r) => String(r.order_code))).size, 100);
    assert.ok(
      rows.every(
        (r) =>
          r.order_id === r.payment_order &&
          r.order_code === r.payos_order_code &&
          r.merchant_fingerprint === a.merchantFingerprint,
      ),
    );
    assert.equal(a.posts + b.posts, 100);
  } finally {
    await otherPool.end();
  }
});

test('231 with a durable trusted link recovers only with persisted QR material; never repeats POST', async () => {
  for (const material of [true, false]) {
    const port = new Fixture();
    port.onCreate = async () => {
      await port.persistBinding(material);
      throw collision();
    };
    const engine = new PaymentEngine(db.pool, port, options());
    const user = material ? '101' : '102';
    const view = await engine.checkout(product, user, 'lost-success-response');
    assert.equal(view.status, material ? 'PENDING' : 'PAYMENT_REVIEW');
    assert.equal(view.checkoutOutcome, material ? 'PAYOS_LINK_REUSED' : 'RECONCILE_REQUIRED');
    assert.equal(await engine.qr(view.token, user), material ? 'PRIVATE_QR_PAYLOAD' : null);
    assert.equal((await engine.checkout(product, user, 'lost-success-response')).token, view.token);
    await engine.check(view.token, user);
    assert.equal(port.posts, 1);
    await noPurchase();
  }
});

test('231 historical terminal collision reissues a bounded new attempt and returns persisted QR', async () => {
  const port = new Fixture();
  let creates = 0;
  port.onCreate = async () => {
    creates++;
    if (creates === 1) throw collision();
  };
  port.onGet = async () =>
    port.fact({
      status: 'EXPIRED',
      amount: 0,
      transactionCount: 0,
      createdAt: new Date(clock.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString(),
      description: 'SS0000000000000000',
      signedMerchantFingerprint: port.merchantFingerprint,
      linkId: 'historical-link',
    });
  const engine = new PaymentEngine(db.pool, port, options());
  const result = await engine.checkout(product, '123456789', 'reissue', 1);
  assert.equal(result.status, 'PENDING');
  assert.equal(result.checkoutOutcome, 'PAYOS_COLLISION_RECOVERED');
  assert.equal(port.posts, 2);
  const rows = (await db.pool.query(
    "SELECT attempt_no,status,order_code,superseded_by,qr_payload FROM payment_intents ORDER BY attempt_no",
  )).rows;
  assert.equal(rows.length, 2);
  assert.equal(rows[0]!.status, 'FAILED');
  assert.equal(rows[1]!.attempt_no, 2);
  assert.notEqual(String(rows[0]!.order_code), String(rows[1]!.order_code));
  assert.ok(rows[1]!.qr_payload);
  const repeats = await Promise.all(Array.from({length:20},()=>new PaymentEngine(db.pool,port,options()).checkout(product,'123456789','reissue',1)));
  assert.ok(repeats.every(v=>v.token===result.token));
  assert.equal(port.posts,2);
  await assert.rejects(engine.qr(result.token,'999'),/PAYMENT_NOT_FOUND/);
});

function historicalFact(port: Fixture, overrides: Partial<PayosFact> = {}): PayosFact {
  return port.fact({status:'EXPIRED',amount:0,transactionCount:0,
    createdAt:new Date(clock.getTime()-172800000).toISOString(),
    description:'SS0000000000000000',signedMerchantFingerprint:port.merchantFingerprint,
    linkId:'historical-link',...overrides});
}

test('historical collision proof rejects money, missing identity/signature, wrong merchant/code and clock anomalies',async()=>{
  const cases: Partial<PayosFact>[]=[
    {amount:1},{transactionCount:1},{description:'unrecognized'},
    {signedMerchantFingerprint:'b'.repeat(64)},
    {createdAt:new Date(clock.getTime()+1000).toISOString()},
    {createdAt:new Date(clock.getTime()-1000).toISOString()},
    {createdAt:'not-a-time'},{orderCode:1},{currency:'USD'},
    {status:'PENDING'},{status:'PAID'},{status:'PAYMENT_REVIEW'},
  ];
  for (const [i,override] of cases.entries()) {
    const port=new Fixture();
    port.onGet=async()=>historicalFact(port,override);
    const engine=new PaymentEngine(db.pool,port,options());
    const view=await engine.checkout(product,String(9000+i),'unsafe-proof');
    assert.equal(view.status,'PAYMENT_REVIEW',JSON.stringify(override));
    assert.equal(port.posts,1);
    assert.equal(await engine.qr(view.token,String(9000+i)),null);
  }
});

test('repeated proven collisions stop at three attempts; restart and clicks cannot reset budget',async()=>{
  const port=new Fixture();
  port.onGet=async()=>historicalFact(port);
  const engine=new PaymentEngine(db.pool,port,options());
  const view=await engine.checkout(product,'123','bounded');
  assert.equal(view.status,'PAYMENT_REVIEW');
  assert.equal(port.posts,3);
  assert.equal(port.gets,3);
  const rows=(await db.pool.query('SELECT attempt_no,superseded_by FROM payment_intents ORDER BY attempt_no')).rows;
  assert.deepEqual(rows.map(r=>r.attempt_no),[1,2,3]);
  assert.equal(rows.filter(r=>!r.superseded_by).length,1);
  await new PaymentEngine(db.pool,port,options()).checkout(product,'123','bounded');
  assert.equal(port.posts,3);
});

test('replacement POST outcome unknown never creates a third attempt even with terminal GET',async()=>{
  const port=new Fixture();
  port.onCreate=async()=>{ if(port.posts===1) throw collision(); throw new Error('lost-response'); };
  port.onGet=async()=>historicalFact(port);
  const engine=new PaymentEngine(db.pool,port,options());
  const view=await engine.checkout(product,'123','lost-replacement');
  assert.equal(view.status,'PAYMENT_REVIEW');
  assert.equal(port.posts,2);
  assert.equal((await db.pool.query('SELECT count(*)::int n FROM payment_intents')).rows[0]!.n,2);
});

test('two instances racing the same callback reserve one intent and POST at most once', async () => {
  const port = new Fixture();
  let enter!: () => void, release!: () => void;
  const entered = new Promise<void>((resolve) => {
    enter = resolve;
  });
  const barrier = new Promise<void>((resolve) => {
    release = resolve;
  });
  port.onCreate = async () => {
    enter();
    await barrier;
  };
  const a = new PaymentEngine(db.pool, port, options());
  const b = new PaymentEngine(db.pool, port, options());
  const pending = a.checkout(product, '101', 'same-callback');
  await entered;
  const concurrent = await b.checkout(product, '101', 'same-callback');
  assert.equal(concurrent.status, 'CREATE_PENDING');
  assert.equal(concurrent.checkoutOutcome, 'LOCAL_INTENT_CREATED');
  release();
  const created = await pending;
  assert.equal(created.status, 'PENDING');
  assert.equal(created.token, concurrent.token);
  assert.equal(
    (await b.checkout(product, '101', 'same-callback')).checkoutOutcome,
    'PAYOS_LINK_REUSED',
  );
  assert.equal(port.posts, 1);
  assert.equal((await db.pool.query('SELECT count(*)::int n FROM payment_intents')).rows[0]!.n, 1);
});

test('unbound old remote PENDING/PAID/EXPIRED/CANCELED/PROCESSING cannot prove ownership or allow replacement', async () => {
  for (const [index, status] of (
    ['PENDING', 'PAID', 'EXPIRED', 'CANCELED', 'PAYMENT_REVIEW'] as const
  ).entries()) {
    const port = new Fixture();
    port.onGet = async () => port.fact({ status, amount: status === 'PAID' ? 25000 : 0 });
    const engine = new PaymentEngine(db.pool, port, options());
    const user = String(110 + index);
    const view = await engine.checkout(product, user, 'old-remote');
    assert.equal(view.status, 'PAYMENT_REVIEW');
    assert.equal(await engine.qr(view.token, user), null);
    clock = new Date(clock.getTime() + 901_000);
    assert.equal((await engine.checkout(product, user, 'different-callback')).token, view.token);
    assert.equal(port.posts, 1);
    assert.equal(port.gets, 1);
    await noPurchase();
  }
});

test('bound remote mismatch in amount/link/order/merchant/currency always requires manual reconciliation', async () => {
  const overrides: Partial<PayosFact>[] = [
    { linkAmount: 1 },
    { linkId: 'other-link' },
    { orderCode: 123 },
    { currency: 'USD' },
    {},
  ];
  for (const [index, override] of overrides.entries()) {
    const port = new Fixture();
    port.onCreate = async () => {
      await port.persistBinding();
      throw collision();
    };
    port.onGet = async () => {
      if (index === 4) port.merchantFingerprint = 'b'.repeat(64);
      return port.fact(override);
    };
    const view = await new PaymentEngine(db.pool, port, options()).checkout(
      product,
      String(120 + index),
      'mismatch',
    );
    assert.equal(view.status, 'PAYMENT_REVIEW');
    assert.equal(port.posts, 1);
    await noPurchase();
  }
});

test('101/timeout/429/401/malformed GET consume a durable bounded budget across restarted instances', async () => {
  const failures = [
    diagnostics({ providerCode: '101' }),
    diagnostics({
      providerCode: null,
      failureCategory: 'PROVIDER_TIMEOUT',
      httpStatus: null,
      outcome: 'failed',
    }),
    diagnostics({
      providerCode: null,
      failureCategory: 'PROVIDER_HTTP_ERROR',
      httpStatus: 429,
      outcome: 'failed',
    }),
    diagnostics({
      providerCode: null,
      failureCategory: 'PROVIDER_HTTP_ERROR',
      httpStatus: 401,
      outcome: 'failed',
    }),
    diagnostics({
      providerCode: null,
      failureCategory: 'PROVIDER_HTTP_ERROR',
      httpStatus: 403,
      outcome: 'failed',
    }),
    diagnostics({
      providerCode: null,
      failureCategory: 'PROVIDER_MALFORMED_RESPONSE',
      outcome: 'failed',
    }),
  ];
  for (const [index, failure] of failures.entries()) {
    const port = new Fixture();
    port.onGet = async () => {
      throw new PayosProviderError('lookup_payment_link', failure);
    };
    const engine = new PaymentEngine(db.pool, port, options());
    const user = String(140 + index);
    const view = await engine.checkout(product, user, 'bounded');
    const terminal = failure.httpStatus === 401 || failure.httpStatus === 403;
    assert.equal(view.status, terminal ? 'PAYMENT_REVIEW' : 'CREATE_UNKNOWN');
    const restarted = new PaymentEngine(db.pool, port, options());
    await Promise.all(Array.from({ length: 10 }, () => restarted.check(view.token, user)));
    assert.equal(port.gets, 1); // backoff/lease cannot be bypassed with callbacks
    for (let attempt = 0; attempt < 4; attempt++) {
      clock = new Date(clock.getTime() + 61_000);
      await Promise.all([engine.check(view.token, user), restarted.check(view.token, user)]);
    }
    assert.equal(port.gets, terminal ? 1 : 3);
    assert.equal((await restarted.status(view.token, user)).status, 'PAYMENT_REVIEW');
    assert.equal((await restarted.checkout(product, user, 'new-key')).token, view.token);
    assert.equal(port.posts, 1);
    await noPurchase();
  }
});

test('ambiguous POST timeout followed by remote 101 keeps the same code after TTL and never retries create', async () => {
  const port = new Fixture();
  port.onCreate = async () => {
    throw new PayosCreateError(
      'PROVIDER_REQUEST',
      diagnostics({
        providerCode: null,
        httpStatus: null,
        failureCategory: 'PROVIDER_TIMEOUT',
        outcome: 'unknown',
        reconciliationNeeded: true,
        isOutcomeAmbiguous: true,
      }),
    );
  };
  port.onGet = async () => {
    throw new PayosProviderError('lookup_payment_link', diagnostics({ providerCode: '101' }));
  };
  const engine = new PaymentEngine(db.pool, port, options());
  const view = await engine.checkout(product, '101', 'timeout');
  assert.equal(view.checkoutOutcome, 'PAYMENT_UNKNOWN');
  clock = new Date(clock.getTime() + 901_000);
  assert.equal((await engine.checkout(product, '101', 'new-callback')).token, view.token);
  assert.equal(port.posts, 1);
  assert.equal(await engine.qr(view.token, '101'), null);
  await noPurchase();
});

test('signed early webhook requires the unique persisted order description, duplicate events capture once', async () => {
  for (const matches of [true, false]) {
    const port = new Fixture();
    const sdk = liveSdk({
      clientId: 'fixture',
      apiKey: 'fixture',
      checksumKey: 'fixture',
      baseURL: 'https://provider.example',
      fetchImpl: async () => {
        throw new Error('NO_NETWORK');
      },
    });
    const verifier = new LiveQrPayosAdapter(sdk, { timeoutMs: 1000, maxRetries: 0 });
    port.verify = (body) => verifier.verify(body);
    const engine = new PaymentEngine(db.pool, port, options());
    port.onCreate = async () => {
      const data = {
        orderCode: port.request.orderCode,
        amount: port.request.amount,
        paymentLinkId: `link-${port.request.orderCode}`,
        description: matches ? port.request.description : 'SS0000000000000000',
        currency: 'VND',
        reference: `bank-${port.request.orderCode}`,
        accountNumber: 'fixture',
        transactionDateTime: '2026-11-11 00:00:00',
        code: '00',
        desc: 'success',
      };
      const body = {
        code: '00',
        desc: 'success',
        success: true,
        data,
        signature: await sdk.crypto.createSignatureFromObj(data, sdk.checksumKey),
      };
      await Promise.all([engine.webhook(body), engine.webhook(body)]);
    };
    const user = matches ? '101' : '102';
    const view = await engine.checkout(product, user, 'early');
    assert.equal(view.status, matches ? 'PAID' : 'PAYMENT_REVIEW');
    assert.equal((await engine.checkout(product, user, 'early')).token, view.token);
    assert.equal(port.posts, 1);
    assert.equal(
      (await db.pool.query("SELECT count(*)::int n FROM worker_jobs WHERE kind='PURCHASE'"))
        .rows[0]!.n,
      1,
    );
    assert.equal(await engine.qr(view.token, user), null);
  }
});

test('checkout logs state intent/link/reconcile stages and omit QR URLs, callback tokens and raw exceptions', async () => {
  const port = new Fixture();
  port.onGet = async () => port.fact({ status: 'PAID', amount: 25000 });
  const engine = new PaymentEngine(db.pool, port, options());
  const view = await engine.checkout(product, '101', 'log-case');
  assert.ok(
    logs.some((e) => e.event === 'payment.code.reserved' && e.outcome === 'LOCAL_INTENT_CREATED'),
  );
  assert.ok(
    logs.some((e) => e.event === 'payos.create.failed' && e.outcome === 'PAYOS_ALREADY_EXISTS'),
  );
  assert.ok(
    logs.some(
      (e) => e.event === 'payment.checkout.completed' && e.outcome === 'RECONCILE_REQUIRED',
    ),
  );
  assert.ok(!logs.some((e) => e.outcome === 'succeeded' || e.outcome === 'PAYOS_LINK_CREATED'));
  const serialized = JSON.stringify(logs);
  for (const secret of [
    view.token,
    view.publicCode,
    product,
    'PRIVATE_QR_PAYLOAD',
    'https://provider.example/private-checkout',
  ])
    assert.ok(!serialized.includes(secret));
  assert.ok(
    logs
      .filter((e) => e.operation === 'checkout' || e.operation === 'reserve_order_code')
      .every((e) => !e.httpMethod),
  );
  await noPurchase();
});

test('bound PAID lookup waits for a verified webhook, suppresses QR and blocks a replacement order', async () => {
  const port = new Fixture();
  port.onCreate = async () => {};
  const engine = new PaymentEngine(db.pool, port, options());
  const view = await engine.checkout(product, '101', 'paid-get');
  port.onGet = async () => port.fact({ status: 'PAID', amount: 25000 });
  const waiting = await engine.check(view.token, '101');
  assert.equal(waiting.status, 'PENDING');
  assert.equal(waiting.checkoutOutcome, 'RECONCILE_REQUIRED');
  assert.equal(await engine.qr(view.token, '101'), null);
  assert.equal((await engine.checkout(product, '101', 'new-callback')).token, view.token);
  assert.equal(port.posts, 1);
  await noPurchase();
  assert.ok(
    logs.some((e) => e.event === 'payment.reconcile.result' && e.outcome === 'RECONCILE_REQUIRED'),
  );
});

test('bound recovery refuses closed/processing/paid links and expired local QR material', async () => {
  for (const [index, status] of (
    ['PAID', 'CANCELED', 'EXPIRED', 'PAYMENT_REVIEW', 'PENDING'] as const
  ).entries()) {
    const port = new Fixture();
    port.onCreate = async () => {
      await port.persistBinding();
      throw collision();
    };
    port.onGet = async () => {
      if (status === 'PENDING') clock = new Date(clock.getTime() + 901_000);
      return port.fact({ status, amount: status === 'PAID' ? 25000 : 0 });
    };
    const engine = new PaymentEngine(db.pool, port, options());
    const user = String(160 + index);
    const view = await engine.checkout(product, user, 'bound-status');
    assert.equal(view.status, 'PAYMENT_REVIEW');
    assert.equal(await engine.qr(view.token, user), null);
    assert.equal(port.posts, 1);
    await noPurchase();
  }
});
