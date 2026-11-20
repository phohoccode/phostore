import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const baseline = 'd5c12bd';
export const root = fileURLToPath(new URL('../../../', import.meta.url));
const git = (args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true });
const protectedPaths = [
  'apps/api',
  'apps/admin',
  'apps/bot',
  'apps/worker',
  'packages',
  'supabase/migrations',
  'Dockerfile',
  'compose.yml',
  'compose.production.yml',
  'deploy',
  'scripts',
  'tests',
  'tsconfig.base.json',
  'pnpm-workspace.yaml',
  'eslint.config.mjs',
  '.env.example',
  '.env.production.example',
];

function sections(text, section) {
  const content = text.replaceAll('\r\n', '\n').split(`\n${section}:\n`)[1]?.split(/^\S/m)[0] ?? '';
  const blocks = content
    .split(/\n(?= {2}\S)/)
    .map((value) => value.trim())
    .filter(Boolean);
  return new Map(blocks.map((block) => [block.split('\n')[0].replace(/:$/, ''), block]));
}

export function verifyV1Preserved() {
  const changed = git(['diff', '--name-only', baseline, '--', ...protectedPaths]).trim();
  assert.equal(changed, '', 'Protected V1 source/deploy/shared-package files changed');
  const oldPackage = JSON.parse(git(['show', `${baseline}:package.json`]));
  const currentPackage = JSON.parse(
    readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'),
  );
  for (const [name, value] of Object.entries(oldPackage.scripts))
    assert.equal(currentPackage.scripts[name], value, `V1 script ${name}`);
  for (const key of Object.keys(oldPackage).filter((key) => key !== 'scripts'))
    assert.deepEqual(currentPackage[key], oldPackage[key], `root ${key}`);
  const before = git(['show', `${baseline}:pnpm-lock.yaml`]);
  const after = readFileSync(new URL('../../../pnpm-lock.yaml', import.meta.url), 'utf8');
  for (const section of ['importers', 'packages', 'snapshots']) {
    const oldEntries = sections(before, section),
      newEntries = sections(after, section);
    assert(oldEntries.size > 0, `Missing baseline ${section}`);
    for (const [key, value] of oldEntries)
      assert.equal(newEntries.get(key), value, `V1 lock ${section}: ${key}`);
  }
  return {
    baseline,
    protectedPaths: protectedPaths.length,
    sourceUnchanged: true,
    oldScriptsUnchanged: true,
    oldDependencyGraphUnchanged: true,
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1])
  console.log(JSON.stringify(verifyV1Preserved()));
