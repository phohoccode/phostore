// Build gate: inspect installed package roots, not vendor examples/benchmarks.
import { readFile, readdir, realpath } from 'node:fs/promises';
import { join } from 'node:path';
const value = name => process.argv.slice(2).find(a => a.startsWith(name + '='))?.slice(name.length + 1);
const lock = await readFile(value('--lock') || '/app/pnpm-lock.yaml', 'utf8');
const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const seen = new Set();
let checked = 0;
async function entries(path) {
  try { return await readdir(path, { withFileTypes: true }); }
  catch (e) { if (e.code === 'ENOENT') return []; throw e; }
}
async function packageRoot(path) {
  const actual = await realpath(path);
  if (seen.has(actual)) return;
  seen.add(actual);
  let p;
  try { p = JSON.parse(await readFile(join(path, 'package.json'), 'utf8')); }
  catch (e) { if (e.code === 'ENOENT') return; throw e; }
  if (p.name && p.version && !p.name.startsWith('@sumistore/')) {
    if (!new RegExp('(?:^|\\n)  [\'"]?' + escape(p.name + '@' + p.version) + '(?:[\'"]?:|\\()').test(lock)) {
      throw new Error('RUNTIME_VERSION_NOT_IN_LOCK: ' + p.name + '@' + p.version);
    }
    checked++;
  }
  await nodeModules(join(path, 'node_modules'));
}
async function nodeModules(path) {
  for (const e of await entries(path)) {
    if (!e.isDirectory() && !e.isSymbolicLink()) continue;
    const p = join(path, e.name);
    if (e.name === '.pnpm') {
      for (const snapshot of await entries(p)) {
        if (snapshot.isDirectory()) await nodeModules(join(p, snapshot.name, 'node_modules'));
      }
    } else if (e.name.startsWith('@')) {
      for (const scoped of await entries(p)) await packageRoot(join(p, scoped.name));
    } else if (!e.name.startsWith('.')) await packageRoot(p);
  }
}
for (const service of ['api', 'bot', 'worker']) await nodeModules(join(value('--root') || '/out', service, 'node_modules'));
if (!checked) throw new Error('RUNTIME_PACKAGES_MISSING');
console.log(JSON.stringify({ status: 'PASS_RUNTIME_LOCK', packagesChecked: checked }));
