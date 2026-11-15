import test from 'node:test';
import assert from 'node:assert/strict';
import { CART_STATE_KEY, mutateStoredCart, readStoredCart, type StoredCart } from './cart-storage';
import { reconcileCartItems } from './cart-context';

test('shared storage serializes cart writes and paid receipts across tabs without evicting old receipts', async () => {
  const descriptors = new Map(
    ['window', 'navigator', 'localStorage'].map((name) => [
      name,
      Object.getOwnPropertyDescriptor(globalThis, name),
    ]),
  );
  const values = new Map<string, string>();
  let queue: Promise<unknown> = Promise.resolve();
  let failedWrite = false;
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (failedWrite && key === CART_STATE_KEY) throw new Error('STORAGE_FULL');
      values.set(key, value);
    },
  };
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { dispatchEvent() {} },
  });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      locks: {
        request: (_name: string, callback: () => unknown) => {
          const next = queue.then(callback);
          queue = next.catch(() => {});
          return next;
        },
      },
    },
  });
  try {
    values.set(
      CART_STATE_KEY,
      JSON.stringify({
        items: [
          {
            productId: 'fixture',
            title: 'Fixture',
            slug: 'fixture',
            quantity: 100,
            priceVnd: 1000,
          },
        ],
        paidTokens: [],
      }),
    );
    const receipt =
      (token: string) =>
      (state: StoredCart): StoredCart =>
        state.paidTokens.includes(token)
          ? state
          : {
              items: reconcileCartItems(state.items, 'fixture', 1),
              paidTokens: [...state.paidTokens, token],
            };
    await Promise.all(Array.from({ length: 30 }, () => mutateStoredCart(receipt('one-payment'))));
    assert.equal(readStoredCart().items[0]!.quantity, 99);
    await Promise.all(
      Array.from({ length: 30 }, () =>
        mutateStoredCart((state) => ({
          ...state,
          items: state.items.map((item) => ({ ...item, quantity: item.quantity - 1 })),
        })),
      ),
    );
    assert.equal(readStoredCart().items[0]!.quantity, 69);
    for (let n = 0; n < 150; n++)
      await mutateStoredCart((state) => ({
        ...state,
        paidTokens: [...state.paidTokens, `old-${n}`],
      }));
    await mutateStoredCart(receipt('one-payment'));
    assert.equal(readStoredCart().items[0]!.quantity, 69);
    assert.equal(readStoredCart().paidTokens.length, 151);
    failedWrite = true;
    await assert.rejects(mutateStoredCart(receipt('retry-payment')), /STORAGE_FULL/);
    assert.equal(readStoredCart().paidTokens.includes('retry-payment'), false);
    failedWrite = false;
    await mutateStoredCart(receipt('retry-payment'));
    assert.equal(readStoredCart().items[0]!.quantity, 68);
  } finally {
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
});
