'use client';

import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import { mutateStoredCart, readStoredCart } from './cart-storage';
import type { PurchaseInputs, PurchaseRequirements } from '@sumistore/contracts';

export interface CartItem {
  productId: string;
  slug: string;
  title: string;
  priceVnd: number;
  quantity: number;
  categoryName?: string;
  productType?: string | null;
  purchaseRequirements?: PurchaseRequirements | null;
  purchaseInputs?: PurchaseInputs | null;
}

export interface CheckoutDraft extends CartItem {
  currency: 'VND';
  cartLineId: string;
  version?: number;
  quotedPriceVnd?: number;
  createdAt: string;
  idempotencyKey?: string;
  paymentToken?: string;
}

export interface CartContextValue {
  items: CartItem[];
  distinctItemCount: number;
  totalQuantity: number;
  estimatedTotalVnd: number;
  isLoaded: boolean;
  addItem: (item: Omit<CartItem, 'quantity'>, quantity?: number) => Promise<void>;
  updateQuantity: (productId: string, quantity: number) => void;
  removeItem: (productId: string) => void;
  clearCart: () => void;
  checkoutDraft: CheckoutDraft | null;
  selectItemForCheckout: (productId: string, fallbackItem?: CartItem) => void;
  setCheckoutQuoteSnapshot: (productId: string, unitPriceVnd: number, version: number) => void;
  setCheckoutPaymentToken: (paymentToken: string) => void;
  setCheckoutIdempotencyKey: (idempotencyKey: string) => void;
  clearCheckoutDraft: () => void;
  reconcilePaidCheckout: (
    paymentToken: string,
    productId: string,
    quantity: number,
  ) => Promise<void>;
}

const CART_EVENT_NAME = 'phostore_cart_change';
const CHECKOUT_DRAFT_STORAGE_KEY = 'phostore_checkout_draft_v1';

const CartContext = createContext<CartContextValue | null>(null);

function normalizeProductId(id: string): string {
  return id.replace(/^product-/i, '').toLowerCase();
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
  return readStoredCart().items;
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

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [checkoutDraft, setCheckoutDraft] = useState<CheckoutDraft | null>(null);

  // Load cart on client mount
  useEffect(() => {
    setItems(loadCartFromStorage());
    setCheckoutDraft(loadCheckoutDraftFromStorage());
    setIsLoaded(true);
    void mutateStoredCart((state) => state)
      .then((state) => setItems(state.items))
      .catch(() => {});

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

  const mutateItems = useCallback((update: (items: CartItem[]) => CartItem[]) => {
    return mutateStoredCart((state) => ({ ...state, items: update(state.items) }))
      .then((state) => setItems(state.items))
      .catch((error) => {
        setItems(loadCartFromStorage());
        throw error;
      });
  }, []);

  const addItem = useCallback(
    async (newItem: Omit<CartItem, 'quantity'>, qty = 1) => {
      if (!Number.isFinite(qty)) return;
      await mutateItems((previous) => {
        const productId = normalizeProductId(newItem.productId);
        const addCount = Math.max(1, Math.min(100, Math.floor(qty)));
        const existing = previous.find((item) => normalizeProductId(item.productId) === productId);
        if (!existing) return [...previous, { ...newItem, productId, quantity: addCount }];
        return previous.map((item) =>
          item === existing
            ? {
                ...item,
                ...newItem,
                quantity: Math.min(100, item.quantity + addCount),
                priceVnd: newItem.priceVnd,
                title: newItem.title,
                purchaseInputs: newItem.purchaseInputs ?? item.purchaseInputs,
              }
            : item,
        );
      });
    },
    [mutateItems],
  );

  const updateQuantity = useCallback(
    (productId: string, quantity: number) => {
      if (!Number.isFinite(quantity)) return;
      mutateItems((previous) =>
        previous.map((item) =>
          normalizeProductId(item.productId) === normalizeProductId(productId)
            ? { ...item, quantity: Math.max(1, Math.min(100, Math.floor(quantity))) }
            : item,
        ),
      );
    },
    [mutateItems],
  );

  const removeItem = useCallback(
    (productId: string) => {
      mutateItems((previous) =>
        previous.filter(
          (item) => normalizeProductId(item.productId) !== normalizeProductId(productId),
        ),
      );
    },
    [mutateItems],
  );

  const clearCart = useCallback(() => mutateItems(() => []), [mutateItems]);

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

  const setCheckoutIdempotencyKey = useCallback((idempotencyKey: string) => {
    if (!idempotencyKey) return;
    setCheckoutDraft((previous) => {
      if (!previous || previous.idempotencyKey === idempotencyKey) return previous;
      const next = { ...previous, idempotencyKey };
      saveCheckoutDraftToStorage(next);
      return next;
    });
  }, []);

  const clearCheckoutDraft = useCallback(() => {
    setCheckoutDraft(null);
    saveCheckoutDraftToStorage(null);
  }, []);

  const reconcilePaidCheckout = useCallback(
    async (paymentToken: string, productId: string, quantity: number) => {
      const canonicalId = normalizeProductId(productId);
      if (!paymentToken || !canonicalId || !Number.isSafeInteger(quantity) || quantity < 1) return;
      const next = await mutateStoredCart((state) => {
        if (state.paidTokens.includes(paymentToken)) return state;
        return {
          items: reconcileCartItems(state.items, canonicalId, quantity),
          paidTokens: [...state.paidTokens, paymentToken],
        };
      });
      setItems(next.items);
      setCheckoutDraft((previous) => {
        if (previous?.paymentToken !== paymentToken) return previous;
        saveCheckoutDraftToStorage(null);
        return null;
      });
    },
    [],
  );

  const distinctItemCount = useMemo(() => items.length, [items]);

  const totalQuantity = useMemo(() => items.reduce((sum, item) => sum + item.quantity, 0), [items]);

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
      setCheckoutIdempotencyKey,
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
      setCheckoutIdempotencyKey,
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
