import { lstatSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Remove generated standalone output without following its pnpm junctions. */
export function prepareAdminBuild(workspace, buildDir) {
  if (!/^\.next(?:-[\w-]+)?$/.test(buildDir)) {
    throw new Error('ADMIN_BUILD_DIR must be .next or .next-<name>.');
  }
  const output = resolve(workspace, buildDir);
  let stat;
  try {
    stat = lstatSync(output);
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  // Never traverse a linked output directory while removing its child.
  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    throw new Error('Admin build output must be a real directory inside its workspace.');
  }
  // Next 14 recursiveDelete follows directory symlinks, including Windows
  // junctions in standalone/node_modules. Node's rm removes the links themselves.
  // The validated directory name keeps this target inside the Admin workspace.
  rmSync(join(output, 'standalone'), {
    recursive: true,
    force: true,
    maxRetries: 3,
    retryDelay: 100,
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const workspace = resolve(dirname(fileURLToPath(import.meta.url)), '../apps/admin');
  const buildDir =
    process.env.ADMIN_BUILD_DIR || (process.argv.includes('--dev') ? '.next-dev' : '.next');
  prepareAdminBuild(workspace, buildDir);
}
