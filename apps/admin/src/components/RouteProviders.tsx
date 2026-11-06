'use client';
import { usePathname } from 'next/navigation';
import { AdminAuthProvider } from '@/lib/auth-context';
import { AdminNotificationsProvider, AdminToaster } from '@/lib/notifications';

export function RouteProviders({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname?.startsWith('/customer/')) return <>{children}</>;
  return (
    <AdminNotificationsProvider>
      <AdminToaster />
      <AdminAuthProvider>{children}</AdminAuthProvider>
    </AdminNotificationsProvider>
  );
}
