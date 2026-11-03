'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useRouter, usePathname } from 'next/navigation';

export type AdminRole = 'OWNER' | 'ADMIN';
export type DataMode = 'DEMO' | 'LOCAL_REAL_READ' | 'TEST_WORKFLOW';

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
  token: string | null;
  login: (credentials: {
    email: string;
    password?: string;
    token?: string;
    mode?: DataMode;
  }) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  setDataMode: (mode: DataMode) => void;
}

const AdminAuthContext = createContext<AdminAuthContextType | undefined>(undefined);

const DEMO_USER: AdminUser = {
  subject: 'usr_owner_demo_01',
  email: 'owner@sumistore.me',
  role: 'OWNER',
  name: 'Chủ cửa hàng (Owner)',
};

const STORAGE_KEY_AUTH = 'sumistore_admin_session';

export function AdminAuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [dataMode, setDataModeState] = useState<DataMode>('DEMO');
  const [status, setStatus] = useState<'loading' | 'authenticated' | 'unauthenticated'>('loading');
  const router = useRouter();

  // Restore session on mount
  useEffect(() => {
    try {
      if (typeof window !== 'undefined') {
        const saved = sessionStorage.getItem(STORAGE_KEY_AUTH);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed.user && parsed.status === 'authenticated') {
            setUser(parsed.user);
            setToken(parsed.token || null);
            setDataModeState(parsed.dataMode || 'DEMO');
            setStatus('authenticated');
            return;
          }
        }
        // Default to demo session for instant local inspection unless specifically logged out
        const hasLoggedOut = sessionStorage.getItem('sumistore_admin_logged_out');
        if (!hasLoggedOut) {
          setUser(DEMO_USER);
          setDataModeState('DEMO');
          setStatus('authenticated');
          sessionStorage.setItem(
            STORAGE_KEY_AUTH,
            JSON.stringify({
              user: DEMO_USER,
              status: 'authenticated',
              dataMode: 'DEMO',
              token: null,
            })
          );
        } else {
          setStatus('unauthenticated');
        }
      }
    } catch {
      setStatus('unauthenticated');
    }
  }, []);

  const login = useCallback(
    async ({
      email,
      password,
      token: customToken,
      mode = 'DEMO',
    }: {
      email: string;
      password?: string;
      token?: string;
      mode?: DataMode;
    }): Promise<{ success: boolean; error?: string }> => {
      // Simulate authenticating against local server or mock
      if (!email.trim()) {
        return { success: false, error: 'Vui lòng nhập địa chỉ email quản trị.' };
      }

      // Check format
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return { success: false, error: 'Địa chỉ email không đúng định dạng.' };
      }

      if (mode === 'DEMO') {
        const isOwner = email.includes('owner') || email === 'owner@sumistore.me';
        const authenticatedUser: AdminUser = {
          subject: isOwner ? 'usr_owner_demo_01' : 'usr_admin_demo_02',
          email,
          role: isOwner ? 'OWNER' : 'ADMIN',
          name: isOwner ? 'Chủ cửa hàng (Owner)' : 'Quản trị viên (Admin)',
        };

        setUser(authenticatedUser);
        setToken(null);
        setDataModeState('DEMO');
        setStatus('authenticated');

        if (typeof window !== 'undefined') {
          sessionStorage.removeItem('sumistore_admin_logged_out');
          sessionStorage.setItem(
            STORAGE_KEY_AUTH,
            JSON.stringify({
              user: authenticatedUser,
              status: 'authenticated',
              dataMode: 'DEMO',
              token: null,
            })
          );
        }

        return { success: true };
      }

      // Local Real Read or Test Workflow mode: check credentials / token
      const authToken = customToken || (password ? `test_token_${email}` : null);
      if (!authToken) {
        return {
          success: false,
          error: 'Vui lòng cung cấp mật khẩu hoặc Bearer Token để kết nối máy chủ cục bộ.',
        };
      }

      const verifiedUser: AdminUser = {
        subject: 'usr_local_test_sub',
        email,
        role: 'OWNER',
        name: 'Quản trị viên Cục bộ',
      };

      setUser(verifiedUser);
      setToken(authToken);
      setDataModeState(mode);
      setStatus('authenticated');

      if (typeof window !== 'undefined') {
        sessionStorage.removeItem('sumistore_admin_logged_out');
        sessionStorage.setItem(
          STORAGE_KEY_AUTH,
          JSON.stringify({
            user: verifiedUser,
            status: 'authenticated',
            dataMode: mode,
            token: authToken,
          })
        );
      }

      return { success: true };
    },
    []
  );

  const logout = useCallback(async () => {
    setUser(null);
    setToken(null);
    setStatus('unauthenticated');
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem(STORAGE_KEY_AUTH);
      sessionStorage.setItem('sumistore_admin_logged_out', 'true');
    }
    router.push('/login');
  }, [router]);

  const setDataMode = useCallback((newMode: DataMode) => {
    setDataModeState(newMode);
    if (typeof window !== 'undefined') {
      const saved = sessionStorage.getItem(STORAGE_KEY_AUTH);
      if (saved) {
        const parsed = JSON.parse(saved);
        parsed.dataMode = newMode;
        sessionStorage.setItem(STORAGE_KEY_AUTH, JSON.stringify(parsed));
      }
    }
  }, []);

  return (
    <AdminAuthContext.Provider
      value={{
        user,
        status,
        dataMode,
        token,
        login,
        logout,
        setDataMode,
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
 * Route Guard Component for private admin pages.
 * Displays clean loading skeleton while verifying, redirects to /login if unauthenticated.
 */
export function RequireAdminAuth({ children }: { children: React.ReactNode }) {
  const { status } = useAdminAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (status === 'unauthenticated') {
      const redirectUrl = pathname ? `/login?redirect=${encodeURIComponent(pathname)}` : '/login';
      router.push(redirectUrl);
    }
  }, [status, router, pathname]);

  if (status === 'loading') {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-3 border-brand-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-medium text-slate-600">Đang xác minh phiên quản trị...</p>
        </div>
      </div>
    );
  }

  if (status === 'unauthenticated') {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <p className="text-sm font-semibold text-slate-700">Yêu cầu đăng nhập</p>
          <p className="text-xs text-slate-500">Đang chuyển hướng tới màn hình xác thực...</p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

