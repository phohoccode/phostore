// Build-time pruning only. Vendor runtime files are preserved, including src-based packages.
import { readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
async function prune(path) {
  let own = false;
  try { own = JSON.parse(await readFile(join(path, 'package.json'), 'utf8')).name?.startsWith('@sumistore/'); } catch { /* not a package root */ }
  for (const entry of await readdir(path, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue;
    const file = join(path, entry.name);
    if (entry.isDirectory()) {
      if (own && ['src', '__tests__', 'tests'].includes(entry.name)) await rm(file, { recursive: true, force: true });
      else await prune(file);
    } else if (own && /\.(map|ts|tsx)$/.test(entry.name)) await rm(file);
  }
}
for (const service of ['api', 'bot', 'worker']) await prune('/out/' + service);
