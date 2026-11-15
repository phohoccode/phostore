import type { CartItem } from './cart-context';

export type StoredCart = { items: CartItem[]; paidTokens: string[] };
export const CART_STATE_KEY = 'phostore_cart_state_v2';
const ITEMS_KEY = 'phostore_cart_v1';
const RECEIPTS_KEY = 'phostore_reconciled_payments_v1';
export const CART_CHANGE_EVENT = 'phostore_cart_change';

function validItems(value: unknown): CartItem[] {
  return Array.isArray(value)
    ? value.filter((item): item is CartItem =>
        Boolean(
          item &&
          typeof item.productId === 'string' &&
          typeof item.slug === 'string' &&
          typeof item.title === 'string' &&
          Number.isSafeInteger(item.priceVnd) &&
          item.priceVnd > 0 &&
          Number.isSafeInteger(item.quantity) &&
          item.quantity > 0 &&
          item.quantity <= 100,
        ),
      )
    : [];
}
export function readStoredCart(): StoredCart {
  if (typeof window === 'undefined') return { items: [], paidTokens: [] };
  try {
    const state = JSON.parse(localStorage.getItem(CART_STATE_KEY) || 'null');
    const tokens = state?.paidTokens ?? JSON.parse(localStorage.getItem(RECEIPTS_KEY) || '[]');
    return {
      items: validItems(state?.items ?? JSON.parse(localStorage.getItem(ITEMS_KEY) || '[]')),
      paidTokens: Array.isArray(tokens)
        ? tokens.filter((token): token is string => typeof token === 'string')
        : [],
    };
  } catch {
    return { items: [], paidTokens: [] };
  }
}
function persist(state: StoredCart) {
  // This single record commits quantities and receipt deduplication together.
  localStorage.setItem(CART_STATE_KEY, JSON.stringify(state));
  try {
    localStorage.setItem(ITEMS_KEY, JSON.stringify(state.items));
    localStorage.setItem(RECEIPTS_KEY, JSON.stringify(state.paidTokens));
  } catch {
    /* Compatibility mirrors are not the authoritative record. */
  }
  window.dispatchEvent(new Event(CART_CHANGE_EVENT));
}
let database: Promise<IDBDatabase> | undefined;
function openDatabase() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('phostore_cart_v2', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('state');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return database;
}
export async function mutateStoredCart(
  update: (state: StoredCart) => StoredCart,
): Promise<StoredCart> {
  if (navigator.locks)
    return navigator.locks.request('phostore_cart_v2', () => {
      const next = update(readStoredCart());
      persist(next);
      return next;
    });
  // Older browsers use an actual read/write transaction, never a get/set
  // localStorage pseudo-lock. All tabs serialize on the same object store.
  const db = await openDatabase();
  return new Promise<StoredCart>((resolve, reject) => {
    const transaction = db.transaction('state', 'readwrite');
    const store = transaction.objectStore('state');
    const request = store.get('cart');
    let next: StoredCart;
    request.onsuccess = () => {
      try {
        next = update(request.result ?? readStoredCart());
        store.put(next, 'cart');
      } catch {
        transaction.abort();
      }
    };
    transaction.oncomplete = () => {
      try {
        persist(next);
      } catch {
        /* IDB is durable; mirror on the next successful read. */
      }
      resolve(next);
    };
    transaction.onabort = () => reject(transaction.error ?? new Error('CART_STORAGE_UNAVAILABLE'));
    transaction.onerror = () => reject(transaction.error);
  });
}
