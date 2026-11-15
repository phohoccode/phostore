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
  isolateItemForCheckout: (productId: string) => void;
}

const CART_STORAGE_KEY = 'phostore_cart_v1';
const CART_EVENT_NAME = 'phostore_cart_change';

const CartContext = createContext<CartContextValue | null>(null);

function normalizeProductId(id: string): string {
  return id.replace(/^product-/, '');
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

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);

  // Load cart on client mount
  useEffect(() => {
    setItems(loadCartFromStorage());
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

  const isolateItemForCheckout = useCallback((productId: string) => {
    setItems((prev) => {
      const canonicalId = normalizeProductId(productId);
      const target = prev.find(
        (item) => normalizeProductId(item.productId) === canonicalId,
      );
      if (!target) return prev;
      const next = [target];
      saveCartToStorage(next);
      return next;
    });
  }, []);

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
      isolateItemForCheckout,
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
      isolateItemForCheckout,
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
