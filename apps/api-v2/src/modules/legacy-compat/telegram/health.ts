import { readRuntimeHealth } from '@sumistore/database';
try {
  console.log(JSON.stringify(await readRuntimeHealth('bot', 90000)));
} catch {
  console.log(JSON.stringify({ service: 'bot', status: 'NOT_READY' }));
  process.exitCode = 1;
}
