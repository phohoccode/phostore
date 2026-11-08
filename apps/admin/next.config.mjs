import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  // output: 'standalone',
  experimental: { outputFileTracingRoot: path.resolve(__dirname, '../..') },
  reactStrictMode: true,
  async headers() {
    return [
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
    process.env.ADMIN_BUILD_DIR ||
    (phase === PHASE_DEVELOPMENT_SERVER ? '.next-dev' : '.next'),
});
