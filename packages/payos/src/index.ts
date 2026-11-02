import { z } from 'zod';
export * from './p04.js';
export type PaymentLinkRequest = {
  orderCode: number;
  amount: number;
  description: string;
  returnUrl: string;
  cancelUrl: string;
  expiredAt?: number;
};
export type PaymentLinkResponse = {
  orderCode: number;
  amount: number;
  paymentLinkId: string;
  status: string;
  checkoutUrl: string;
  qrCode: string;
  expiredAt?: number;
};
export interface PayosAdapter {
  readonly mode: 'mock' | 'disabled';
  createLink(request: PaymentLinkRequest): Promise<PaymentLinkResponse>;
  verifyWebhook(payload: unknown): Promise<unknown>;
  reconcile(orderCode: number): Promise<unknown>;
  cancel(orderCode: number): Promise<never>;
  refund(orderCode: number): Promise<never>;
}
const mockWebhookSchema = z
  .object({
    source: z.literal('P01_MOCK'),
    orderCode: z.number().int().positive(),
    amount: z.number().int().nonnegative(),
    status: z.literal('PAID'),
  })
  .strict();
const linkRequestSchema = z.object({
  orderCode: z.number().int().positive(),
  amount: z.number().int().positive(),
  description: z.string().min(1),
  returnUrl: z.string().url(),
  cancelUrl: z.string().url(),
  expiredAt: z.number().int().positive().optional(),
});
export function assertLiveWritesDisabled(): never {
  throw new Error('P01_PAYOS_LIVE_WRITES_DISABLED');
}
/** This mock never authenticates a real webhook and never communicates with payOS. */
export class MockPayosAdapter implements PayosAdapter {
  readonly mode = 'mock' as const;
  async createLink(request: PaymentLinkRequest): Promise<PaymentLinkResponse> {
    const parsed = linkRequestSchema.parse(request);
    return {
      orderCode: parsed.orderCode,
      amount: parsed.amount,
      paymentLinkId: `mock-${parsed.orderCode}`,
      status: 'PENDING',
      checkoutUrl: `https://example.invalid/p01/mock-${parsed.orderCode}`,
      qrCode: 'P01_MOCK_NOT_A_PAYMENT_QR',
      ...(parsed.expiredAt ? { expiredAt: parsed.expiredAt } : {}),
    };
  }
  async verifyWebhook(payload: unknown): Promise<unknown> {
    return { mock: true, ...mockWebhookSchema.parse(payload) };
  }
  async reconcile(orderCode: number): Promise<unknown> {
    return { mock: true, orderCode, status: 'PENDING' };
  }
  async cancel(_orderCode: number): Promise<never> {
    return assertLiveWritesDisabled();
  }
  async refund(_orderCode: number): Promise<never> {
    return assertLiveWritesDisabled();
  }
}
/** Live operations are a deliberately closed boundary until P04. */
export class DisabledPayosAdapter implements PayosAdapter {
  readonly mode = 'disabled' as const;
  async createLink(_request: PaymentLinkRequest): Promise<never> {
    return assertLiveWritesDisabled();
  }
  async verifyWebhook(_payload: unknown): Promise<never> {
    throw new Error('P01_PAYOS_WEBHOOK_PROCESSING_DISABLED');
  }
  async reconcile(_orderCode: number): Promise<never> {
    throw new Error('P01_PAYOS_LIVE_READS_NOT_IMPLEMENTED');
  }
  async cancel(_orderCode: number): Promise<never> {
    return assertLiveWritesDisabled();
  }
  async refund(_orderCode: number): Promise<never> {
    return assertLiveWritesDisabled();
  }
}
export function createPayosAdapter(): PayosAdapter {
  return new DisabledPayosAdapter();
}
