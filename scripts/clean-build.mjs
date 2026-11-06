import { existsSync, readdirSync, rmSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const targets = [];

function addOutput(workspace, output) {
  const target = resolve(workspace, output);
  const relativeTarget = relative(workspace, target);
  if (
    !relativeTarget ||
    relativeTarget === '..' ||
    relativeTarget.startsWith(`..${sep}`) ||
    isAbsolute(relativeTarget)
  ) {
    throw new Error(`Build output must stay inside ${workspace}: ${target}`);
  }
  targets.push(target);
}

for (const parent of ['apps', 'packages']) {
  for (const entry of readdirSync(join(root, parent), { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const workspace = join(root, parent, entry.name);
    if (!existsSync(join(workspace, 'package.json'))) continue;

    addOutput(workspace, 'dist');
    for (const file of readdirSync(workspace)) {
      if (file.endsWith('.tsbuildinfo')) addOutput(workspace, file);
    }
  }
}

const adminBuildDir = process.env.ADMIN_BUILD_DIR || '.next';
if (!/^\.next(?:-[\w-]+)?$/.test(adminBuildDir)) {
  throw new Error('ADMIN_BUILD_DIR must be .next or .next-<name> for a clean build.');
}
addOutput(join(root, 'apps', 'admin'), adminBuildDir);

// Validate every target before removing any generated output.
for (const target of targets) {
  rmSync(target, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
}
console.log('Removed workspace build output and TypeScript build cache.');
