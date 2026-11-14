'use client';
import { usePathname } from 'next/navigation';
import { AdminAuthProvider } from '@/lib/auth-context';
import { AdminBadgesProvider } from '@/lib/admin-badges-context';
import { AdminNotificationsProvider, AdminToaster } from '@/lib/notifications';
import { PwaProvider } from '@/lib/pwa-context';
import { PwaNetworkBanner } from '@/components/PwaNetworkBanner';
import { CartProvider } from '@/lib/cart-context';
import { CustomerAuthProvider } from '@/lib/customer-auth-context';
import { DotPatternBackground } from '@/components/storefront/dot-pattern';

export function RouteProviders({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // Admin providers are scoped to the Admin surface and login flow. Customer
  // pages must not inherit Admin auth state, badges, notifications, or PWA
  // behavior while the storefront is built under the public root.
  const isAdminRoute = pathname === '/admin' || pathname?.startsWith('/admin/');
  if (!isAdminRoute && pathname !== '/admin/login') {
    return (
      <CustomerAuthProvider>
        <CartProvider>
          <DotPatternBackground />
          {children}
        </CartProvider>
      </CustomerAuthProvider>
    );
  }
  return (
    <AdminNotificationsProvider>
      <AdminToaster />
      <AdminAuthProvider>
        <AdminBadgesProvider>
          <PwaProvider>
            <PwaNetworkBanner />
            <CartProvider>{children}</CartProvider>
          </PwaProvider>
        </AdminBadgesProvider>
      </AdminAuthProvider>
    </AdminNotificationsProvider>
  );
}
