'use client';

import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useMemo,
} from 'react';

export interface CartItem {
  productId: string;
  slug: string;
  title: string;
  priceVnd: number;
  quantity: number;
  categoryName?: string;
}

export interface CheckoutDraft extends CartItem {
  currency: 'VND';
  cartLineId: string;
  version?: number;
  quotedPriceVnd?: number;
  createdAt: string;
  paymentToken?: string;
}

export interface CartContextValue {
  items: CartItem[];
  distinctItemCount: number;
  totalQuantity: number;
  estimatedTotalVnd: number;
  isLoaded: boolean;
  addItem: (
    item: {
      productId: string;
      slug: string;
      title: string;
      priceVnd: number;
      categoryName?: string;
    },
    quantity?: number,
  ) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  removeItem: (productId: string) => void;
  clearCart: () => void;
  checkoutDraft: CheckoutDraft | null;
  selectItemForCheckout: (productId: string, fallbackItem?: CartItem) => void;
  setCheckoutQuoteSnapshot: (productId: string, unitPriceVnd: number, version: number) => void;
  setCheckoutPaymentToken: (paymentToken: string) => void;
  clearCheckoutDraft: () => void;
  reconcilePaidCheckout: (paymentToken: string, productId: string, quantity: number) => void;
}

const CART_STORAGE_KEY = 'phostore_cart_v1';
const CART_EVENT_NAME = 'phostore_cart_change';
const CHECKOUT_DRAFT_STORAGE_KEY = 'phostore_checkout_draft_v1';
const RECONCILED_PAYMENTS_STORAGE_KEY = 'phostore_reconciled_payments_v1';
const RECONCILIATION_LOCK_PREFIX = 'phostore_reconcile_lock_v1:';

const CartContext = createContext<CartContextValue | null>(null);

function normalizeProductId(id: string): string {
  return id.replace(/^product-/, '');
}

export function reconcileCartItems(
  items: CartItem[],
  productId: string,
  purchasedQuantity: number,
): CartItem[] {
  const canonicalId = normalizeProductId(productId);
  return items.flatMap((item) => {
    if (normalizeProductId(item.productId) !== canonicalId) return [item];
    const remaining = item.quantity - purchasedQuantity;
    return remaining > 0 ? [{ ...item, quantity: remaining }] : [];
  });
}

function loadCartFromStorage(): CartItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) =>
        item &&
        typeof item.productId === 'string' &&
        typeof item.slug === 'string' &&
        typeof item.title === 'string' &&
        typeof item.priceVnd === 'number' &&
        typeof item.quantity === 'number' &&
        item.quantity > 0,
    );
  } catch {
    return [];
  }
}

function saveCartToStorage(items: CartItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
    window.dispatchEvent(new Event(CART_EVENT_NAME));
  } catch {
    // Ignore storage quota errors
  }
}

function loadCheckoutDraftFromStorage(): CheckoutDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(CHECKOUT_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CheckoutDraft>;
    if (
      !parsed ||
      typeof parsed.productId !== 'string' ||
      typeof parsed.slug !== 'string' ||
      typeof parsed.title !== 'string' ||
      typeof parsed.priceVnd !== 'number' ||
      typeof parsed.quantity !== 'number' ||
      parsed.quantity < 1 ||
      typeof parsed.createdAt !== 'string'
    ) {
      return null;
    }
    const productId = normalizeProductId(parsed.productId);
    return {
      ...(parsed as CheckoutDraft),
      productId,
      currency: 'VND',
      cartLineId: typeof parsed.cartLineId === 'string' ? parsed.cartLineId : productId,
    };
  } catch {
    return null;
  }
}

function saveCheckoutDraftToStorage(draft: CheckoutDraft | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (draft) window.sessionStorage.setItem(CHECKOUT_DRAFT_STORAGE_KEY, JSON.stringify(draft));
    else window.sessionStorage.removeItem(CHECKOUT_DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage errors; the in-memory draft remains authoritative for this render.
  }
}

