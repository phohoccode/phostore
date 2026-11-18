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

function findVisibleCartTarget(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  return (
    Array.from(document.querySelectorAll<HTMLElement>('[data-cart-target]')).find((element) => {
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    }) ?? null
  );
}

function pulseCart(target: HTMLElement): void {
  const animation = target.animate(
    [{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }],
    { duration: 360, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
  );
  animation.onfinish = () => animation.cancel();
}

export function FlyToCartProvider({ children }: { children: React.ReactNode }) {
  const [request, setRequest] = useState<FlyRequest | null>(null);
  const nextId = useRef(0);
  const pathname = usePathname();
  useEffect(() => setRequest(null), [pathname]);
  const animate = useCallback((source: HTMLElement | null, imageSrc?: string | null) => {
    if (
      !source ||
      typeof window === 'undefined' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return;
    if (!findVisibleCartTarget()) return;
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
  const targetRect = target?.getBoundingClientRect();
  if (!targetRect || sourceRect.width === 0 || sourceRect.height === 0) return null;
  const size = Math.max(
    28,
    Math.min(56, Math.round(Math.min(sourceRect.width, sourceRect.height) * 0.34)),
  );
  const startX = sourceRect.left + sourceRect.width / 2 - size / 2;
  const startY = sourceRect.top + sourceRect.height / 2 - size / 2;
  const endX = targetRect.left + targetRect.width / 2 - size / 2;
  const endY = targetRect.top + targetRect.height / 2 - size / 2;
  const lift = Math.max(70, Math.min(150, Math.abs(endY - startY) * 0.35));
  return createPortal(
    <motion.div
      key={request.id}
      aria-hidden="true"
      className="pointer-events-none fixed z-[100] flex items-center justify-center overflow-hidden rounded-xl border border-white/80 bg-white shadow-lg"
      style={{ width: size, height: size }}
      initial={{ x: startX, y: startY, scale: 1, opacity: 0.96 }}
      animate={{
        x: [startX, (startX + endX) / 2, endX],
        y: [startY, Math.min(startY, endY) - lift, endY],
        scale: [1, 0.78, 0.32],
        opacity: [0.96, 0.92, 0],
      }}
      transition={{ duration: 0.66, ease: [0.22, 1, 0.36, 1], times: [0, 0.42, 1] }}
      onAnimationComplete={() => {
        if (target) pulseCart(target);
        onComplete();
      }}
    >
      {request.imageSrc ? (
        // eslint-disable-next-line @next/next/no-img-element -- the thumbnail is optional and may be an arbitrary catalog URL.
        <img
          src={request.imageSrc}
          alt=""
          className="h-full w-full object-cover"
          onError={(event) => {
            event.currentTarget.style.display = 'none';
          }}
        />
      ) : null}
      <Package className="absolute h-5 w-5 text-slate-400" aria-hidden="true" />
    </motion.div>,
    document.body,
  );
}

export function useFlyToCart(): FlyToCartContextValue {
  const context = useContext(FlyToCartContext);
  if (!context) throw new Error('useFlyToCart must be used within FlyToCartProvider');
  return context;
}
