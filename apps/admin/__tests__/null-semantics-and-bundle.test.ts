import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  formatCurrencyVnd,
  formatSalePriceVnd,
  formatSupplierBalanceVnd,
  BALANCE_FRESHNESS_META,
} from '../src/lib/formatters';
import { BalanceFreshness } from '../src/types/dashboard-view';

test('Null semantics: salePriceVnd null renders "Chưa đặt giá", never 0 ₫', () => {
  assert.equal(formatSalePriceVnd(null), 'Chưa đặt giá');
  assert.equal(formatSalePriceVnd(undefined), 'Chưa đặt giá');
  assert.match(formatSalePriceVnd(150000), /150\.000/);
});

test('Null semantics: supplierBalanceVnd null renders "Chưa xác minh", never 0 ₫', () => {
  assert.equal(formatSupplierBalanceVnd(null), 'Chưa xác minh');
  assert.equal(formatSupplierBalanceVnd(undefined), 'Chưa xác minh');
  assert.match(formatSupplierBalanceVnd(420000), /420\.000/);
});

test('Wallet Freshness: BALANCE_FRESHNESS_META covers fresh, stale, error, unknown with valid badgeClass', () => {
  const states: BalanceFreshness[] = ['fresh', 'stale', 'error', 'unknown'];
  for (const s of states) {
    const meta = BALANCE_FRESHNESS_META[s];
    assert.ok(meta, `Meta must exist for state: ${s}`);
    assert.ok(typeof meta.badgeClass === 'string' && meta.badgeClass.length > 0, `badgeClass must be a non-empty string for ${s}`);
    assert.ok(typeof meta.dotClass === 'string' && meta.dotClass.length > 0, `dotClass must be a non-empty string for ${s}`);
    assert.ok(typeof meta.label === 'string' && meta.label.length > 0, `label must be a non-empty string for ${s}`);
  }
});

test('Bundle verification: apps/admin/src/** contains 0 imports of mock-dashboard', () => {
  const srcDir = path.resolve(__dirname, '../src');

  function walk(dir: string, fileList: string[] = []): string[] {
    const files = fs.readdirSync(dir);
    for (const file of files) {
      const fullPath = path.join(dir, file);
      if (fs.statSync(fullPath).isDirectory()) {
        walk(fullPath, fileList);
      } else if (file.endsWith('.ts') || file.endsWith('.tsx') || file.endsWith('.js')) {
        fileList.push(fullPath);
      }
    }
    return fileList;
  }

  const allFiles = walk(srcDir);
  assert.ok(allFiles.length >= 20, `Found ${allFiles.length} source files to inspect`);

  for (const filePath of allFiles) {
    const content = fs.readFileSync(filePath, 'utf8');
    assert.doesNotMatch(
      content,
      /from\s+['"][^'"]*mock-dashboard['"]/i,
      `File ${filePath} must not import mock-dashboard`
    );
    assert.doesNotMatch(
      content,
      /MockAdminDataProvider/g,
      `File ${filePath} must not reference MockAdminDataProvider`
    );
    assert.doesNotMatch(
      content,
      /INITIAL_ORDERS|INITIAL_PRODUCTS|INITIAL_WALLET|INITIAL_CUSTOMERS|INITIAL_PAYMENTS|INITIAL_FULFILLMENT/g,
      `File ${filePath} must not import or use INITIAL_* mock fixtures`
    );
  }
});
