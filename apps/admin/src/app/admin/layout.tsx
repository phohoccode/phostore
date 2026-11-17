import type { Metadata, Viewport } from 'next';

export const viewport: Viewport = {
  themeColor: '#245B4F',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

/** Admin PWA metadata is scoped to /admin, including the login route. */
export const metadata: Metadata = {
  applicationName: 'PhoStore Admin',
  title: 'PhoStore Admin — Hệ thống quản trị',
  description: 'Giao diện quản trị hệ thống PhoStore',
  manifest: '/admin/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'PhoStore Admin',
  },
  icons: {
    icon: [
      { url: '/icons/admin-icon-192x192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/admin-icon-512x512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/icons/admin-apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
    shortcut: ['/icons/admin-icon-192x192.png'],
  },
};

export default function AdminRouteLayout({ children }: { children: React.ReactNode }) {
  return children;
}
