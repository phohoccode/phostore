import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  distDir: process.env.ADMIN_BUILD_DIR || '.next',
  reactStrictMode: true,
  webpack: (config) => {
    config.resolve.alias = {
      ...config.resolve.alias,
      '@sumistore/admin-server': path.resolve(__dirname, '../../packages/admin-server/dist/index.js'),
      '@sumistore/database/pool': path.resolve(__dirname, '../../packages/database/dist/pool.js'),
    };
    return config;
  },
};

export default nextConfig;
