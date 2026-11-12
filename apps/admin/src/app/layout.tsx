import type { Metadata, Viewport } from 'next';
import { Be_Vietnam_Pro } from 'next/font/google';
import './globals.css';
import { RouteProviders } from '@/components/RouteProviders';
import NextTopLoader from 'nextjs-toploader';

const beVietnamPro = Be_Vietnam_Pro({
  weight: ['300', '400', '500', '600', '700', '800'],
  subsets: ['latin', 'vietnamese'],
  display: 'swap',
  variable: '--font-be-vietnam-pro',
});

export const viewport: Viewport = {
  themeColor: '#35977D',
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  applicationName: 'PhoStore Admin',
  title: 'PhoStore AutoSales — Hệ thống Quản trị Bán hàng',
  description: 'Giao diện quản trị hệ thống bot bán hàng tự động PhoStore qua Telegram',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'PhoStore Admin',
  },
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/icons/icon-192x192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512x512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
    shortcut: ['/favicon.ico'],
  },
  other: {
    'mobile-web-app-capable': 'yes',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi" className={`${beVietnamPro.variable} font-sans`}>
      <body
        className={`${beVietnamPro.className} font-sans min-h-screen bg-surface-bg text-slate-900 antialiased selection:bg-brand-100 selection:text-brand-900`}
      >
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
        <RouteProviders>{children}</RouteProviders>
      </body>
    </html>
  );
}


