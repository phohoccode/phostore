import assert from 'node:assert/strict';
import test from 'node:test';
import { reconcileCartItems, type CartItem } from './cart-context';

const items: CartItem[] = [
  {
    productId: 'chatgpt-plus',
    slug: 'chatgpt-plus',
    title: 'ChatGPT Plus',
    priceVnd: 100000,
    quantity: 2,
  },
  {
    productId: 'gmail-domain',
    slug: 'gmail-domain',
    title: 'Gmail Domain',
    priceVnd: 50000,
    quantity: 4,
  },
];

test('paid checkout decrements only the purchased quantity and preserves other cart lines', () => {
  const next = reconcileCartItems(items, 'chatgpt-plus', 1);

  assert.deepEqual(next, [
    { ...items[0], quantity: 1 },
    items[1],
  ]);
  assert.deepEqual(items[0], {
    productId: 'chatgpt-plus',
    slug: 'chatgpt-plus',
    title: 'ChatGPT Plus',
    priceVnd: 100000,
    quantity: 2,
  });
});

test('paid checkout removes only the purchased line when its quantity is exhausted', () => {
  const next = reconcileCartItems(items, 'product-chatgpt-plus', 2);

  assert.deepEqual(next, [items[1]]);
});

test('a larger paid quantity never removes unrelated lines or creates negative quantities', () => {
  const next = reconcileCartItems(items, 'chatgpt-plus', 10);

  assert.deepEqual(next, [items[1]]);
});
