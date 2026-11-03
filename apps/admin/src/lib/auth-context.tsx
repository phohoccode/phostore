'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { getAdminDataProvider, AdminDataProvider, AdminAuthRequiredError } from './admin-data-provider';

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
  status: 'loading' | 'authenticated' | 'unauthenticated';
  dataMode: DataMode;
  csrfToken: string | null;
  login: (credentials: {
    email: string;
    password?: string;
  }) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  setCsrfToken: (token: string | null) => void;
  handleAuthError: (err: unknown) => boolean;
}

const AdminAuthContext = createContext<AdminAuthContextType | undefined>(undefined);

export function AdminAuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [csrfToken, setCsrfTokenState] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'authenticated' | 'unauthenticated'>('loading');
  const router = useRouter();
  const pathname = usePathname();

  // Restore session on mount via server cookie check (No tokens stored in localStorage/sessionStorage)
  useEffect(() => {
    let isMounted = true;

    async function checkSession() {
      try {
        const res = await fetch('/api/admin/auth/session', {
          method: 'GET',
          credentials: 'same-origin',
          headers: {
            accept: 'application/json',
          },
          cache: 'no-store',
        });

        if (!isMounted) return;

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
        setUser(null);
        setStatus('unauthenticated');
      }
    }

    checkSession();

    return () => {
      isMounted = false;
    };
  }, []);

  const handleAuthError = useCallback(
    (err: unknown): boolean => {
      if (
        err instanceof AdminAuthRequiredError ||
        (err && typeof err === 'object' && 'statusCode' in err && (err as { statusCode: number }).statusCode === 401)
      ) {
        setUser(null);
        setStatus('unauthenticated');
        if (pathname && pathname !== '/login') {
          router.push(`/login?redirect=${encodeURIComponent(pathname)}`);
        } else {
          router.push('/login');
        }
        return true;
      }
      return false;
    },
    [router, pathname]
  );

  const login = useCallback(
    async ({
      email,
      password,
    }: {
      email: string;
      password?: string;
    }): Promise<{ success: boolean; error?: string }> => {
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
          body: JSON.stringify({ email: email.trim(), password }),
          cache: 'no-store',
        });

        const body = await res.json().catch(() => ({}));

        if (!res.ok) {
          const code = body?.error?.code || 'AUTH_FAILED';
          const errorMsg =
            code === 'INVALID_CREDENTIALS'
              ? 'Mật khẩu hoặc thông tin xác thực không chính xác.'
              : code === 'ADMIN_ACCESS_DENIED'
              ? 'Tài khoản không thuộc danh sách quản trị viên hợp lệ (OWNER/ADMIN).'
              : code === 'AUTH_PROVIDER_UNCONFIGURED'
              ? 'Máy chủ xác thực Supabase chưa được cấu hình hợp lệ.'
              : code === 'AUTH_DATABASE_UNAVAILABLE'
              ? 'Cơ sở dữ liệu xác thực phiên hiện không khả dụng.'
              : code === 'BACKEND_MEMBERSHIP_CHECK_FAILED'
              ? 'Không thể xác thực quyền quản trị viên với máy chủ backend (:3001).'
              : `Xác thực thất bại (${code}).`;
          return { success: false, error: errorMsg };
        }

        if (body.data?.user) {
          setUser(body.data.user);
          if (body.data.csrfToken) {
            setCsrfTokenState(body.data.csrfToken);
          }
          setStatus('authenticated');
          return { success: true };
        }

        return { success: false, error: 'Phản hồi xác thực không hợp lệ từ server.' };
      } catch {
        return { success: false, error: 'Lỗi mạng khi kết nối tới máy chủ xác thực.' };
      }
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      await fetch('/api/admin/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
      });
    } finally {
      setUser(null);
      setCsrfTokenState(null);
      setStatus('unauthenticated');
      router.push('/login');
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

export function useAdminAuth() {
  const context = useContext(AdminAuthContext);
  if (!context) {
    throw new Error('useAdminAuth phải được sử dụng bên trong AdminAuthProvider');
  }
  return context;
}

/**
 * Memoized hook returning a stable AdminDataProvider instance bound to the active CSRF token.
 * Prevents continuous re-instantiations and render loops.
 */
export function useAdminDataProvider(): AdminDataProvider {
  const { csrfToken } = useAdminAuth();
  return useMemo(() => getAdminDataProvider(undefined, csrfToken), [csrfToken]);
}

/**
 * Route Guard Component for private admin pages.
 * Displays clean loading skeleton while verifying, redirects to /login if unauthenticated.
 */
export function RequireAdminAuth({ children }: { children: React.ReactNode }) {
  const { status } = useAdminAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (status === 'unauthenticated' && pathname !== '/login') {
      const redirectUrl = pathname ? `/login?redirect=${encodeURIComponent(pathname)}` : '/login';
      router.push(redirectUrl);
    }
  }, [status, router, pathname]);

  if (status === 'loading') {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-9 h-9 border-2 border-brand-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-medium text-slate-500">Đang kiểm tra quyền truy cập...</p>
        </div>
      </div>
    );
  }

  if (status === 'unauthenticated') {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <p className="text-xs font-semibold text-slate-700">Yêu cầu đăng nhập</p>
          <p className="text-xs text-slate-400">Đang chuyển hướng tới trang đăng nhập...</p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
