import test from 'node:test';
import assert from 'node:assert/strict';
import { orders, orderResolution, openOrder, contentContext } from './presenters.js';
import { botContentRegistry } from '@sumistore/contracts';
import type { CustomerOrder } from '@sumistore/customer';

const fixtures: CustomerOrder[] = Array.from({ length: 10 }, (_, i) => ({
  publicCode: `SSORDER${i}`,
  productTitle: '<b>Khóa & tài khoản</b> ' + '😀'.repeat(200),
  quantity: i + 1,
  amountVnd: 25000 * (i + 1),
  state: i === 0 ? 'EXPIRED' : i === 1 ? 'PENDING_PAYMENT' : 'DELIVERED',
  createdAt: '2026-11-06T17:54:00Z',
}));
test('P10 ten order links have exact text entity mapping, literal HTML, VN time/VND and bounded Telegram length', () => {
  const links = Object.fromEntries(
    fixtures.map((f, i) => [
      f.publicCode,
      `https://shop.example.com/customer/orders/open#token=${String(i).repeat(43)}`,
    ]),
  );
  const screen = orders(fixtures, links);
  assert.equal(screen.entities?.length, 20);
  assert.ok(screen.text.length <= 4096);
  assert.match(screen.text, /07\/11\/2026 00:54/);
  assert.match(screen.text, /25\.000/);
  assert.match(screen.text, /Hết hạn thanh toán/);
  assert.match(screen.text, /<b>Khóa & tài khoản<\/b>/);
  screen
    .entities!.filter((e) => e.type === 'text_link')
    .forEach((e, i) => {
      assert.equal(e.type, 'text_link');
      assert.equal(screen.text.slice(e.offset, e.offset + e.length), 'Mở đơn');
      assert.equal('url' in e ? e.url : null, links[fixtures[i]!.publicCode]);
      assert.ok(screen.text.slice(0, e.offset).endsWith(`${fixtures[i]!.publicCode} | `));
    });
  assert.ok(!screen.text.includes('token='));
  assert.deepEqual(
    screen
      .entities!.filter((e) => e.type === 'code')
      .map((e) => screen.text.slice(e.offset, e.offset + e.length)),
    fixtures.map((o) => o.publicCode),
  );
  const orderRows = screen.keyboard.inline_keyboard.filter((row) => row.some((b) => 'url' in b));
  assert.equal(orderRows.length, fixtures.length);
  orderRows.forEach((row, i) => {
    assert.equal(row.length, 1);
    assert.deepEqual(row[0], {
      text: `📄 Mở đơn ${fixtures[i]!.publicCode}`,
      url: links[fixtures[i]!.publicCode],
    });
  });
  assert.ok(screen.keyboard.inline_keyboard.flat().every((button) => !('copy_text' in button)));
  assert.ok(
    screen.keyboard.inline_keyboard
      .flat()
      .some((b) => 'callback_data' in b && b.callback_data === 'home'),
  );
});

test('order list keeps paid status and pagination while only opening links for listed orders', () => {
  const link = `https://shop.example.com/customer/orders/open#token=${'a'.repeat(43)}`;
  const screen = orders(
    [
      { ...fixtures[0]!, paymentState: 'PAID' },
      { ...fixtures[1]!, paymentState: 'PENDING_PAYMENT' },
    ],
    { SSORDER0: link, SSNOTLISTED: link },
    false,
    { page: 2, hasNext: true },
  );
  const buttons = screen.keyboard.inline_keyboard.flat();
  assert.deepEqual(
    buttons.filter((button) => 'url' in button),
    [{ text: '📄 Mở đơn SSORDER0', url: link }],
  );
  for (const data of ['orders:1', 'orders:3', 'ordercheck:SSORDER0', 'support', 'home'])
    assert.ok(buttons.some((button) => 'callback_data' in button && button.callback_data === data));
  assert.ok(buttons.every((button) => !('copy_text' in button)));
  assert.ok(
    buttons.some(
      (button) => 'callback_data' in button && button.callback_data === 'ordercheck:SSORDER1',
    ),
  );
  assert.ok(buttons.every((button) => !('url' in button) || button.url === link));
});

