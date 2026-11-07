import { describe, it, expect, vi } from 'vitest';
import {
  LiveCatalogSource,
  parseProducts,
  parseProduct,
  parseCategories,
  parseBalance,
  SumistoreClient,
} from './index.js';
import { fixtureProduct, fixturePage, fixtureCategories, fixtureBalance } from './fixtures.js';
describe('observed Partner v1 schemas', () => {
  it('accepts numeric zero and rejects wrong balance codes, unsupported currency and unsafe money', () => {
    expect(parseBalance({ ...fixtureBalance, data: { balance: 0, currency: 'VND' } })).toBe(0);
    for (const balance of [null, undefined, '0', -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])
      expect(() => parseBalance({ ...fixtureBalance, data: { balance, currency: 'VND' } })).toThrow();
    expect(() => parseBalance({ ...fixtureBalance, code: 'OTHER' })).toThrow();
    expect(() => parseBalance({ ...fixtureBalance, data: { balance: 0, currency: 'USD' } })).toThrow();
  });
  it('paces concurrent GET starts and honors bounded numeric Retry-After', async () => {
    vi.useFakeTimers();
    try {
      const starts: number[] = [];
      const transport = vi.fn(async () => {
        starts.push(Date.now());
        return starts.length === 1
          ? new Response('retry', { status: 429, headers: { 'retry-after': '2' } })
          : Response.json(fixtureCategories);
      });
      const client = new SumistoreClient({
        liveReadOnly: true,
        apiKey: 'synthetic',
        maxRetries: 1,
        minIntervalMs: 100,
        fetchImpl: transport,
      });
      const result = client.categories();
      await vi.advanceTimersByTimeAsync(1999);
      expect(starts).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1001);
      await result;
      expect(starts[1]! - starts[0]!).toBeGreaterThanOrEqual(2000);
      const parallelStarts: number[] = [];
      const paced = new SumistoreClient({
        liveReadOnly: true,
        apiKey: 'synthetic',
        minIntervalMs: 100,
        fetchImpl: async () => {
          parallelStarts.push(Date.now());
          return Response.json(fixtureCategories);
        },
      });
      const requests = Promise.all([paced.categories(), paced.categories()]);
      await vi.advanceTimersByTimeAsync(200);
      await requests;
      expect(parallelStarts[1]! - parallelStarts[0]!).toBeGreaterThanOrEqual(100);
    } finally {
      vi.useRealTimers();
    }
  });
  it('normalizes products, detail, categories and wallet while stripping private fields', () => {
    expect(parseProducts(fixturePage()).products[0]).toMatchObject({
      externalId: 'p_synthetic',
      costVnd: 10000,
      stockCount: 5,
      categoryId: '42',
    });
    expect(
      parseProduct({ success: true, code: 'OK', data: { ...fixtureProduct, description: 'Mô tả' } })
        .description,
    ).toBe('Mô tả');
    expect(parseCategories(fixtureCategories)).toEqual([
      { externalId: '42', name: 'Danh mục kiểm thử' },
    ]);
    expect(parseBalance(fixtureBalance)).toBe(5000);
  });
  it('distinguishes zero stock from nullable or absent stock and rejects malformed stock', () => {
    for (const stock of [null, undefined])
      expect(
        parseProducts(fixturePage([{ ...fixtureProduct, stock }])).products[0]?.stockStatus,
      ).toBe('UNKNOWN');
    expect(
      parseProducts(fixturePage([{ ...fixtureProduct, stock: 0 }])).products[0]?.stockStatus,
    ).toBe('OUT_OF_STOCK');
    for (const stock of [-1, 'yes', true, 1.5])
      expect(() => parseProducts(fixturePage([{ ...fixtureProduct, stock }]))).toThrow(
        'invalid_schema',
      );
  });
  it('rejects invalid price/currency, missing identity, duplicate IDs and unsuccessful envelopes', () => {
    for (const price of [-1, 1.5, '100', Number.MAX_SAFE_INTEGER + 1])
      expect(() => parseProducts(fixturePage([{ ...fixtureProduct, price }]))).toThrow();
    expect(() => parseProducts(fixturePage([{ ...fixtureProduct, currency: 'USD' }]))).toThrow();
    expect(() =>
      parseProducts(fixturePage([{ ...fixtureProduct, product_id: undefined }])),
    ).toThrow();
    expect(() => parseProducts(fixturePage([fixtureProduct, fixtureProduct]))).toThrow(
      'invalid_pagination',
    );
    expect(() => parseProducts({ ...fixturePage(), success: false })).toThrow();
    expect(parseProducts(fixturePage([], 1, 0)).products).toEqual([]);
  });
  it('live normalized adapter calls all GET endpoints, preserves filters and validates detail identity', async () => {
    const transport = vi.fn(async (input: string | URL, init?: RequestInit) => {
      expect(init?.method).toBe('GET');
      const url = new URL(input);
      if (url.pathname.endsWith('/categories')) return Response.json(fixtureCategories);
      if (url.pathname.endsWith('/balance')) return Response.json(fixtureBalance);
      if (url.pathname.endsWith('/p_synthetic'))
        return Response.json({ success: true, code: 'OK', data: fixtureProduct });
      expect(url.searchParams.get('category_id')).toBe('42');
      expect(url.searchParams.get('in_stock_only')).toBe('1');
      expect(url.searchParams.get('search')).toBe('a & b');
      return Response.json(fixturePage());
    });
    const source = new LiveCatalogSource(
      new SumistoreClient({
        liveReadOnly: true,
        apiKey: 'synthetic',
        minIntervalMs: 0,
        fetchImpl: transport,
      }),
    );
    expect(
      (
        await source.products({
          page: 1,
          limit: 2,
          categoryId: '42',
          inStockOnly: true,
          search: 'a & b',
        })
      ).products,
    ).toHaveLength(1);
    await source.categories();
    await source.balance();
    await source.product('p_synthetic');
    expect(transport).toHaveBeenCalledTimes(4);
  });
  it('does not retry 401/403 or schema errors; retries only bounded GET failures', async () => {
    for (const status of [401, 403, 429, 500, 503]) {
      const transport = vi.fn(async () => new Response('PRIVATE', { status }));
      const client = new SumistoreClient({
        liveReadOnly: true,
        apiKey: 'synthetic',
        minIntervalMs: 0,
        maxRetries: 1,
        fetchImpl: transport,
      });
      await expect(client.products()).rejects.not.toThrow(/PRIVATE/);
      expect(transport).toHaveBeenCalledTimes(status === 401 || status === 403 ? 1 : 2);
    }
    const transport = vi.fn(async () => Response.json({ success: false }));
    const source = new LiveCatalogSource(
      new SumistoreClient({
        liveReadOnly: true,
        apiKey: 'synthetic',
        minIntervalMs: 0,
        maxRetries: 2,
        fetchImpl: transport,
      }),
    );
    await expect(source.products({})).rejects.toThrow('invalid_schema');
    expect(transport).toHaveBeenCalledTimes(1);
  });
  it('timeouts and aborts safely without retrying an externally aborted operation', async () => {
    const transport = vi.fn(
      (_input: string | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            'abort',
            () => reject(new DOMException('private', 'AbortError')),
            { once: true },
          );
        }),
    );
    const client = new SumistoreClient({
      liveReadOnly: true,
      apiKey: 'synthetic',
      timeoutMs: 5,
      minIntervalMs: 0,
      fetchImpl: transport,
    });
    await expect(client.products()).rejects.toMatchObject({ code: 'timeout' });
    const controller = new AbortController();
    controller.abort();
    await expect(client.categories(controller.signal)).rejects.toThrow();
    expect(transport).toHaveBeenCalledTimes(1);
  });
});
