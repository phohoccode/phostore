export const CUSTOMER_STATIC_CACHE_PREFIX = 'phostore-customer-static-';
export const CUSTOMER_LEGACY_CACHE_PREFIX = 'sumistore-customer-static-';

const PRECACHE_URLS = [
  '/offline.html',
  '/icons/icon-192x192.png',
  '/icons/icon-512x512.png',
  '/icons/apple-touch-icon.png',
] as const;
const FALLBACK =
  '<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mất kết nối mạng — PhoStore</title></head><body style="font-family:sans-serif;background:#f9faf9;color:#0f172a;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px"><main style="max-width:400px;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:24px;text-align:center"><h1 style="font-size:18px">Không có kết nối mạng</h1><p style="font-size:13px;color:#475569">Vui lòng kiểm tra kết nối Internet và thử lại.</p><button onclick="location.reload()" style="background:#35977d;color:#fff;border:0;border-radius:10px;padding:10px 18px;font-weight:600">Thử lại</button></main></body></html>';

export function buildCustomerServiceWorkerScript(buildVersion: string): string {
  const version = buildVersion.replace(/[^a-zA-Z0-9._-]/g, '') || 'v1';
  const cache = `${CUSTOMER_STATIC_CACHE_PREFIX}${version}`;
  return `/* PhoStore Customer Service Worker (${version}) */
'use strict';
const CACHE=${JSON.stringify(cache)};const PREFIX=${JSON.stringify(CUSTOMER_STATIC_CACHE_PREFIX)};const LEGACY=${JSON.stringify(CUSTOMER_LEGACY_CACHE_PREFIX)};const OFFLINE='/offline.html';const PRECACHE=${JSON.stringify(PRECACHE_URLS)};const FALLBACK=${JSON.stringify(FALLBACK)};
const owned=(name)=>name.startsWith(PREFIX)||name.startsWith(LEGACY);
const bypass=(path)=>path.startsWith('/admin')||path.startsWith('/api/')||path==='/api'||path.startsWith('/checkout')||path.startsWith('/account')||path.startsWith('/customer')||path.startsWith('/auth')||path.startsWith('/payment')||path.startsWith('/webhooks')||path==='/health'||path==='/ready'||path==='/sw.js'||path==='/admin/sw.js'||path==='/manifest.webmanifest'||path==='/admin/manifest.webmanifest'||path.startsWith('/_next/webpack-hmr')||path.startsWith('/_next/image');
const staticAsset=(path)=>path.startsWith('/_next/static/')||path.startsWith('/icons/')||path==='/icon.svg'||path==='/favicon.ico';
self.addEventListener('install',(event)=>event.waitUntil(caches.open(CACHE).then(async(c)=>{await Promise.all(PRECACHE.map(async(url)=>{const r=await fetch(new Request(url,{cache:'reload',credentials:'same-origin'}));if(!r.ok||r.type!=='basic')throw Error('PRECACHE_FAILED');await c.put(url,r)}));})));
self.addEventListener('activate',(event)=>event.waitUntil((async()=>{await Promise.all((await caches.keys()).filter((n)=>owned(n)&&n!==CACHE).map((n)=>caches.delete(n)));await self.clients.claim();})()));
self.addEventListener('message',(event)=>{if(event.data?.type==='SKIP_WAITING')self.skipWaiting();});
self.addEventListener('fetch',(event)=>{const r=event.request;if(r.method!=='GET')return;const u=new URL(r.url);if(u.origin!==self.location.origin||bypass(u.pathname)||u.searchParams.has('_rsc')||r.headers.get('rsc')==='1'||r.headers.get('next-router-prefetch')==='1')return;if(r.mode==='navigate'){event.respondWith(fetch(r).catch(async()=>{const c=await caches.open(CACHE);return (await c.match(OFFLINE))||new Response(FALLBACK,{status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})}));return}if(u.pathname===OFFLINE||staticAsset(u.pathname)){event.respondWith(caches.open(CACHE).then(async(c)=>{const hit=await c.match(r);if(hit)return hit;try{const n=await fetch(r);if(n.ok&&n.type==='basic'&&!((n.headers.get('cache-control')||'').includes('no-store')))await c.put(r,n.clone());return n}catch(e){if(u.pathname===OFFLINE)return (await c.match(OFFLINE))||new Response(FALLBACK,{status:503});throw e}}))}});
`;
}
