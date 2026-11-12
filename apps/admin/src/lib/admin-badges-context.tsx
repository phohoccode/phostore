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
import { usePathname } from 'next/navigation';
import { useAdminAuth, useAdminDataProvider } from './auth-context';
import {
  INITIAL_ADMIN_BADGES,
  mergeAdminBadgesDto,
  patchAdminBadges,
  shouldFetchAdminBadges,
  type AdminBadgesState,
} from './admin-badges';

export interface AdminBadgesContextType extends AdminBadgesState {
  refreshBadges: (options?: { force?: boolean }) => Promise<void>;
  updateBadges: (patch: Partial<Omit<AdminBadgesState, 'hasLoaded'>>) => void;
}

const defaultAdminBadgesContext: AdminBadgesContextType = {
  ...INITIAL_ADMIN_BADGES,
  refreshBadges: async () => {},
  updateBadges: () => {},
};

const AdminBadgesContext = createContext<AdminBadgesContextType>(defaultAdminBadgesContext);

export function AdminBadgesProvider({ children }: { children: React.ReactNode }) {
  const { status, handleAuthError } = useAdminAuth();
  const dataProvider = useAdminDataProvider();
  const pathname = usePathname();

  const [badges, setBadges] = useState<AdminBadgesState>(INITIAL_ADMIN_BADGES);

  const statusRef = useRef(status);
  statusRef.current = status;
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;
  const handleAuthErrorRef = useRef(handleAuthError);
  handleAuthErrorRef.current = handleAuthError;

  const lastFetchedAtRef = useRef(0);
  const inFlightRef = useRef<Promise<void> | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const refreshBadges = useCallback(
    async (options?: { force?: boolean }) => {
      const force = options?.force === true;
      if (
        !shouldFetchAdminBadges({
          status: statusRef.current,
          pathname: pathnameRef.current,
          lastFetchedAt: lastFetchedAtRef.current,
          now: Date.now(),
          force,
        })
      ) {
        return;
      }

      if (!force && inFlightRef.current && !abortControllerRef.current?.signal.aborted) {
        return inFlightRef.current;
      }

      if (force) {
        abortControllerRef.current?.abort();
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;

      let promise: Promise<void> | null = null;
      promise = (async () => {
        try {
          const dto = await dataProvider.getBadges({ signal: controller.signal });
          if (controller.signal.aborted) return;
          lastFetchedAtRef.current = Date.now();
          setBadges((prev) => mergeAdminBadgesDto(prev, dto));
        } catch (err: unknown) {
          if (
            controller.signal.aborted ||
            (err instanceof Error && err.name === 'AbortError')
          ) {
            return;
          }
          if (handleAuthErrorRef.current(err)) return;
          lastFetchedAtRef.current = Date.now();
        } finally {
          if (abortControllerRef.current === controller) {
            abortControllerRef.current = null;
          }
          if (inFlightRef.current === promise) {
            inFlightRef.current = null;
          }
        }
      })();

      inFlightRef.current = promise;
      return promise;
    },
    [dataProvider],
  );

  const updateBadges = useCallback(
    (patch: Partial<Omit<AdminBadgesState, 'hasLoaded'>>) => {
      setBadges((prev) => patchAdminBadges(prev, patch));
    },
    [],
  );

  useEffect(() => {
    if (status !== 'authenticated') {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      inFlightRef.current = null;
      lastFetchedAtRef.current = 0;
      setBadges(INITIAL_ADMIN_BADGES);
    }
  }, [status]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      inFlightRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (
      shouldFetchAdminBadges({
        status,
        pathname,
        lastFetchedAt: lastFetchedAtRef.current,
        now: Date.now(),
      })
    ) {
      void refreshBadges();
    }
  }, [status, pathname, refreshBadges]);

  const value = useMemo<AdminBadgesContextType>(
    () => ({
      ...badges,
      refreshBadges,
      updateBadges,
    }),
    [badges, refreshBadges, updateBadges],
  );

  return <AdminBadgesContext.Provider value={value}>{children}</AdminBadgesContext.Provider>;
}

export function useAdminBadges(): AdminBadgesContextType {
  return useContext(AdminBadgesContext);
}
