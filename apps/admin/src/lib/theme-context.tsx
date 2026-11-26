'use client';

import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';

export type Theme = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

interface ThemeContextValue {
  theme: Theme;
  resolvedTheme: ResolvedTheme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const STORAGE_KEY = 'admin_theme';

function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function ThemeProvider({
  children,
  defaultTheme = 'system',
}: {
  children: React.ReactNode;
  defaultTheme?: Theme;
}) {
  const [theme, setThemeState] = useState<Theme>(defaultTheme);
  const [mounted, setMounted] = useState(false);

  // Initialize theme from localStorage after mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY) as Theme | null;
      if (stored && (stored === 'light' || stored === 'dark' || stored === 'system')) {
        setThemeState(stored);
      }
    } catch {
      // Storage access may fail in restricted iframes / privacy modes
    }
    setMounted(true);
  }, []);

  const resolvedTheme: ResolvedTheme = useMemo(() => {
    if (!mounted) {
      if (typeof window !== 'undefined' && document.documentElement.classList.contains('dark')) {
        return 'dark';
      }
      return defaultTheme === 'dark' ? 'dark' : 'light';
    }
    if (theme === 'system') {
      return getSystemTheme();
    }
    return theme;
  }, [theme, mounted, defaultTheme]);

  // Synchronize 'dark' class on <html> element strictly while inside Admin
  useEffect(() => {
    if (!mounted) return;

    const root = document.documentElement;
    if (resolvedTheme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }

    return () => {
      // Whenever ThemeProvider unmounts (e.g. user navigates from admin to customer pages), strip dark class immediately
      root.classList.remove('dark');
    };
  }, [resolvedTheme, mounted]);

  // Listen to system preference changes when theme is 'system'
  useEffect(() => {
    if (!mounted || theme !== 'system') return;

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => {
      const root = document.documentElement;
      if (mediaQuery.matches) {
        root.classList.add('dark');
      } else {
        root.classList.remove('dark');
      }
      // Force re-render for resolvedTheme
      setThemeState('system');
    };

    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, [mounted, theme]);

  const setTheme = useCallback((newTheme: Theme) => {
    setThemeState(newTheme);
    try {
      localStorage.setItem(STORAGE_KEY, newTheme);
    } catch {
      // Ignore localStorage errors
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(resolvedTheme === 'dark' ? 'light' : 'dark');
  }, [resolvedTheme, setTheme]);

  const value = useMemo(
    () => ({
      theme,
      resolvedTheme,
      setTheme,
      toggleTheme,
    }),
    [theme, resolvedTheme, setTheme, toggleTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    // Return safe fallback if used outside ThemeProvider
    return {
      theme: 'system' as Theme,
      resolvedTheme: 'light' as ResolvedTheme,
      setTheme: () => {},
      toggleTheme: () => {},
    };
  }
  return context;
}

/**
 * Inline script to prevent Flash of Unstyled Content (FOUC).
 * Strictly scoped: ONLY executes on /admin paths.
 * If user is on customer storefront or any non-admin path, ensures 'dark' class is removed immediately.
 */
export const themeInitScript = `(function() {
  try {
    var p = window.location.pathname;
    var isAdmin = p === '/admin' || p.indexOf('/admin/') === 0 || p === '/admin/login';
    document.documentElement.dataset.surface = isAdmin ? 'admin' : 'customer';
    if (!isAdmin) {
      document.documentElement.classList.remove('dark');
      return;
    }
    var stored = localStorage.getItem('admin_theme');
    var isDark = stored === 'dark' || (!stored && window.matchMedia('(prefers-color-scheme: dark)').matches) || (stored === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  } catch (e) {}
})();`;
