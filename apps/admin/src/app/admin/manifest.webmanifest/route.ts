import { NextResponse } from 'next/server';

export const dynamic = 'force-static';

const manifest = {
  id: '/admin-app',
  name: 'PhoStore Admin',
  short_name: 'Admin',
  description: 'Giao diện quản trị hệ thống PhoStore',
  lang: 'vi',
  dir: 'ltr',
  // Next.js canonicalizes /admin/ to /admin; both must remain in scope.
  start_url: '/admin',
  scope: '/admin',
  display: 'standalone',
  display_override: ['standalone', 'minimal-ui'],
  orientation: 'any',
  background_color: '#F9FAF9',
  theme_color: '#245B4F',
  icons: [
    { src: '/icons/admin-icon-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/icons/admin-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    {
      src: '/icons/admin-icon-maskable-512x512.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'maskable',
    },
  ],
} as const;

export function GET() {
  return NextResponse.json(manifest, {
    headers: {
      'Content-Type': 'application/manifest+json; charset=utf-8',
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
