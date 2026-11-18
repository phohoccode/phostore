'use client';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { AdminAuthProvider, useAdminAuth } from '@/lib/auth-context';
import { AdminBadgesProvider } from '@/lib/admin-badges-context';
import { AdminNotificationsProvider, AdminToaster } from '@/lib/notifications';
import { PwaProvider } from '@/lib/pwa-context';
import { PwaNetworkBanner } from '@/components/PwaNetworkBanner';
import { CartProvider } from '@/lib/cart-context';
import { CustomerAuthProvider } from '@/lib/customer-auth-context';
import { CustomerAnnouncementsProvider } from '@/lib/customer-announcements-context';
import { AnnouncementModal } from '@/components/announcements/announcement-modal';
import { DotPatternBackground } from '@/components/storefront/dot-pattern';
import { ThemeProvider } from '@/lib/theme-context';
import { FlyToCartProvider } from '@/components/storefront/fly-to-cart';

export function RouteProviders({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // Admin providers are scoped to the Admin surface and login flow. Customer
  // pages must not inherit Admin auth state, badges, notifications, or PWA
  // behavior while the storefront is built under the public root.
  const isAdminRoute = pathname === '/admin' || pathname?.startsWith('/admin/');

  // Customer pages must strictly stay in light mode.
  // Strip 'dark' class from <html> whenever on a non-admin route.
  useEffect(() => {
    if (!isAdminRoute && pathname !== '/admin/login') {
      document.documentElement.classList.remove('dark');
    }
  }, [isAdminRoute, pathname]);

  if (!isAdminRoute && pathname !== '/admin/login') {
    return (
      <PwaProvider mode="customer">
        <CustomerAuthProvider>
          <FlyToCartProvider>
            <CartProvider>
              <CustomerAnnouncementsProvider>
                <AnnouncementModal />
                <DotPatternBackground />
                {children}
              </CustomerAnnouncementsProvider>
            </CartProvider>
          </FlyToCartProvider>
        </CustomerAuthProvider>
      </PwaProvider>
    );
  }
  return (
    <ThemeProvider>
      <AdminNotificationsProvider>
        <AdminToaster />
        <AdminAuthProvider>
          <AdminBadgesProvider>
            <AdminPwaProvider>
              <PwaNetworkBanner />
              <FlyToCartProvider>
                <CartProvider>
                  <DotPatternBackground />
                  {children}
                </CartProvider>
              </FlyToCartProvider>
            </AdminPwaProvider>
          </AdminBadgesProvider>
        </AdminAuthProvider>
      </AdminNotificationsProvider>
    </ThemeProvider>
  );
}

function AdminPwaProvider({ children }: { children: React.ReactNode }) {
  const { status } = useAdminAuth();
  return (
    <PwaProvider mode="admin" authStatus={status}>
      {children}
    </PwaProvider>
  );
}
