import { NextResponse } from 'next/server';
import '@/lib/server/workspace-env';
import { buildServiceWorkerScript } from '@/lib/pwa-sw-template';

export const dynamic = 'force-static';

const SW_BUILD_VERSION =
  process.env.SUMISTORE_RELEASE ||
  new Date().toISOString().replace(/[^0-9]/g, '').slice(0, 14);

export function GET() {
  const script = buildServiceWorkerScript(SW_BUILD_VERSION);
  return new NextResponse(script, {
    status: 200,
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Service-Worker-Allowed': '/',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

