'use client';
import { usePathname } from 'next/navigation';
import { AdminAuthProvider } from '@/lib/auth-context';
import { AdminBadgesProvider } from '@/lib/admin-badges-context';
import { AdminNotificationsProvider, AdminToaster } from '@/lib/notifications';
import { PwaProvider } from '@/lib/pwa-context';
import { PwaNetworkBanner } from '@/components/PwaNetworkBanner';

export function RouteProviders({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname?.startsWith('/customer/')) return <>{children}</>;
  return (
    <AdminNotificationsProvider>
      <AdminToaster />
      <AdminAuthProvider>
        <AdminBadgesProvider>
          <PwaProvider>
            <PwaNetworkBanner />
            {children}
          </PwaProvider>
        </AdminBadgesProvider>
      </AdminAuthProvider>
    </AdminNotificationsProvider>
  );
}
