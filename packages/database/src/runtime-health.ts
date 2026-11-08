import { readFile, writeFile, rename } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export type RuntimeHealth = {
  service: 'bot' | 'worker';
  pid: number;
  at: number;
  ready: boolean;
  status: 'READY' | 'DISABLED' | 'DEGRADED' | 'NOT_READY' | 'STOPPED';
  capabilities: Record<string, 'READY' | 'DISABLED'>;
  queue?: { pending: number; oldestAgeSeconds: number };
};
const path = (service: RuntimeHealth['service']) =>
  join(tmpdir(), `sumistore-${service}-health.json`);
export async function writeRuntimeHealth(value: Omit<RuntimeHealth, 'pid' | 'at'>) {
  const file = path(value.service);
  const temporary = `${file}.${process.pid}.tmp`;
  await writeFile(temporary, JSON.stringify({ ...value, pid: process.pid, at: Date.now() }), {
    mode: 0o600,
  });
  await rename(temporary, file);
}
export async function readRuntimeHealth(service: RuntimeHealth['service'], maxAgeMs: number) {
  try {
    const state = JSON.parse(await readFile(path(service), 'utf8')) as RuntimeHealth;
    if (
      state.service !== service ||
      !state.ready ||
      Date.now() - state.at > maxAgeMs ||
      state.at > Date.now() + 1000
    )
      throw new Error();
    process.kill(state.pid, 0);
    return state;
  } catch {
    throw new Error('RUNTIME_NOT_READY');
  }
}