test('Telegram URL fallback copies the private link rather than the order code', () => {
  const link = `http://localhost:3000/customer/orders/open#token=${'a'.repeat(43)}`;
  const screen = orders([fixtures[0]!], { SSORDER0: link }, true);
  const buttons = screen.keyboard.inline_keyboard.flat();
  assert.ok(buttons.every((button) => !('url' in button)));
  assert.deepEqual(
    buttons.filter((button) => 'copy_text' in button),
    [{ text: '📋 Sao chép link SSORDER0', copy_text: { text: link } }],
  );
  assert.match(screen.text, /Sao chép link/);
});

test('P17 status can open the owner-bound order link with a native URL action', () => {
  const link = `https://shop.example.com/customer/orders/open#token=${'a'.repeat(43)}`;
  const screen = openOrder('SSORDER0', link);
  assert.ok(screen.entities?.some((entity) => entity.type === 'code'));
  assert.ok(screen.keyboard.inline_keyboard.flat().some((button) => 'url' in button));
  assert.ok(screen.keyboard.inline_keyboard.flat().some((button) => 'copy_text' in button));
});
test('order status highlights and copies the same order code', () => {
  const screen = orderResolution({
    publicCode: 'SSSTATUS01',
    paymentState: 'PAID',
    purchaseState: 'RECONCILING',
    fulfillmentState: 'NOT_READY',
    resolutionState: 'RECONCILING',
    refundStatus: null,
    canRequestRefund: false,
  });
  const entity = screen.entities![0]!;
  assert.equal(entity.type, 'code');
  assert.equal(screen.text.slice(entity.offset, entity.offset + entity.length), 'SSSTATUS01');
  assert.ok(
    screen.keyboard.inline_keyboard
      .flat()
      .some((button) => 'copy_text' in button && button.copy_text.text === 'SSSTATUS01'),
  );
});
test('P10 no unsafe or supplier URL can enter a rendered order list', () => {
  for (const origin of [
    'http://shop.example.com',
    'https://localhost',
    'https://127.0.0.1',
    'https://sumistore.me',
    'https://10.0.0.1',
  ])
    assert.throws(() =>
      orders([fixtures[0]!], {
        SSORDER0: `${origin}/customer/orders/open#token=${'a'.repeat(43)}`,
      }),
    );
  assert.equal(orders([]).entities, undefined);
  assert.equal(orders(fixtures).entities?.length, 10);
  assert.match(orders(fixtures).text, /Chưa mở được trang chi tiết đơn/);
  assert.ok(
    orders(fixtures)
      .keyboard.inline_keyboard.flat()
      .every((button) => !('url' in button) && !('copy_text' in button)),
  );
});

test('P12 maximum editable copy and five orders stay within Telegram limits', () => {
  const values = Object.fromEntries(
    botContentRegistry
      .filter((f) => f.key.startsWith('orders.'))
      .map((f) => [f.key, 'V'.repeat(f.maxLength)]),
  );
  const page = fixtures.slice(0, 5).map((o, i) => ({
    ...o,
    productTitle: 'P'.repeat(500),
    publicCode: 'C'.repeat(39) + i,
    paymentState: 'PAID',
    purchaseState: 'RECONCILING',
    fulfillmentState: 'DELIVERY_UNCERTAIN',
    state: i === 0 ? ('PENDING_PAYMENT' as const) : ('DELIVERED' as const),
  }));
  const host = `${'a'.repeat(63)}.${'b'.repeat(63)}.${'c'.repeat(63)}.example.com`;
  const links = Object.fromEntries(
    page.map((o) => [o.publicCode, `https://${host}/customer/orders/open#token=${'a'.repeat(43)}`]),
  );
  for (const copyLinks of [false, true]) {
    const screen = contentContext.run(values, () =>
      orders(page, links, copyLinks, { page: 1, hasNext: true }),
    );
    assert.ok(screen.text.length <= 4096);
    assert.ok(
      screen.keyboard.inline_keyboard
        .flat()
        .every((b) => !('callback_data' in b) || Buffer.byteLength(b.callback_data) <= 64),
    );
    if (copyLinks) {
      // Telegram copy_text is limited to 256 characters. Long links remain in the message.
      assert.ok(screen.keyboard.inline_keyboard.flat().every((b) => !('copy_text' in b)));
      assert.ok(screen.entities?.some((e) => e.type === 'code' && e.length > 256));
    }
  }
});
