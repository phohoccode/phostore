'use client';
import { useEffect } from 'react';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { AdminAuthProvider, useAdminAuth } from '@/lib/auth-context';
import { AdminBadgesProvider } from '@/lib/admin-badges-context';
import { NotificationsProvider } from '@/lib/notifications';
import { PwaProvider } from '@/lib/pwa-context';
import { PwaNetworkBanner } from '@/components/PwaNetworkBanner';
import { CartProvider } from '@/lib/cart-context';
import { CustomerAuthProvider } from '@/lib/customer-auth-context';
import {
  CustomerAnnouncementsProvider,
  useCustomerAnnouncements,
} from '@/lib/customer-announcements-context';
import { DotPatternBackground } from '@/components/storefront/dot-pattern';
import { AdminMaintenanceBanner } from '@/components/storefront/admin-maintenance-banner';
import { ThemeProvider } from '@/lib/theme-context';

const LazyToaster = dynamic(
  () => import('@/lib/notifications-toaster').then((m) => m.Toaster),
  { ssr: false },
);

const LazyAnnouncementModal = dynamic(
  () => import('@/components/announcements/announcement-modal').then((m) => m.AnnouncementModal),
  { ssr: false },
);

function AnnouncementModalGate() {
  const { modalAnnouncement } = useCustomerAnnouncements();
  if (!modalAnnouncement) return null;
  return <LazyAnnouncementModal />;
}

export function RouteProviders({ children }: { children: React.ReactNode }) {
  return (
    <NotificationsProvider>
      <LazyToaster />
      <SurfaceProviders>{children}</SurfaceProviders>
    </NotificationsProvider>
  );
}

function SurfaceProviders({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // Admin providers are scoped to the Admin surface and login flow. Customer
  // pages must not inherit Admin auth state, badges, notifications, or PWA
  // behavior while the storefront is built under the public root.
  const isAdminRoute = pathname === '/admin' || pathname?.startsWith('/admin/');

  // Customer pages must strictly stay in light mode and use square corners.
  // Strip 'dark' class from <html> whenever on a non-admin route.
  useEffect(() => {
    const isCustomer = !isAdminRoute && pathname !== '/admin/login';
    document.documentElement.dataset.surface = isCustomer ? 'customer' : 'admin';
    if (isCustomer) {
      document.documentElement.classList.remove('dark');
    }
  }, [isAdminRoute, pathname]);

  const hasSectionDotBackground =
    pathname === '/' ||
    pathname === '/products' ||
    pathname === '/login' ||
    pathname === '/register' ||
    pathname === '/forgot-password' ||
    pathname === '/announcements';

  if (!isAdminRoute && pathname !== '/admin/login') {
    return (
      <PwaProvider mode="customer">
        <CustomerAuthProvider>
          <CartProvider>
            <CustomerAnnouncementsProvider>
              <AdminMaintenanceBanner />
              <AnnouncementModalGate />
              {!hasSectionDotBackground && <DotPatternBackground />}
              {children}
            </CustomerAnnouncementsProvider>
          </CartProvider>
        </CustomerAuthProvider>
      </PwaProvider>
    );
  }
  return (
    <ThemeProvider>
      <AdminAuthProvider>
        <AdminBadgesProvider>
          <AdminPwaProvider>
            <PwaNetworkBanner />
            <CartProvider>
              {children}
            </CartProvider>
          </AdminPwaProvider>
        </AdminBadgesProvider>
      </AdminAuthProvider>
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
