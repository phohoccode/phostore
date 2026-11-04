import type { Metadata } from 'next';
import { Be_Vietnam_Pro } from 'next/font/google';
import './globals.css';
import { AdminAuthProvider } from '@/lib/auth-context';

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
        <AdminAuthProvider>{children}</AdminAuthProvider>
      </body>
    </html>
  );
}

