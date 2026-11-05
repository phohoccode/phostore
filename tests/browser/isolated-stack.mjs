import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { isolatedTestDatabase } from '../../packages/database/src/testing.ts';
import { createLocalPool } from '../../packages/database/src/pool.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const require = createRequire(new URL('../../package.json', import.meta.url));
const adminRequire = createRequire(new URL('../../apps/admin/package.json', import.meta.url));

export async function isolatedStack() {
  const db = await isolatedTestDatabase();
  const publicPool = createLocalPool();
  try {
    const memberships = await publicPool.query('SELECT auth_subject,role,active FROM admin_users');
    for (const row of memberships.rows)
      await db.pool.query('INSERT INTO admin_users(auth_subject,role,active) VALUES($1,$2,$3) ON CONFLICT(auth_subject) DO NOTHING', [row.auth_subject, row.role, row.active]);
  } finally {
    await publicPool.end();
  }
  const connection = new URL(process.env.TEST_DATABASE_URL || process.env.DATABASE_URL);
  connection.searchParams.set('options', `-c search_path=${db.schema},public`);
  const env = { ...process.env, DATABASE_URL: connection.toString(), ADMIN_BOOTSTRAP_ENABLED: 'false', API_PORT: '3101', API_HOST: '127.0.0.1', ADMIN_API_ORIGIN: 'http://127.0.0.1:3101', INTERNAL_API_BASE_URL: 'http://127.0.0.1:3101', ADMIN_ALLOWED_ORIGINS: 'http://localhost:3100', ADMIN_BUILD_DIR: '.next-qa' };
  const children = [];
  async function close() {
    for (const child of children.reverse()) {
      if (child.exitCode === null) {
        if (process.platform === 'win32') execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
        else child.kill('SIGTERM');
      }
    }
    await db.close();
  }
  const start = (args, cwd) => {
    const child = spawn(process.execPath, args, { cwd, env, windowsHide: true, stdio: 'ignore' });
    children.push(child);
    return child;
  };
  async function ready(url, child) {
    for (let attempt = 0; attempt < 120; attempt++) {
      if (child.exitCode !== null) throw new Error('QA_SERVICE_EXITED');
      try { if ((await fetch(url, { signal: AbortSignal.timeout(1000) })).ok) return; } catch { /* Startup can take several seconds. */ }
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    throw new Error('QA_SERVICE_NOT_READY');
  }
  try {
    // Uses existing real Supabase memberships and the normal BFF; no auth bypass.
    const api = start([require.resolve('tsx/cli'), 'src/index.ts'], root + 'apps/api');
    await ready('http://127.0.0.1:3101/ready', api);
    const admin = start([adminRequire.resolve('next/dist/bin/next'), 'dev', '-p', '3100'], root + 'apps/admin');
    await ready('http://localhost:3100/login', admin);
    process.env.QA_ORIGIN = 'http://localhost:3100';
    return { ...db, close };
  } catch (error) {
    await close();
    throw error;
  }
}
