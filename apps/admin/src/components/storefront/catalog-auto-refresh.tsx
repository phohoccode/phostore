'use client';

import { useEffect, useRef, useTransition } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { SUPPLIER_SALES_CHANGED_EVENT } from '@/lib/query-cache';

/** Refresh SSR badges and purchase actions together, including restored tabs. */
export function CatalogAutoRefresh() {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const pendingRef = useRef(pending);
  pendingRef.current = pending;

  useEffect(() => {
    let lastRefresh = 0;
    const refresh = () => {
      if (document.visibilityState !== 'visible' || pendingRef.current) return;
      const now = Date.now();
      // Focus and visibilitychange commonly fire together for the same tab.
      if (now - lastRefresh < 5_000) return;
      lastRefresh = now;
      startTransition(() => router.refresh());
    };
    refresh();
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener('focus', refresh);
    window.addEventListener('pageshow', refresh);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener(SUPPLIER_SALES_CHANGED_EVENT, refresh);
    const onStorage = (event: StorageEvent) => {
      if (event.key === SUPPLIER_SALES_CHANGED_EVENT && event.newValue) refresh();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('pageshow', refresh);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener(SUPPLIER_SALES_CHANGED_EVENT, refresh);
      window.removeEventListener('storage', onStorage);
    };
  }, [router, pathname]);

  return null;
}
