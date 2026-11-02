import { describe, it, expect, vi } from 'vitest';
import { createPayosAdapter, MockPayosAdapter } from './index.js';
const request = {
  orderCode: 1,
  amount: 1000,
  description: 'synthetic',
  returnUrl: 'https://example.invalid/return',
  cancelUrl: 'https://example.invalid/cancel',
};
describe('P01 payOS boundary', () => {
  it('has zero outbound POST/network for mock links and webhook checks', async () => {
    const outbound = vi.fn(() => {
      throw new Error('network forbidden');
    });
    vi.stubGlobal('fetch', outbound);
    try {
      const adapter = new MockPayosAdapter();
      const link = await adapter.createLink(request);
      expect(link.qrCode).toBe('P01_MOCK_NOT_A_PAYMENT_QR');
      expect(
        await adapter.verifyWebhook({
          source: 'P01_MOCK',
          orderCode: 1,
          amount: 1000,
          status: 'PAID',
        }),
      ).toMatchObject({ mock: true });
      await adapter.reconcile(1);
      await expect(adapter.cancel(1)).rejects.toThrow('P01_PAYOS_LIVE_WRITES_DISABLED');
      await expect(adapter.refund(1)).rejects.toThrow('P01_PAYOS_LIVE_WRITES_DISABLED');
      expect(outbound).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('never verifies real/signed webhooks with a fake mock signature', async () => {
    await expect(
      new MockPayosAdapter().verifyWebhook({ code: '00', success: true, signature: 'fake' }),
    ).rejects.toThrow();
  });
  it('unconditionally rejects every live write without a transport', async () => {
    const outbound = vi.fn();
    vi.stubGlobal('fetch', outbound);
    try {
      const adapter = createPayosAdapter();
      expect(adapter.mode).toBe('disabled');
      await expect(adapter.createLink(request)).rejects.toThrow('P01_PAYOS_LIVE_WRITES_DISABLED');
      await expect(adapter.cancel(1)).rejects.toThrow('P01_PAYOS_LIVE_WRITES_DISABLED');
      await expect(adapter.refund(1)).rejects.toThrow('P01_PAYOS_LIVE_WRITES_DISABLED');
      expect(outbound).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
