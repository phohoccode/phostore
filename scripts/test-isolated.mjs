import { spawnSync } from 'node:child_process';

const command = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
const result = spawnSync(command, ['-r', '--if-present', 'test'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: {
    ...process.env,
    NODE_ENV: 'test',
    APP_ENV: 'test',
    PURCHASE_RUNTIME_MODE: 'disabled',
    PAYMENT_RUNTIME_MODE: 'disabled',
  },
});

if (result.error) {
  console.error(result.error);
  process.exitCode = 1;
} else process.exitCode = result.status ?? 1;