function loadReconciledPayments(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const parsed = JSON.parse(window.localStorage.getItem(RECONCILED_PAYMENTS_STORAGE_KEY) || '[]');
    return new Set(
      Array.isArray(parsed)
        ? parsed.filter((token): token is string => typeof token === 'string').slice(-100)
        : [],
    );
  } catch {
    return new Set();
  }
}

function saveReconciledPayment(token: string): void {
  if (typeof window === 'undefined') return;
  try {
    const tokens = loadReconciledPayments();
    tokens.add(token);
    window.localStorage.setItem(
      RECONCILED_PAYMENTS_STORAGE_KEY,
      JSON.stringify(Array.from(tokens).slice(-100)),
    );
  } catch {
    // Ignore storage errors; the server payment remains the source of truth.
  }
}

function claimReconciliationLock(token: string): string | null {
  if (typeof window === 'undefined') return null;
  const owner = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const key = `${RECONCILIATION_LOCK_PREFIX}${token}`;
  try {
    const current = JSON.parse(window.localStorage.getItem(key) || 'null') as
      | { owner?: string; expiresAt?: number }
      | null;
    if (current?.expiresAt && current.expiresAt > Date.now()) return null;
    window.localStorage.setItem(key, JSON.stringify({ owner, expiresAt: Date.now() + 5000 }));
    const confirmed = JSON.parse(window.localStorage.getItem(key) || 'null') as
      | { owner?: string }
      | null;
    return confirmed?.owner === owner ? owner : null;
  } catch {
    return null;
  }
}

