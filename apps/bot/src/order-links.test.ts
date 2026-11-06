import test from 'node:test';
import assert from 'node:assert/strict';
import { orders } from './presenters.js';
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
  assert.equal(screen.entities?.length, 10);
  assert.ok(screen.text.length <= 4096);
  assert.match(screen.text, /07\/11\/2026 00:54/);
  assert.match(screen.text, /25\.000/);
  assert.match(screen.text, /Hết hạn thanh toán/);
  assert.match(screen.text, /<b>Khóa & tài khoản<\/b>/);
  screen.entities!.forEach((e, i) => {
    assert.equal(e.type, 'text_link');
    assert.equal(screen.text.slice(e.offset, e.offset + e.length), 'Mở đơn');
    assert.equal('url' in e ? e.url : null, links[fixtures[i]!.publicCode]);
    assert.ok(screen.text.slice(0, e.offset).endsWith(`${fixtures[i]!.publicCode} | `));
  });
  assert.ok(!screen.text.includes('token='));
  assert.ok(
    screen.keyboard.inline_keyboard
      .flat()
      .some((b) => 'callback_data' in b && b.callback_data === 'home'),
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
  assert.equal(orders(fixtures).entities?.length, 0);
  assert.match(orders(fixtures).text, /đang được cấu hình/);
});
