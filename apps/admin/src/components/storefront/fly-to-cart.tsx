'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { Package } from 'lucide-react';
import { usePathname } from 'next/navigation';

type FlyRequest = { id: number; source: HTMLElement; imageSrc?: string | null };
type FlyToCartContextValue = {
  animate: (source: HTMLElement | null, imageSrc?: string | null) => void;
};

const FlyToCartContext = createContext<FlyToCartContextValue | null>(null);

type CartTarget = {
  icon: HTMLElement;
  container: HTMLElement;
};

function findVisibleCartTarget(): CartTarget | null {
  if (typeof document === 'undefined') return null;
  const elements = Array.from(document.querySelectorAll<HTMLElement>('[data-cart-target]'));
  for (const container of elements) {
    const rect = container.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      const icon =
        container.querySelector<HTMLElement>('[data-cart-icon]') ??
        container.querySelector<HTMLElement>('svg') ??
        container;
      return { icon, container };
    }
  }
  return null;
}

function pulseCart(target: CartTarget): void {
  // Gentle, restrained micro-bounce on the cart icon (no whole-header shaking)
  const iconAnim = target.icon.animate(
    [
      { transform: 'scale(1)' },
      { transform: 'scale(1.22)' },
      { transform: 'scale(0.96)' },
      { transform: 'scale(1)' },
    ],
    { duration: 380, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
  );
  iconAnim.onfinish = () => iconAnim.cancel();

  // Subtly pop the count badge if present
  const badge = target.container.querySelector<HTMLElement>('[data-cart-badge]');
  if (badge) {
    const badgeAnim = badge.animate(
      [
        { transform: 'scale(1)' },
        { transform: 'scale(1.26)' },
        { transform: 'scale(0.95)' },
        { transform: 'scale(1)' },
      ],
      { duration: 400, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
    );
    badgeAnim.onfinish = () => badgeAnim.cancel();
  }
}

export function FlyToCartProvider({ children }: { children: React.ReactNode }) {
  const [request, setRequest] = useState<FlyRequest | null>(null);
  const nextId = useRef(0);
  const pathname = usePathname();

  useEffect(() => setRequest(null), [pathname]);

  const animate = useCallback((source: HTMLElement | null, imageSrc?: string | null) => {
    if (!source || typeof window === 'undefined') return;

    const target = findVisibleCartTarget();
    if (!target) return;

    // Prefers-reduced-motion: Skip flight animation, but still give instant subtle feedback on the cart icon
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      pulseCart(target);
      return;
    }

    setRequest({ id: ++nextId.current, source, imageSrc });
  }, []);

  const value = useMemo(() => ({ animate }), [animate]);

  return (
    <FlyToCartContext.Provider value={value}>
      {children}
      {request && <FlyToCartOverlay request={request} onComplete={() => setRequest(null)} />}
    </FlyToCartContext.Provider>
  );
}

function FlyToCartOverlay({
  request,
  onComplete,
}: {
  request: FlyRequest;
  onComplete: () => void;
}) {
  const target = findVisibleCartTarget();
  const sourceRect = request.source.getBoundingClientRect();
  const targetRect = target?.icon.getBoundingClientRect();

  if (!targetRect || sourceRect.width === 0 || sourceRect.height === 0) {
    return null;
  }

  // Size of preview thumbnail badge: 56px on mobile, 64px on desktop/large source
  const isLarge = sourceRect.width >= 120 && sourceRect.height >= 120;
  const size = isLarge ? 64 : 56;

  // Origin (center of source element)
  const startX = sourceRect.left + sourceRect.width / 2 - size / 2;
  const startY = sourceRect.top + sourceRect.height / 2 - size / 2;

  // Destination (center of target icon)
  const endX = targetRect.left + targetRect.width / 2 - size / 2;
  const endY = targetRect.top + targetRect.height / 2 - size / 2;

  // Parabolic curved arc calculation:
  // Starts with an upward launch, decelerating as it curves smoothly towards the header cart
  const distanceX = endX - startX;
  const distanceY = startY - endY;
  const midX = startX + distanceX * 0.42;

  // Ensure midY stays at least 16px below the top of viewport so it NEVER exits the screen
  const midY =
    distanceY > 0
      ? Math.max(16, startY - distanceY * 0.7)
      : Math.max(16, startY + (endY - startY) * 0.3);

  return createPortal(
    <motion.div
      key={request.id}
      aria-hidden="true"
      className="pointer-events-none fixed z-[100] flex items-center justify-center overflow-hidden rounded-2xl border border-slate-200/90 dark:border-slate-700/90 bg-white dark:bg-slate-900 shadow-md"
      style={{
        width: size,
        height: size,
        top: 0,
        left: 0,
      }}
      initial={{
        x: startX,
        y: startY,
        scale: 1,
        opacity: 0.98,
      }}
      animate={{
        x: [startX, midX, endX],
        y: [startY, midY, endY],
        scale: [1, 0.72, 0.28],
        opacity: [0.98, 0.95, 0],
      }}
      transition={{
        duration: 0.65,
        ease: [0.22, 1, 0.36, 1],
        times: [0, 0.44, 1],
      }}
      onAnimationComplete={() => {
        if (target) pulseCart(target);
        onComplete();
      }}
    >
      {/* Fallback Icon */}
      <div className="absolute inset-0 flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500">
        <Package className="h-5 w-5" aria-hidden="true" />
      </div>

      {/* Product Image */}
      {request.imageSrc ? (
        // eslint-disable-next-line @next/next/no-img-element -- arbitrary catalog image URL
        <img
          src={request.imageSrc}
          alt=""
          loading="eager"
          decoding="async"
          className="relative h-full w-full object-cover"
          onError={(event) => {
            event.currentTarget.style.display = 'none';
          }}
        />
      ) : null}
    </motion.div>,
    document.body,
  );
}

export function useFlyToCart(): FlyToCartContextValue {
  const context = useContext(FlyToCartContext);
  if (!context) throw new Error('useFlyToCart must be used within FlyToCartProvider');
  return context;
}
