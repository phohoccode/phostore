import assert from 'node:assert/strict';
import test from 'node:test';
import { PaymentError } from './payment-shared.js';
import { debitWalletForOrder } from './wallet.js';

function clientWithBalance(balance: number) {
  const calls: string[] = [];
  return {
    calls,
    async query(sql: string) {
      calls.push(sql);
      if (sql.startsWith('SELECT available_balance_vnd'))
        return { rows: [{ available_balance_vnd: balance }] };
      if (sql.includes('RETURNING id')) return { rows: [{ id: 'ledger-1' }], rowCount: 1 };
      return { rows: [], rowCount: 1 };
    },
  };
}

test('wallet debit locks the wallet, appends one ledger entry and updates balance', async () => {
  const client = clientWithBalance(100_000);
  await debitWalletForOrder(
    client as never,
    '00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000002',
    40_000,
  );
  assert.equal(client.calls.filter((sql) => sql.includes('wallet_ledger_entries')).length, 1);
  assert.equal(client.calls.filter((sql) => sql.includes('UPDATE customer_wallets')).length, 1);
});

test('wallet debit rejects insufficient balance before writing a ledger entry', async () => {
  const client = clientWithBalance(10_000);
  await assert.rejects(
    debitWalletForOrder(
      client as never,
      '00000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000000002',
      40_000,
    ),
    (error: unknown) => error instanceof PaymentError && error.code === 'INSUFFICIENT_BALANCE',
  );
  assert.equal(client.calls.filter((sql) => sql.includes('wallet_ledger_entries')).length, 0);
});

test('repeated wallet debit operation is idempotent at the ledger boundary', async () => {
  let inserted = true;
  let updates = 0;
  const client = {
    async query(sql: string) {
      if (sql.startsWith('SELECT available_balance_vnd'))
        return { rows: [{ available_balance_vnd: 100_000 }] };
      if (sql.includes('RETURNING id')) {
        if (!inserted) return { rows: [], rowCount: 0 };
        inserted = false;
        return { rows: [{ id: 'ledger-1' }], rowCount: 1 };
      }
      if (sql.includes('UPDATE customer_wallets')) updates += 1;
      return { rows: [], rowCount: 1 };
    },
  };
  await debitWalletForOrder(
    client as never,
    '00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000002',
    40_000,
  );
  await debitWalletForOrder(
    client as never,
    '00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000002',
    40_000,
  );
  assert.equal(updates, 1);
});
