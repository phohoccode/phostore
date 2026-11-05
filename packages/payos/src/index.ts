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
    source: z.literal('MOCK_PROVIDER'),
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
  throw new Error('PAYOS_WRITE_NOT_CONFIGURED');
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
      checkoutUrl: `https://example.invalid/mock/${parsed.orderCode}`,
      qrCode: 'MOCK_NOT_A_PAYMENT_QR',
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
/** Compatibility adapter used when no live provider is configured. */
export class DisabledPayosAdapter implements PayosAdapter {
  readonly mode = 'disabled' as const;
  async createLink(_request: PaymentLinkRequest): Promise<never> {
    return assertLiveWritesDisabled();
  }
  async verifyWebhook(_payload: unknown): Promise<never> {
    throw new Error('PAYOS_WEBHOOK_NOT_CONFIGURED');
  }
  async reconcile(_orderCode: number): Promise<never> {
    throw new Error('PAYOS_READ_NOT_CONFIGURED');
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
