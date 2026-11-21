import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

const root = join(process.cwd(), 'apps', 'api-v2', 'src');
const violations = [];

async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await walk(path);
    else if (entry.name.endsWith('.ts')) {
      const text = await readFile(path, 'utf8');
      const rel = relative(root, path).replaceAll('\\', '/');
      const isCompatibility = rel.startsWith('modules/legacy-compat/');
      if (!isCompatibility && /legacy-runtime(?:\.module|\.tokens)?\.js|LEGACY_RUNTIME/.test(text))
        violations.push(relative(process.cwd(), path));
    }
  }
}

await walk(root);
if (violations.length) {
  console.error('V2 native source still depends on LegacyRuntimeModule:');
  for (const file of violations) console.error(`- ${file}`);
  process.exitCode = 1;
} else {
  console.log('No native V2 source depends on LegacyRuntimeModule.');
}
