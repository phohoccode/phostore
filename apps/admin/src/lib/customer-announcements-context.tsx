'use client';

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  useMemo,
} from 'react';
import { usePathname } from 'next/navigation';
import type { AnnouncementDto } from '@sumistore/contracts';
import { customerAnnouncementsStorage } from './customer-announcements-storage';

export function isRouteExcludedFromModal(pathname: string | null): boolean {
  if (!pathname) return false;
  if (pathname === '/checkout' || pathname.startsWith('/checkout/')) return true;
  if (pathname.startsWith('/customer/orders/')) return true;
  if (
    pathname === '/login' ||
    pathname === '/register' ||
    pathname === '/forgot-password' ||
    pathname === '/reset-password' ||
    pathname.startsWith('/auth/')
  ) {
    return true;
  }
  if (pathname === '/admin' || pathname.startsWith('/admin/')) return true;
  return false;
}

interface CustomerAnnouncementsContextValue {
  allAnnouncements: AnnouncementDto[];
  barAnnouncements: AnnouncementDto[];
  activeBarAnnouncement: AnnouncementDto | null;
  dismissBar: (id: string, revision: number) => void;
  centerAnnouncements: AnnouncementDto[];
  unreadCenterCount: number;
  isCenterItemRead: (id: string, revision: number) => boolean;
  markCenterRead: (id: string, revision: number) => void;
  markAllCenterRead: () => void;
  modalAnnouncement: AnnouncementDto | null;
  dismissModal: (id: string, revision: number) => void;
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

const CustomerAnnouncementsContext = createContext<CustomerAnnouncementsContextValue | null>(null);

export function CustomerAnnouncementsProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [items, setItems] = useState<AnnouncementDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isHydrated, setIsHydrated] = useState(false);
  const [storageVersion, setStorageVersion] = useState(0);

  const abortControllerRef = useRef<AbortController | null>(null);
  const isFetchingRef = useRef(false);

  const fetchAnnouncements = useCallback(async () => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    setIsLoading(true);
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const response = await fetch('/api/announcements?limit=50', {
        cache: 'no-store',
        signal: controller.signal,
        headers: { accept: 'application/json' },
      });

      if (!response.ok) {
        throw new Error(`HTTP_${response.status}`);
      }

      const json = await response.json();
      const rawItems: AnnouncementDto[] = json?.data?.items || [];
      setItems(rawItems);
      setError(null);
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      setError('ANNOUNCEMENTS_UNAVAILABLE');
    } finally {
      isFetchingRef.current = false;
      setIsLoading(false);
    }
  }, []);

  // Mount effect: hydrate storage access after mount to avoid hydration mismatch
  useEffect(() => {
    setIsHydrated(true);
    void fetchAnnouncements();

    return () => {
      abortControllerRef.current?.abort();
    };
  }, [fetchAnnouncements]);

  // Periodic polling (90s) & visibility/focus listener
  useEffect(() => {
    let interval: NodeJS.Timeout | null = null;

    const startPolling = () => {
      if (!interval) {
        interval = setInterval(() => {
          if (document.visibilityState === 'visible') {
            void fetchAnnouncements();
          }
        }, 90000);
      }
    };

    const stopPolling = () => {
      if (interval) {
        clearInterval(interval);
        interval = null;
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void fetchAnnouncements();
        startPolling();
      } else {
        stopPolling();
      }
    };

    const handleFocus = () => {
      void fetchAnnouncements();
    };

    startPolling();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);

    return () => {
      stopPolling();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
    };
  }, [fetchAnnouncements]);

  // BAR placement items
  const barAnnouncements = useMemo(() => {
    return items.filter((item) => item.placements.includes('BAR'));
  }, [items]);

  const activeBarAnnouncement = useMemo(() => {
    if (!isHydrated) return null;
    for (const item of barAnnouncements) {
      if (!customerAnnouncementsStorage.isBarDismissed(item.id, item.revision)) {
        return item;
      }
    }
    return null;
    // storageVersion triggers recalculation on local dismiss
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [barAnnouncements, isHydrated, storageVersion]);

  const dismissBar = useCallback((id: string, revision: number) => {
    customerAnnouncementsStorage.dismissBar(id, revision);
    setStorageVersion((v) => v + 1);
  }, []);

  // CENTER placement items
  const centerAnnouncements = useMemo(() => {
    return items.filter((item) => item.placements.includes('CENTER'));
  }, [items]);

  const isCenterItemRead = useCallback(
    (id: string, revision: number) => {
      if (!isHydrated) return true;
      return customerAnnouncementsStorage.isCenterRead(id, revision);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isHydrated, storageVersion],
  );

  const unreadCenterCount = useMemo(() => {
    if (!isHydrated) return 0;
    return centerAnnouncements.reduce((acc, item) => {
      return customerAnnouncementsStorage.isCenterRead(item.id, item.revision) ? acc : acc + 1;
    }, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [centerAnnouncements, isHydrated, storageVersion]);

  const markCenterRead = useCallback((id: string, revision: number) => {
    customerAnnouncementsStorage.markCenterRead(id, revision);
    setStorageVersion((v) => v + 1);
  }, []);

  const markAllCenterRead = useCallback(() => {
    customerAnnouncementsStorage.markAllCenterRead(
      centerAnnouncements.map((c) => ({ id: c.id, revision: c.revision })),
    );
    setStorageVersion((v) => v + 1);
  }, [centerAnnouncements]);

  // MODAL placement items
  const modalCandidates = useMemo(() => {
    return items
      .filter((item) => item.placements.includes('MODAL'))
      .sort((a, b) => {
        // Prioritize IMPORTANT kind
        if (a.kind === 'IMPORTANT' && b.kind !== 'IMPORTANT') return -1;
        if (b.kind === 'IMPORTANT' && a.kind !== 'IMPORTANT') return 1;
        // Priority DESC
        if (b.priority !== a.priority) return b.priority - a.priority;
        // Published date DESC
        return (
          new Date(b.publishedAt || b.startsAt).getTime() -
          new Date(a.publishedAt || a.startsAt).getTime()
        );
      });
  }, [items]);

  const modalAnnouncement = useMemo(() => {
    if (!isHydrated) return null;
    if (isRouteExcludedFromModal(pathname)) return null;

    for (const item of modalCandidates) {
      if (!customerAnnouncementsStorage.isModalSeen(item.id, item.revision)) {
        return item;
      }
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modalCandidates, pathname, isHydrated, storageVersion]);

  const dismissModal = useCallback((id: string, revision: number) => {
    customerAnnouncementsStorage.markModalSeen(id, revision);
    setStorageVersion((v) => v + 1);
  }, []);

  const value = useMemo<CustomerAnnouncementsContextValue>(
    () => ({
      allAnnouncements: items,
      barAnnouncements,
      activeBarAnnouncement,
      dismissBar,
      centerAnnouncements,
      unreadCenterCount,
      isCenterItemRead,
      markCenterRead,
      markAllCenterRead,
      modalAnnouncement,
      dismissModal,
      isLoading,
      error,
      refresh: fetchAnnouncements,
    }),
    [
      items,
      barAnnouncements,
      activeBarAnnouncement,
      dismissBar,
      centerAnnouncements,
      unreadCenterCount,
      isCenterItemRead,
      markCenterRead,
      markAllCenterRead,
      modalAnnouncement,
      dismissModal,
      isLoading,
      error,
      fetchAnnouncements,
    ],
  );

  return (
    <CustomerAnnouncementsContext.Provider value={value}>
      {children}
    </CustomerAnnouncementsContext.Provider>
  );
}

const defaultContextValue: CustomerAnnouncementsContextValue = {
  allAnnouncements: [],
  barAnnouncements: [],
  activeBarAnnouncement: null,
  dismissBar: () => {},
  centerAnnouncements: [],
  unreadCenterCount: 0,
  isCenterItemRead: () => true,
  markCenterRead: () => {},
  markAllCenterRead: () => {},
  modalAnnouncement: null,
  dismissModal: () => {},
  isLoading: false,
  error: null,
  refresh: async () => {},
};

export function useCustomerAnnouncements(): CustomerAnnouncementsContextValue {
  const ctx = useContext(CustomerAnnouncementsContext);
  return ctx || defaultContextValue;
}
