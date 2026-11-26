import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { config as loadDotenv } from 'dotenv';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants.js';
import { websiteSecurityHeaders } from './security-headers.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Next automatically searches apps/admin for .env files. The workspace keeps
// the local runtime configuration at its root, so load it before Next creates
// any server route bundles. Existing process/container variables win.
let workspaceRoot = __dirname;
while (
  !existsSync(path.join(workspaceRoot, 'pnpm-workspace.yaml')) &&
  path.dirname(workspaceRoot) !== workspaceRoot
) {
  workspaceRoot = path.dirname(workspaceRoot);
}
loadDotenv({
  path: path.resolve(process.env.ENV_FILE || path.join(workspaceRoot, '.env')),
  override: false,
});

// Only the configured project's public product-image objects may be optimized.
const productImagePatterns = [];
try {
  const url = new URL(process.env.SUPABASE_URL || '');
  const local =
    process.env.NODE_ENV !== 'production' &&
    process.env.APP_ENV !== 'production' &&
    url.protocol === 'http:' &&
    ['localhost', '127.0.0.1'].includes(url.hostname);
  if (
    (local ||
      (url.protocol === 'https:' &&
        /^[a-z0-9-]+\.supabase\.co$/.test(url.hostname) &&
        !url.port)) &&
    !url.username &&
    !url.password &&
    !url.search &&
    !url.hash &&
    url.pathname === '/'
  ) {
    productImagePatterns.push({
      protocol: url.protocol.slice(0, -1),
      hostname: url.hostname,
      port: url.port,
      pathname: '/storage/v1/object/public/product-images/**',
    });
  }
} catch {
  /* Unconfigured projects keep the existing no-image fallback. */
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  outputFileTracingRoot: path.resolve(__dirname, '../..'),
  outputFileTracingExcludes: { '**/*': ['**/.next-*/**', '**/.qa-artifacts/**'] },
  images: {
    remotePatterns: [
      ...productImagePatterns,
      {
        protocol: 'https',
        hostname: 'sumistore.me',
        pathname: '/**',
        search: '',
      },
    ],
  },
  reactStrictMode: true,
  experimental: {
    optimizePackageImports: ['lucide-react', 'recharts', 'framer-motion', '@sumistore/contracts'],
  },
  async headers() {
    const adminPageHeaders = [
      { key: 'Cache-Control', value: 'private, no-store, no-cache, must-revalidate' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    ];
    return [
      { source: '/:path*', headers: websiteSecurityHeaders(process.env.NODE_ENV === 'production') },
      ...['/admin', '/admin/:path*', '/login'].map((source) => ({
        source,
        headers: adminPageHeaders,
      })),
      {
        source: '/customer/:path*',
        headers: [
          { key: 'Cache-Control', value: 'no-store, private' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      },
      {
        source: '/api/customer/:path*',
        headers: [
          { key: 'Cache-Control', value: 'no-store, private' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
        ],
      },
      {
        source: '/account',
        headers: [
          { key: 'Cache-Control', value: 'private, no-store, no-cache, must-revalidate' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
      {
        source: '/account/:path*',
        headers: [
          { key: 'Cache-Control', value: 'private, no-store, no-cache, must-revalidate' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
      {
        source: '/manifest.webmanifest',
        headers: [
          { key: 'Content-Type', value: 'application/manifest+json; charset=utf-8' },
          { key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
        ],
      },
      {
        source: '/admin/manifest.webmanifest',
        headers: [
          { key: 'Content-Type', value: 'application/manifest+json; charset=utf-8' },
          { key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
        ],
      },
      {
        source: '/sw.js',
        headers: [
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
        ],
      },
      {
        source: '/admin/sw.js',
        headers: [
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/admin' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
        ],
      },
      {
        source: '/offline.html',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
        ],
      },
      {
        source: '/icons/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=86400, must-revalidate' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
        ],
      },
    ];
  },
  webpack: (config) => {
    config.resolve.alias = {
      ...config.resolve.alias,
      '@sumistore/admin-server': path.resolve(
        __dirname,
        '../../packages/admin-server/dist/index.js',
      ),
      '@sumistore/database/pool': path.resolve(__dirname, '../../packages/database/dist/pool.js'),
      '@sumistore/contracts': path.resolve(__dirname, '../../packages/contracts/dist/index.js'),
    };
    return config;
  },
};

export default (phase) => ({
  ...nextConfig,
  // Next 14's dev cleanup follows standalone symlinks into pnpm dependencies.
  // Keep development output separate from the production standalone directory.
  distDir:
    process.env.ADMIN_BUILD_DIR || (phase === PHASE_DEVELOPMENT_SERVER ? '.next-dev' : '.next'),
});
