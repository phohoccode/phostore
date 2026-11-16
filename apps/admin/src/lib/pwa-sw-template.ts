export const STATIC_CACHE_PREFIX = 'phostore-admin-static-';
export const LEGACY_STATIC_CACHE_PREFIX = 'sumistore-admin-static-';

export const PRECACHE_STATIC_URLS = [
  '/offline.html',
  '/icons/admin-icon-192x192.png',
  '/icons/admin-icon-512x512.png',
  '/icons/admin-apple-touch-icon.png',
] as const;

const FALLBACK_OFFLINE_HTML = `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mất kết nối mạng — PhoStore Admin</title></head><body style="font-family:sans-serif;background:#F9FAF9;color:#0F172A;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px"><div style="max-width:400px;background:#fff;border:1px solid #E2E8F0;border-radius:16px;padding:24px;text-align:center"><h1 style="font-size:18px;margin:0 0 8px">Không có kết nối mạng</h1><p style="font-size:13px;color:#475569;margin:0 0 16px">Vui lòng kiểm tra kết nối Internet và thử lại.</p><button type="button" onclick="location.reload()" style="background:#245B4F;color:#fff;border:0;border-radius:10px;padding:10px 18px;font-weight:600;cursor:pointer">Thử lại</button></div></body></html>`;

/**
 * Generates the PhoStore Admin Service Worker script bound to a build-specific cache version.
 * Security policy:
 * - Never caches API responses, auth routes, cookies/sessions, customer links, or SSR HTML.
 * - Only caches safe immutable Next.js static bundles and public icon/offline shell assets.
 */
export function buildServiceWorkerScript(buildVersion: string): string {
  const safeVersion = buildVersion.replace(/[^a-zA-Z0-9._-]/g, '') || 'v1';
  const cacheName = `${STATIC_CACHE_PREFIX}${safeVersion}`;

  return `/* PhoStore Admin Service Worker (${safeVersion}) */
'use strict';

const CACHE_PREFIX = ${JSON.stringify(STATIC_CACHE_PREFIX)};
const LEGACY_CACHE_PREFIX = ${JSON.stringify(LEGACY_STATIC_CACHE_PREFIX)};
const STATIC_CACHE = ${JSON.stringify(cacheName)};
const OFFLINE_URL = '/offline.html';
const MAX_RUNTIME_STATIC_ENTRIES = 120;
const PRECACHE_URLS = ${JSON.stringify(PRECACHE_STATIC_URLS)};
const FALLBACK_OFFLINE_HTML = ${JSON.stringify(FALLBACK_OFFLINE_HTML)};

function isOwnedCache(name) {
  return name.startsWith(CACHE_PREFIX) || name.startsWith(LEGACY_CACHE_PREFIX);
}

function isBypassPath(pathname) {
  if (self.location.hostname === 'localhost' || self.location.hostname === '127.0.0.1') {
    return true;
  }
  return (
    pathname.startsWith('/api/') ||
    pathname === '/api' ||
    pathname.startsWith('/customer/') ||
    pathname === '/customer' ||
    pathname.startsWith('/webhooks/') ||
    pathname.startsWith('/payment/') ||
    pathname.startsWith('/checkout/') ||
    pathname === '/checkout' ||
    pathname === '/health' ||
    pathname === '/ready' ||
    pathname === '/sw.js' ||
    pathname === '/manifest.webmanifest' ||
    pathname === '/admin/sw.js' ||
    pathname === '/admin/manifest.webmanifest' ||
    pathname.startsWith('/_next/webpack-hmr') ||
    pathname.startsWith('/_next/image')
  );
}

function isSafeStaticAsset(pathname) {
  return (
    pathname.startsWith('/_next/static/') ||
    pathname.startsWith('/icons/') ||
    pathname === '/icon.svg' ||
    pathname === '/favicon.ico'
  );
}

async function pruneStaticCache(cache) {
  const keys = await cache.keys();
  let count = keys.length;
  if (count <= MAX_RUNTIME_STATIC_ENTRIES) return;
  const protectedSet = new Set(PRECACHE_URLS);
  for (const req of keys) {
    if (count <= MAX_RUNTIME_STATIC_ENTRIES) break;
    const reqPath = new URL(req.url).pathname;
    if (!protectedSet.has(reqPath)) {
      const deleted = await cache.delete(req);
      if (deleted) count--;
    }
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then(async (cache) => {
      await Promise.all(
        PRECACHE_URLS.map(async (url) => {
          const req = new Request(url, { cache: 'reload', credentials: 'same-origin' });
          const res = await fetch(req);
          if (!res.ok || res.type !== 'basic') {
            throw new Error('PRECACHE_FAILED:' + url);
          }
          await cache.put(url, res);
        }),
      );
    }),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const isLocalhost =
        self.location.hostname === 'localhost' || self.location.hostname === '127.0.0.1';
      const cacheNames = await caches.keys();
      await Promise.all(
        cacheNames
          .filter((name) => isOwnedCache(name) && (isLocalhost || name !== STATIC_CACHE))
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (data.type === 'PURGE_NON_STATIC_CACHES') {
    event.waitUntil(
      caches.keys().then((names) =>
        Promise.all(
          names
            .filter((name) => isOwnedCache(name) && name !== STATIC_CACHE)
            .map((name) => caches.delete(name)),
        ),
      ),
    );
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (isBypassPath(url.pathname)) return;

  // Never intercept or cache Next.js RSC / prefetch payloads.
  if (
    url.searchParams.has('_rsc') ||
    request.headers.get('rsc') === '1' ||
    request.headers.get('next-router-prefetch') === '1' ||
    request.headers.get('purpose') === 'prefetch'
  ) {
    return;
  }

  // Navigation requests: strictly Network-Only (never cache Admin HTML/SSR pages).
  // Show static offline fallback only when the network itself is unreachable.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(STATIC_CACHE);
        const offlineResponse = await cache.match(OFFLINE_URL);
        if (offlineResponse) return offlineResponse;
        return new Response(FALLBACK_OFFLINE_HTML, {
          status: 503,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store',
          },
        });
      }),
    );
    return;
  }

  if (url.pathname === OFFLINE_URL) {
    event.respondWith(
      fetch(request)
        .then(async (response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const cache = await caches.open(STATIC_CACHE);
            await cache.put(OFFLINE_URL, response.clone());
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(STATIC_CACHE);
          const cached = await cache.match(OFFLINE_URL);
          if (cached) return cached;
          return new Response(FALLBACK_OFFLINE_HTML, {
            status: 503,
            headers: {
              'Content-Type': 'text/html; charset=utf-8',
              'Cache-Control': 'no-store',
            },
          });
        }),
    );
    return;
  }

  if (isSafeStaticAsset(url.pathname)) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;

        const networkResponse = await fetch(request);
        if (
          networkResponse &&
          networkResponse.status === 200 &&
          networkResponse.type === 'basic' &&
          !networkResponse.headers.get('set-cookie') &&
          !(networkResponse.headers.get('cache-control') || '').toLowerCase().includes('no-store')
        ) {
          await cache.put(request, networkResponse.clone());
          void pruneStaticCache(cache);
        }
        return networkResponse;
      }),
    );
  }
});
`;
}
