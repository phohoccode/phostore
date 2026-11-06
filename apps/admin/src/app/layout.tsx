import type { Metadata } from 'next';
import { Be_Vietnam_Pro } from 'next/font/google';
import './globals.css';
import { AdminAuthProvider } from '@/lib/auth-context';
import NextTopLoader from 'nextjs-toploader';
import { AdminNotificationsProvider, AdminToaster } from '@/lib/notifications';

const beVietnamPro = Be_Vietnam_Pro({
  weight: ['400', '500', '600', '700'],
  subsets: ['latin', 'vietnamese'],
  display: 'swap',
  variable: '--font-be-vietnam-pro',
});

export const metadata: Metadata = {
  title: 'SumiStore AutoSales — Hệ thống Quản trị Bán hàng',
  description: 'Giao diện quản trị hệ thống bot bán hàng tự động SumiStore qua Telegram',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi" className={beVietnamPro.variable}>
      <body className="min-h-screen bg-surface-bg text-slate-900 antialiased selection:bg-brand-100 selection:text-brand-900">
        <NextTopLoader
          color="#35977D"
          initialPosition={0.08}
          crawlSpeed={200}
          height={3}
          crawl={true}
          showSpinner={false}
          easing="ease"
          speed={200}
          shadow="0 0 12px rgba(53, 151, 125, 0.6), 0 0 6px rgba(16, 185, 129, 0.5)"
          zIndex={99999}
        />
        <AdminNotificationsProvider>
          <AdminToaster />
          <AdminAuthProvider>{children}</AdminAuthProvider>
        </AdminNotificationsProvider>
      </body>
    </html>
  );
}

