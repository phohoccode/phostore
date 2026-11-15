'use client';

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from 'react';
import {
  fetchCustomerSession,
  logoutCustomer,
  invalidateCustomerSessionCache,
  getCachedCustomerSession,
  setCustomerSessionCache,
  type CustomerSessionData,
} from './customer-auth-client';

export type CustomerAuthStatus =
  'initial_loading' | 'authenticated' | 'unauthenticated' | 'validating' | 'error';

export interface CustomerAuthContextType {
  session: CustomerSessionData | null;
  status: CustomerAuthStatus;
  isLoading: boolean;
  isValidating: boolean;
  csrfToken: string | null;
  refreshSession: (options?: { force?: boolean }) => Promise<CustomerSessionData>;
  logout: () => Promise<void>;
  updateSessionSnapshot: (data: CustomerSessionData) => void;
}

const CustomerAuthContext = createContext<CustomerAuthContextType | undefined>(undefined);

const SESSION_SNAPSHOT_STORAGE_KEY = 'phostore_customer_session_v1';

function loadStoredSessionSnapshot(): CustomerSessionData | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(SESSION_SNAPSHOT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.authenticated === true) {
      return {
        authenticated: true,
        customerId: parsed.customerId,
        email: parsed.email,
        linkedProviders: parsed.linkedProviders,
        hasPassword: typeof parsed.hasPassword === 'boolean' ? parsed.hasPassword : undefined,
      };
    }
  } catch {}
  return null;
}

function persistSessionSnapshot(data: CustomerSessionData | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (data && data.authenticated) {
      sessionStorage.setItem(
        SESSION_SNAPSHOT_STORAGE_KEY,
        JSON.stringify({
          authenticated: true,
          customerId: data.customerId,
          email: data.email,
          linkedProviders: data.linkedProviders,
          hasPassword: data.hasPassword,
        }),
      );
    } else {
      sessionStorage.removeItem(SESSION_SNAPSHOT_STORAGE_KEY);
    }
  } catch {}
}

export function CustomerAuthProvider({ children }: { children: React.ReactNode }) {
  // Prime state from in-memory cache or stored session snapshot if available
  const [session, setSession] = useState<CustomerSessionData | null>(() => {
    return getCachedCustomerSession() || loadStoredSessionSnapshot();
  });

  const [status, setStatus] = useState<CustomerAuthStatus>(() => {
    const cached = getCachedCustomerSession() || loadStoredSessionSnapshot();
    if (cached) {
      return cached.authenticated ? 'authenticated' : 'unauthenticated';
    }
    return 'initial_loading';
  });

  const [isValidating, setIsValidating] = useState<boolean>(false);
  const isMountedRef = useRef(true);
  const sessionRef = useRef(session);
  const refreshIdRef = useRef(0);
  sessionRef.current = session;

  const refreshSession = useCallback(
    async (options?: { force?: boolean }): Promise<CustomerSessionData> => {
      const refreshId = ++refreshIdRef.current;
      const hasExistingSession = sessionRef.current !== null;

      if (hasExistingSession) {
        setIsValidating(true);
        setStatus('validating');
      } else {
        setStatus('initial_loading');
      }

      try {
        const data = await fetchCustomerSession({ force: options?.force });
        if (!isMountedRef.current || refreshId !== refreshIdRef.current) return data;

        setSession(data);
        setStatus(data.authenticated ? 'authenticated' : 'unauthenticated');
        persistSessionSnapshot(data);
        return data;
      } catch (err: unknown) {
        if (
          !isMountedRef.current ||
          refreshId !== refreshIdRef.current ||
          (err instanceof DOMException && err.name === 'AbortError')
        )
          return { authenticated: false };

        // Server confirmed unauthenticated (401 or 403)
        if (
          err &&
          typeof err === 'object' &&
          'status' in err &&
          (err.status === 401 || err.status === 403)
        ) {
          const unauth = { authenticated: false };
          persistSessionSnapshot(null);
          setSession(unauth);
          setStatus('unauthenticated');
          return unauth;
        }

        // Transient network error: preserve existing valid session snapshot if one exists
        if (sessionRef.current && sessionRef.current.authenticated) {
          setStatus('authenticated');
          return sessionRef.current;
        }

        const unauth = { authenticated: false };
        persistSessionSnapshot(null);
        setSession(unauth);
        setStatus('unauthenticated');
        return unauth;
      } finally {
        if (isMountedRef.current && refreshId === refreshIdRef.current) {
          setIsValidating(false);
        }
      }
    },
    [],
  );

  const logout = useCallback(async () => {
    ++refreshIdRef.current;
    const csrf = sessionRef.current?.csrfToken;
    setSession({ authenticated: false });
    persistSessionSnapshot(null);
    setStatus('unauthenticated');
    try {
      await logoutCustomer(csrf);
    } finally {
      invalidateCustomerSessionCache();
      persistSessionSnapshot(null);
      if (isMountedRef.current) {
        setSession({ authenticated: false });
        setStatus('unauthenticated');
      }
    }
  }, []);

  const updateSessionSnapshot = useCallback((data: CustomerSessionData) => {
    ++refreshIdRef.current;
    setCustomerSessionCache(data);
    persistSessionSnapshot(data);
    setSession(data);
    setStatus(data.authenticated ? 'authenticated' : 'unauthenticated');
  }, []);

  // Initial fetch on mount
  useEffect(() => {
    isMountedRef.current = true;
    void refreshSession();
    return () => {
      isMountedRef.current = false;
    };
  }, [refreshSession]);

  // Background revalidation on tab focus and network reconnection
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleFocus = () => {
      void refreshSession({ force: true });
    };

    const handleOnline = () => {
      void refreshSession({ force: true });
    };

    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);

    return () => {
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
    };
  }, [refreshSession]);

  const value = useMemo<CustomerAuthContextType>(() => {
    return {
      session,
      status,
      isLoading: status === 'initial_loading',
      isValidating,
      csrfToken: session?.csrfToken ?? null,
      refreshSession,
      logout,
      updateSessionSnapshot,
    };
  }, [session, status, isValidating, refreshSession, logout, updateSessionSnapshot]);

  return (
    <CustomerAuthContext.Provider value={value}>
      <React.Fragment
        key={`${session?.customerId || 'anonymous'}:${session?.csrfToken || 'unverified'}`}
      >
        {children}
      </React.Fragment>
    </CustomerAuthContext.Provider>
  );
}

const fallbackCustomerAuth: CustomerAuthContextType = {
  session: null,
  status: 'unauthenticated',
  isLoading: false,
  isValidating: false,
  csrfToken: null,
  refreshSession: async () => ({ authenticated: false }),
  logout: async () => {},
  updateSessionSnapshot: () => {},
};

export function useCustomerAuth(): CustomerAuthContextType {
  const context = useContext(CustomerAuthContext);
  return context ?? fallbackCustomerAuth;
}
