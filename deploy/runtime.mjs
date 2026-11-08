import { existsSync } from 'node:fs';
export async function runtimePackage(name) {
  const installed = new URL('../node_modules/@sumistore/' + name + '/dist/index.js', import.meta.url);
  const local = new URL('../packages/' + name + '/dist/index.js', import.meta.url);
  return import((existsSync(installed) ? installed : local).href);
}
export function safeCode(error, fallback) {
  return error instanceof Error && /^[A-Z][A-Z0-9_]{2,80}$/.test(error.message) ? error.message : fallback;
}
