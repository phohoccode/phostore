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
import { useRouter, usePathname } from 'next/navigation';
import {
  getAdminDataProvider,
  AdminDataProvider,
  AdminAuthRequiredError,
  AdminApiError,
} from './admin-data-provider';
import { ErrorState } from '@/components/ErrorState';
import { friendlyError, errorFromResponse } from './admin-feedback';
import { useNotifications } from './notifications';

export type AdminRole = 'OWNER' | 'ADMIN';
export type DataMode = 'LOCAL_REAL_READ';

export interface AdminUser {
  subject: string;
  email: string;
  role: AdminRole;
  name?: string;
  avatarUrl?: string;
}

export interface AdminAuthContextType {
  user: AdminUser | null;
  status: 'loading' | 'authenticated' | 'unauthenticated' | 'error';
  retrySession: () => void;
  dataMode: DataMode;
  csrfToken: string | null;
  login: (credentials: {
    email: string;
    password?: string;
    rememberMe?: boolean;
  }) => Promise<{ success: boolean; error?: string; cause?: AdminApiError }>;
  logout: () => Promise<void>;
  setCsrfToken: (token: string | null) => void;
  handleAuthError: (err: unknown) => boolean;
}

const AdminAuthContext = createContext<AdminAuthContextType | undefined>(undefined);

export function AdminAuthProvider({ children }: { children: React.ReactNode }) {
  const notifications = useNotifications();
  const [user, setUser] = useState<AdminUser | null>(null);
  const [csrfToken, setCsrfTokenState] = useState<string | null>(null);
  const [status, setStatus] = useState<AdminAuthContextType['status']>('loading');
  const [sessionAttempt, setSessionAttempt] = useState(0);
  const retrySession = useCallback(() => {
    setStatus('loading');
    setSessionAttempt((value) => value + 1);
  }, []);
  const router = useRouter();
  const pathname = usePathname();
  const authRedirectingRef = useRef(false);

  // Restore session on mount via server cookie check (No tokens stored in localStorage/sessionStorage)
  useEffect(() => {
    let isMounted = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    async function checkSession() {
      try {
        const res = await fetch('/api/admin/auth/session', {
          method: 'GET',
          credentials: 'same-origin',
          headers: {
            accept: 'application/json',
          },
          cache: 'no-store',
          signal: controller.signal,
        });

        if (!isMounted) return;

        if (!res.ok && res.status !== 401) {
          setStatus('error');
          return;
        }

        if (res.ok) {
          const body = await res.json();
          if (body.data?.authenticated && body.data?.user) {
            setUser({
              subject: body.data.user.subject,
              email: body.data.user.email || 'admin@sumistore.me',
              role: body.data.user.role === 'OWNER' ? 'OWNER' : 'ADMIN',
              name: body.data.user.role === 'OWNER' ? 'Chủ cửa hàng' : 'Quản trị viên',
            });
            if (body.data.csrfToken) {
              setCsrfTokenState(body.data.csrfToken);
            }
            setStatus('authenticated');
            return;
          }
        }
        setUser(null);
        setStatus('unauthenticated');
      } catch {
        if (!isMounted) return;
        setStatus('error');
      }
    }

    // Keep the effect promise observed even when React Strict Mode or Fast
    // Refresh immediately tears down the probe. The probe already handles
    // expected transport failures, but this final guard prevents a future
    // refactor from turning an unmount abort into an unhandled rejection.
    void checkSession().catch(() => undefined);

    return () => {
      isMounted = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [sessionAttempt]);

  const handleAuthError = useCallback(
    (err: unknown): boolean => {
      if (
        err instanceof AdminAuthRequiredError ||
        (err &&
          typeof err === 'object' &&
          'statusCode' in err &&
          (err as { statusCode: number }).statusCode === 401)
      ) {
        // During the initial cookie bootstrap, a data request can race the
        // session probe. Let the probe establish the authoritative state;
        // redirecting here would create a false login loop.
        if (status === 'loading' || status === 'error') return true;
        if (authRedirectingRef.current) return true;
        authRedirectingRef.current = true;
        notifications.warning(
          'Phiên đăng nhập đã hết hạn',
          'Vui lòng đăng nhập lại để tiếp tục.',
          'session-expired',
        );
        setUser(null);
        setStatus('unauthenticated');
        if (pathname && pathname !== '/admin/login') {
          router.push(`/admin/login?redirect=${encodeURIComponent(pathname)}`);
        } else {
          router.push('/admin/login');
        }
        return true;
      }
      return false;
    },
    [router, pathname, status, notifications],
  );

  const login = useCallback(
    async ({
      email,
      password,
      rememberMe,
    }: {
      email: string;
      password?: string;
      rememberMe?: boolean;
    }): Promise<{ success: boolean; error?: string; cause?: AdminApiError }> => {
      if (!email.trim()) {
        return { success: false, error: 'Vui lòng nhập địa chỉ email quản trị.' };
      }

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return { success: false, error: 'Địa chỉ email không đúng định dạng.' };
      }

      try {
        const res = await fetch('/api/admin/auth/login', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'content-type': 'application/json',
            accept: 'application/json',
          },
          body: JSON.stringify({ email: email.trim(), password, rememberMe }),
          cache: 'no-store',
          signal: AbortSignal.timeout(20000),
        });

        const body = await res.json().catch(() => ({}));

        if (!res.ok || body?.error) {
          const cause = errorFromResponse(body, res.status);
          return { success: false, error: friendlyError(cause, 'login'), cause };
        }

        if (body.data?.user) {
          authRedirectingRef.current = false;
          setUser(body.data.user);
          if (body.data.csrfToken) {
            setCsrfTokenState(body.data.csrfToken);
          }
          setStatus('authenticated');
          return { success: true };
        }

        const cause = errorFromResponse({ code: 'AUTH_PROVIDER_MALFORMED_RESPONSE' }, 502);
        return { success: false, error: friendlyError(cause, 'login'), cause };
      } catch (error) {
        const cause = errorFromResponse(error, 0);
        return { success: false, error: friendlyError(cause, 'login'), cause };
      }
    },
    [],
  );

  const logout = useCallback(async () => {
    try {
      const response = await fetch('/api/admin/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        signal: AbortSignal.timeout(10000),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || body?.error) throw errorFromResponse(body, response.status);
      if (!body?.data?.success) throw errorFromResponse({ code: 'MALFORMED_RESPONSE' }, 502);
      authRedirectingRef.current = true;
      setUser(null);
      setCsrfTokenState(null);
      setStatus('unauthenticated');
      router.push('/admin/login');
    } catch (error) {
      throw error instanceof AdminApiError ? error : errorFromResponse(error, 0);
    }
  }, [router]);

  const setCsrfToken = useCallback((newToken: string | null) => {
    setCsrfTokenState(newToken);
  }, []);

  return (
    <AdminAuthContext.Provider
      value={{
        user,
        status,
        retrySession,
        dataMode: 'LOCAL_REAL_READ',
        csrfToken,
        login,
        logout,
        setCsrfToken,
        handleAuthError,
      }}
    >
      {children}
    </AdminAuthContext.Provider>
  );
}

