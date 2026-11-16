import { NextResponse } from 'next/server';

export const dynamic = 'force-static';

// Kept only to retire the old root-scoped Admin worker shipped by P03. The
// current Admin worker is isolated at /admin/sw.js with scope /admin.
// No fetch handler or forced navigation: existing checkout/auth pages keep running.
const RETIRE_ROOT_WORKER = `self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));self.addEventListener('activate',event=>event.waitUntil((async()=>{const names=await caches.keys();await Promise.all(names.filter(n=>n.startsWith('sumistore-admin-static-')).map(n=>caches.delete(n)));await self.registration.unregister();})()));`;

export function GET() {
  return new NextResponse(RETIRE_ROOT_WORKER, {
    status: 200,
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Service-Worker-Allowed': '/',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