function releaseReconciliationLock(token: string, owner: string): void {
  if (typeof window === 'undefined') return;
  const key = `${RECONCILIATION_LOCK_PREFIX}${token}`;
  try {
    const current = JSON.parse(window.localStorage.getItem(key) || 'null') as
      | { owner?: string }
      | null;
    if (current?.owner === owner) window.localStorage.removeItem(key);
  } catch {
    // A stale lock expires automatically.
  }
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [checkoutDraft, setCheckoutDraft] = useState<CheckoutDraft | null>(null);

  // Load cart on client mount
  useEffect(() => {
    setItems(loadCartFromStorage());
    setCheckoutDraft(loadCheckoutDraftFromStorage());
    setIsLoaded(true);

    const handleSync = () => {
      setItems(loadCartFromStorage());
    };

    window.addEventListener(CART_EVENT_NAME, handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener(CART_EVENT_NAME, handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, []);

  const addItem = useCallback(
    (
      newItem: {
        productId: string;
        slug: string;
        title: string;
        priceVnd: number;
        categoryName?: string;
      },
      qty = 1,
    ) => {
      setItems((prev) => {
        const canonicalId = normalizeProductId(newItem.productId);
        const addCount = Math.max(1, Math.min(10, Math.floor(qty)));
        const existingIdx = prev.findIndex(
          (i) => normalizeProductId(i.productId) === canonicalId,
        );

        let next: CartItem[];
        if (existingIdx >= 0) {
          next = [...prev];
          const curr = next[existingIdx]!;
          next[existingIdx] = {
            ...curr,
            quantity: Math.min(10, curr.quantity + addCount),
            priceVnd: newItem.priceVnd, // sync latest price
            title: newItem.title,
          };
        } else {
          next = [
            ...prev,
            {
              productId: canonicalId,
              slug: newItem.slug,
              title: newItem.title,
              priceVnd: newItem.priceVnd,
              quantity: addCount,
              categoryName: newItem.categoryName,
            },
          ];
        }
        saveCartToStorage(next);
        return next;
      });
    },
    [],
  );

  const updateQuantity = useCallback((productId: string, quantity: number) => {
    setItems((prev) => {
      const canonicalId = normalizeProductId(productId);
      const clamped = Math.max(1, Math.min(10, Math.floor(quantity)));
      const next = prev.map((item) =>
        normalizeProductId(item.productId) === canonicalId
          ? { ...item, quantity: clamped }
          : item,
      );
      saveCartToStorage(next);
      return next;
    });
  }, []);

  const removeItem = useCallback((productId: string) => {
    setItems((prev) => {
      const canonicalId = normalizeProductId(productId);
      const next = prev.filter(
        (item) => normalizeProductId(item.productId) !== canonicalId,
      );
      saveCartToStorage(next);
      return next;
    });
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
    saveCartToStorage([]);
  }, []);

  const selectItemForCheckout = useCallback(
    (productId: string, fallbackItem?: CartItem) => {
      const canonicalId = normalizeProductId(productId);
      const target =
        fallbackItem || items.find((item) => normalizeProductId(item.productId) === canonicalId);
      if (!target) return;
      const draft: CheckoutDraft = {
        ...target,
        productId: canonicalId,
        currency: 'VND',
        cartLineId: canonicalId,
        createdAt: new Date().toISOString(),
      };
      setCheckoutDraft(draft);
      saveCheckoutDraftToStorage(draft);
    },
    [items],
  );

  const setCheckoutQuoteSnapshot = useCallback(
    (productId: string, unitPriceVnd: number, version: number) => {
      const canonicalId = normalizeProductId(productId);
      setCheckoutDraft((previous) => {
        if (
          !previous ||
          normalizeProductId(previous.productId) !== canonicalId ||
          (previous.quotedPriceVnd === unitPriceVnd && previous.version === version)
        ) {
          return previous;
        }
        // Keep priceVnd as the cart's displayed snapshot so checkout can show
        // a price-drift notice. The server quote is stored separately and is
        // authoritative for the payment request.
        const next = { ...previous, quotedPriceVnd: unitPriceVnd, version };
        saveCheckoutDraftToStorage(next);
        return next;
      });
    },
    [],
  );

  const setCheckoutPaymentToken = useCallback((paymentToken: string) => {
    if (!paymentToken) return;
    setCheckoutDraft((previous) => {
      if (!previous) return previous;
      const next = { ...previous, paymentToken };
      saveCheckoutDraftToStorage(next);
      return next;
    });
  }, []);

  const clearCheckoutDraft = useCallback(() => {
    setCheckoutDraft(null);
    saveCheckoutDraftToStorage(null);
  }, []);

  const reconcilePaidCheckout = useCallback(
    (paymentToken: string, productId: string, quantity: number) => {
      const canonicalId = normalizeProductId(productId);
      if (!paymentToken || !canonicalId || !Number.isSafeInteger(quantity) || quantity < 1) return;
      if (loadReconciledPayments().has(paymentToken)) {
        setCheckoutDraft((previous) => {
          if (previous?.paymentToken !== paymentToken) return previous;
          saveCheckoutDraftToStorage(null);
          return null;
        });
        return;
      }

      const lockOwner = claimReconciliationLock(paymentToken);
      if (!lockOwner) return;
      try {
        if (loadReconciledPayments().has(paymentToken)) return;
        const next = reconcileCartItems(loadCartFromStorage(), canonicalId, quantity);
        saveCartToStorage(next);
        saveReconciledPayment(paymentToken);
        setItems(next);
        setCheckoutDraft((previous) => {
          if (previous?.paymentToken !== paymentToken) return previous;
          saveCheckoutDraftToStorage(null);
          return null;
        });
      } finally {
        releaseReconciliationLock(paymentToken, lockOwner);
      }
    },
    [],
  );

  const distinctItemCount = useMemo(() => items.length, [items]);

  const totalQuantity = useMemo(
    () => items.reduce((sum, item) => sum + item.quantity, 0),
    [items],
  );

  const estimatedTotalVnd = useMemo(
    () => items.reduce((sum, item) => sum + item.priceVnd * item.quantity, 0),
    [items],
  );

  const value = useMemo(
    () => ({
      items,
      distinctItemCount,
      totalQuantity,
      estimatedTotalVnd,
      isLoaded,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
      checkoutDraft,
      selectItemForCheckout,
      setCheckoutQuoteSnapshot,
      setCheckoutPaymentToken,
      clearCheckoutDraft,
      reconcilePaidCheckout,
    }),
    [
      items,
      distinctItemCount,
      totalQuantity,
      estimatedTotalVnd,
      isLoaded,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
      checkoutDraft,
      selectItemForCheckout,
      setCheckoutQuoteSnapshot,
      setCheckoutPaymentToken,
      clearCheckoutDraft,
      reconcilePaidCheckout,
    ],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
}