const defaultAdminAuthContext: AdminAuthContextType = {
  user: null,
  status: 'unauthenticated',
  retrySession: () => {},
  dataMode: 'LOCAL_REAL_READ',
  csrfToken: null,
  login: async () => ({ success: false }),
  logout: async () => {},
  setCsrfToken: () => {},
  handleAuthError: () => false,
};

export function useAdminAuth() {
  const context = useContext(AdminAuthContext);
  return context || defaultAdminAuthContext;
}

/**
 * Memoized hook returning a stable AdminDataProvider instance bound to the active CSRF token.
 * Prevents continuous re-instantiations and render loops.
 */
export function useAdminDataProvider(): AdminDataProvider {
  const { csrfToken } = useAdminAuth();
  // The provider only carries the CSRF token. Keeping its identity stable while
  // the auth probe changes status prevents every page from aborting and
  // restarting its reads during the probe/redirect transition.
  return useMemo(() => getAdminDataProvider(undefined, csrfToken), [csrfToken]);
}

/**
 * Route Guard Component for private admin pages.
 * Displays clean loading skeleton while verifying, redirects to /login if unauthenticated.
 */
export function RequireAdminAuth({ children }: { children: React.ReactNode }) {
  const { status, retrySession } = useAdminAuth();
  const router = useRouter();
  const pathname = usePathname();
  const redirectingRef = useRef(false);

  useEffect(() => {
    if (status === 'unauthenticated' && pathname !== '/admin/login') {
      const redirectUrl = pathname ? `/admin/login?redirect=${encodeURIComponent(pathname)}` : '/admin/login';
      if (!redirectingRef.current) {
        redirectingRef.current = true;
        router.replace(redirectUrl);
      }
    }
  }, [status, router, pathname]);

  if (status === 'error') {
    return (
      <ErrorState
        title="Không thể kiểm tra phiên đăng nhập"
        description="Kết nối đang gián đoạn. Vui lòng thử lại."
        onRetry={retrySession}
      />
    );
  }

  if (status === 'unauthenticated') {
    return (
      <div className="relative z-10 min-h-screen flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <p className="text-xs font-semibold text-slate-700">Yêu cầu đăng nhập</p>
          <p className="text-xs text-slate-400">Đang chuyển hướng tới trang đăng nhập...</p>
        </div>
      </div>
    );
  }

  // Do not mount private pages until the server-owned session probe has
  // completed. Mounting them during `loading` starts requests that are
  // immediately aborted when the probe settles, which shows noisy unhandled
  // AbortError entries during navigation and Fast Refresh.
  if (status === 'loading') {
    return (
      <main role="status" className="min-h-screen flex items-center justify-center text-slate-500 text-sm">
        Đang kiểm tra phiên đăng nhập...
      </main>
    );
  }

  return <>{children}</>;
}
