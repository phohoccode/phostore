import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import type { PaymentPage } from '@sumistore/contracts';
import { usePaymentsData } from './use-payments-data';
import { createQueryKey, paymentsQueryCache } from './query-cache';

test('cached mount loads metadata; filter changes abort and fence late responses; refresh bypasses cache', async () => {
  paymentsQueryCache.clear();
  const key = (search: string) =>
    createQueryKey('payments', {
      tab: 'all',
      status: undefined,
      channel: 'WEBSITE',
      search,
      page: 1,
      limit: 15,
    });
  paymentsQueryCache.set(key('a'), [], 10);
  const reads: Array<{ signal?: AbortSignal; resolve: (page: PaymentPage) => void }> = [];
  const badges: number[] = [];
  let summaryReads = 0;
  let value!: ReturnType<typeof usePaymentsData>;
  const options: Parameters<typeof usePaymentsData>[0] = {
    activeTab: 'all',
    statusFilter: 'ALL',
    channelFilter: 'WEBSITE',
    search: 'a',
    page: 1,
    pageSize: 15,
    handleAuthError: () => false,
    updateBadges: (patch) => {
      badges.push(patch.paymentReviewCount ?? 0);
    },
    dataProvider: {
      getPayments: async (query, request) => {
        assert.equal(query?.channel, 'WEBSITE');
        return new Promise<PaymentPage>((resolve) =>
          reads.push({ signal: request?.signal, resolve }),
        );
      },
      getPaymentReconciliation: async () => {
        throw new Error('Unexpected reconciliation');
      },
      getPaymentSummary: async () => {
        summaryReads++;
        return {
          currency: 'VND',
          mode: 'TEST',
          totalCount: 10,
          paidCount: 0,
          paidAmountVnd: 0,
          pendingCount: 10,
          pendingAmountVnd: 100,
          expiredCount: 0,
          canceledCount: 0,
          failedCount: 0,
          reviewCount: 2,
        };
      },
      getPaymentHealth: async () => ({
        mode: 'TEST',
        policy: 'NONE',
        liveEnabled: false,
        pendingInbox: 2,
        lastEventAt: null,
      }),
    },
  };
  function Harness({ search }: { search: string }) {
    value = usePaymentsData({ ...options, search });
    return null;
  }
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(React.createElement(Harness, { search: 'a' }));
  });
  try {
    assert.equal(value.totalCount, 10);
    assert.equal(summaryReads, 1);
    await act(async () => {
      renderer.update(React.createElement(Harness, { search: 'b' }));
    });
    assert.equal(value.hasResolvedQuery, false);
    assert.equal(reads[0].signal?.aborted, true);
    await act(async () => {
      reads[1].resolve({ items: [], page: 1, limit: 15, total: 20 });
    });
    await act(async () => {
      reads[0].resolve({ items: [], page: 1, limit: 15, total: 999 });
    });
    assert.equal(value.totalCount, 20);
    assert.equal(value.hasResolvedQuery, true);
    assert.equal(value.healthMode, 'TEST');
    assert.equal(value.summary?.reviewCount, 2);
    assert.deepEqual(badges, [2]);
    assert.equal(paymentsQueryCache.get(key('a'))?.total, 10);
    await act(async () => {
      await value.fetchPayments();
    });
    assert.equal(reads.length, 2);
    let refresh!: Promise<void>;
    act(() => {
      refresh = value.fetchPayments(undefined, { forceRefresh: true });
    });
    assert.equal(reads.length, 3);
    await act(async () => {
      reads[2].resolve({ items: [], page: 1, limit: 15, total: 21 });
      await refresh;
    });
    assert.equal(value.totalCount, 21);
    assert.equal(value.isFetching, false);
  } finally {
    act(() => renderer.unmount());
    paymentsQueryCache.clear();
  }
});
