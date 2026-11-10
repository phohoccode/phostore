import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepareAdminBuild } from './prepare-admin-build.mjs';

const artifacts = fileURLToPath(new URL('../.qa-artifacts/', import.meta.url));
mkdirSync(artifacts, { recursive: true });

function fixture(t) {
  const root = mkdtempSync(join(artifacts, 'admin-cleanup-'));
  t.after(() => {
    const inside = relative(artifacts, resolve(root));
    assert.ok(inside && !isAbsolute(inside) && !inside.startsWith(`..${sep}`));
    rmSync(root, { recursive: true, force: true });
  });
  const workspace = join(root, 'admin');
  const vendor = join(root, 'vendor');
  mkdirSync(workspace);
  mkdirSync(vendor);
  writeFileSync(join(vendor, 'impl.js'), 'dependency sentinel');
  return { workspace, vendor };
}

test('standalone cleanup unlinks dependencies without deleting junction targets or build cache', (t) => {
  const { workspace, vendor } = fixture(t);
  for (const buildDir of ['.next', '.next-dev', '.next-qa']) {
    const output = join(workspace, buildDir);
    const modules = join(output, 'standalone', 'node_modules');
    mkdirSync(modules, { recursive: true });
    mkdirSync(join(output, 'cache'));
    writeFileSync(join(output, 'cache', 'sentinel'), 'cached');
    symlinkSync(vendor, join(modules, 'next'), process.platform === 'win32' ? 'junction' : 'dir');
    prepareAdminBuild(workspace, buildDir);
    assert.equal(existsSync(join(output, 'standalone')), false);
    assert.equal(readFileSync(join(vendor, 'impl.js'), 'utf8'), 'dependency sentinel');
    assert.equal(readFileSync(join(output, 'cache', 'sentinel'), 'utf8'), 'cached');
    prepareAdminBuild(workspace, buildDir);
  }
});

test('cleanup refuses traversal and linked output roots', (t) => {
  const { workspace, vendor } = fixture(t);
  for (const name of ['', '..', '../vendor', 'C:/other', '.next/../vendor']) {
    assert.throws(() => prepareAdminBuild(workspace, name), /ADMIN_BUILD_DIR/);
  }
  symlinkSync(vendor, join(workspace, '.next'), process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => prepareAdminBuild(workspace, '.next'), /real directory/);
  assert.equal(readFileSync(join(vendor, 'impl.js'), 'utf8'), 'dependency sentinel');
  prepareAdminBuild(workspace, '.next-missing');
});
