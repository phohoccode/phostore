import { NextResponse } from 'next/server';
import '@/lib/server/workspace-env';
import { buildCustomerServiceWorkerScript } from '@/lib/customer-pwa-sw-template';

export const dynamic = 'force-static';
const version =
  process.env.SUMISTORE_RELEASE ||
  new Date()
    .toISOString()
    .replace(/[^0-9]/g, '')
    .slice(0, 14);
export function GET() {
  return new NextResponse(buildCustomerServiceWorkerScript(version), {
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Service-Worker-Allowed': '/',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
