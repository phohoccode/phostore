import { describe, expect, it } from 'vitest';
import { SupplierAvailabilityService } from './availability.js';

describe('SupplierAvailabilityService', () => {
  it('distinguishes zero, insufficient, available and unknown without over-interpreting', async () => {
    let calls = 0;
    const source = {
      product: async (id: string) => {
        calls++;
        return {
          externalId: id,
          title: 'x',
          description: null,
          categoryId: null,
          categoryName: null,
          costVnd: 10,
          stockCount: id === 'zero' ? 0 : id === 'two' ? 2 : null,
          stockStatus: 'UNKNOWN' as const,
          active: true,
        };
      },
    };
    const service = new SupplierAvailabilityService(source, 1000);
    expect((await service.check('zero', 1)).status).toBe('OUT_OF_STOCK');
    expect((await service.check('two', 3)).status).toBe('INSUFFICIENT_QTY');
    expect((await service.check('two', 1)).status).toBe('AVAILABLE');
    expect((await service.check('unknown', 1)).status).toBe('UNKNOWN');
    expect(calls).toBe(3);
  });
  it('coalesces concurrent checks', async () => {
    let calls = 0;
    const source = {
      product: async (id: string) => {
        calls++;
        await new Promise((r) => setTimeout(r, 5));
        return {
          externalId: id,
          title: 'x',
          description: null,
          categoryId: null,
          categoryName: null,
          costVnd: 10,
          stockCount: 5,
          stockStatus: 'IN_STOCK' as const,
          active: true,
        };
      },
    };
    const service = new SupplierAvailabilityService(source);
    const result = await Promise.all([service.check('x', 1), service.check('x', 2)]);
    expect(result.map((r) => r.status)).toEqual(['AVAILABLE', 'AVAILABLE']);
    expect(calls).toBe(1);
  });
});
