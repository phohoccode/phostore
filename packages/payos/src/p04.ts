import { PayOS } from '@payos/node';
import { createHash } from 'node:crypto';
import { z } from 'zod';

export const PLATFORM_POLICY = 'PLATFORM_COMPLIANCE_BLOCKED' as const;
export type PayosFact = {
  orderCode: number;
  linkId: string;
  reference: string;
  amount: number;
  currency: string;
  status: 'PAID' | 'PENDING' | 'EXPIRED' | 'CANCELED' | 'PAYMENT_REVIEW';
  eventKey: string;
};
export interface QrPayosPort {
  readonly mode: 'TEST';
  create(input: CreateQrRequest): Promise<{
    orderCode: number;
    amount: number;
    paymentLinkId: string;
    qrCode: string;
    checkoutUrl: string;
  }>;
  get(orderCode: number): Promise<PayosFact>;
  cancel(orderCode: number): Promise<PayosFact>;
  verify(body: unknown): Promise<PayosFact>;
}
export type CreateQrRequest = {
  orderCode: number;
  amount: number;
  description: string;
  returnUrl: string;
  cancelUrl: string;
  expiredAt: number;
};
const integer = z.number().int().safe().positive();
const url = z
  .string()
  .url()
  .refine((v) => {
    const u = new URL(v);
    return (
      u.protocol === 'https:' && !u.username && !u.password && u.hostname === 'example.invalid'
    );
  });
const request = z
  .object({
    orderCode: integer,
    amount: integer,
    description: z.string().min(1).max(25),
    returnUrl: url,
    cancelUrl: url,
    expiredAt: integer,
  })
  .strict();
const link = z.object({
  orderCode: integer,
  amount: integer,
  currency: z.literal('VND'),
  paymentLinkId: z.string().min(1).max(128),
  qrCode: z.string().min(1).max(2048).startsWith('TEST_ONLY|'),
  checkoutUrl: url,
});
const webhook = z.object({
  code: z.string().max(10),
  desc: z.string().max(1000),
  success: z.boolean(),
  signature: z.string().regex(/^[a-f0-9]{64}$/),
  data: z
    .object({
      orderCode: integer,
      amount: z.number().int().safe().nonnegative(),
      description: z.string().max(1000),
      accountNumber: z.string().max(100),
      reference: z.string().min(1).max(128),
      transactionDateTime: z.string().max(64),
      currency: z.string().max(10),
      paymentLinkId: z.string().min(1).max(128),
      code: z.string().max(10),
      desc: z.string().max(1000),
    })
    .passthrough(),
});
const digest = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const remoteLink = z.object({
  id: z.string().min(1).max(128),
  orderCode: integer,
  amount: integer,
  amountPaid: z.number().int().safe().nonnegative(),
  amountRemaining: z.number().int().safe().nonnegative(),
  status: z.enum(['PENDING', 'CANCELLED', 'UNDERPAID', 'PAID', 'EXPIRED', 'PROCESSING', 'FAILED']),
  transactions: z
    .array(
      z.object({
        reference: z.string().min(1).max(128),
        amount: z.number().int().safe().nonnegative(),
      }),
    )
    .max(1000),
});
function fact(
  data: {
    orderCode: number;
    amount: number;
    currency: string;
    paymentLinkId: string;
    reference: string;
  },
  status: PayosFact['status'],
): PayosFact {
  return {
    orderCode: data.orderCode,
    amount: data.amount,
    currency: data.currency,
    linkId: data.paymentLinkId,
    reference: data.reference,
    status,
    eventKey: digest([
      data.orderCode,
      data.paymentLinkId,
      data.reference,
      data.amount,
      data.currency,
      status,
    ]),
  };
}
/** All SDK requests go to an explicitly injected test transport. No production fetch exists here. */
export function testSdk(fetchImpl: typeof fetch, checksumKey = 'p04-test-checksum-not-a-secret') {
  return new PayOS({
    clientId: 'P04_TEST',
    apiKey: 'P04_TEST',
    checksumKey,
    baseURL: 'https://example.invalid',
    fetch: fetchImpl,
    maxRetries: 0,
    timeout: 3000,
    logLevel: 'off',
  });
}
export class SdkQrTestAdapter implements QrPayosPort {
  readonly mode = 'TEST' as const;
  constructor(
    private readonly sdk: PayOS,
    private readonly gate: { testMode: boolean; liveEnabled: boolean },
  ) {
    if (!gate.testMode || gate.liveEnabled || sdk.baseURL !== 'https://example.invalid')
      throw new Error(PLATFORM_POLICY);
  }
  async create(input: CreateQrRequest) {
    const req = request.parse(input);
    const result = link.parse(
      await this.sdk.paymentRequests.create(req, { maxRetries: 0, timeout: 3000 }),
    );
    if (result.orderCode !== req.orderCode || result.amount !== req.amount)
      throw new Error('PAYOS_RESPONSE_MISMATCH');
    return result;
  }
  async get(orderCode: number): Promise<PayosFact> {
    integer.parse(orderCode);
    const r = remoteLink.parse(
      await this.sdk.paymentRequests.get(orderCode, { maxRetries: 0, timeout: 3000 }),
    );
    if (r.orderCode !== orderCode) throw new Error('PAYOS_STATUS_INVALID');
    const status =
      r.status === 'PAID'
        ? r.transactions.length === 1 && r.transactions[0]!.amount === r.amountPaid
          ? 'PAID'
          : 'PAYMENT_REVIEW'
        : r.status === 'CANCELLED'
          ? 'CANCELED'
          : r.status === 'EXPIRED'
            ? 'EXPIRED'
            : r.status === 'PENDING'
              ? 'PENDING'
              : 'PAYMENT_REVIEW';
    return fact(
      {
        orderCode: r.orderCode,
        amount: r.amountPaid,
        currency: 'VND',
        paymentLinkId: r.id,
        reference:
          r.transactions.length === 1
            ? r.transactions[0]!.reference
            : `status:${r.id}:${r.amountPaid}`,
      },
      status,
    );
  }
  async cancel(orderCode: number): Promise<PayosFact> {
    integer.parse(orderCode);
    const r = await this.sdk.paymentRequests.cancel(orderCode, 'P04 TEST', {
      maxRetries: 0,
      timeout: 3000,
    });
    if (r.orderCode !== orderCode) throw new Error('PAYOS_STATUS_INVALID');
    return this.get(orderCode);
  }
  async verify(body: unknown): Promise<PayosFact> {
    const parsed = webhook.parse(body);
    const data = await this.sdk.webhooks.verify(parsed);
    return fact(data, data.code === '00' ? 'PAID' : 'PAYMENT_REVIEW');
  }
}
/** Explicit synthetic provider. Never selected as fallback after a live integration failure. */
export class SyntheticQrProvider implements QrPayosPort {
  readonly mode = 'TEST' as const;
  private readonly links = new Map<
    number,
    { amount: number; id: string; state: PayosFact['status'] }
  >();
  async create(input: CreateQrRequest) {
    request.parse(input);
    if (this.links.has(input.orderCode)) throw new Error('DUPLICATE_TEST_CREATE');
    const id = `test-${input.orderCode}`;
    this.links.set(input.orderCode, { amount: input.amount, id, state: 'PENDING' });
    return {
      orderCode: input.orderCode,
      amount: input.amount,
      paymentLinkId: id,
      qrCode: `TEST_ONLY|NOT_A_BANK_PAYMENT|${input.orderCode}|${input.amount}`,
      checkoutUrl: `https://example.invalid/test/${input.orderCode}`,
    };
  }
  async get(orderCode: number) {
    const v = this.links.get(orderCode);
    return fact(
      {
        orderCode,
        amount: v?.state === 'PAID' ? v.amount : 0,
        currency: 'VND',
        paymentLinkId: v?.id ?? `test-${orderCode}`,
        reference: `test-tx-${orderCode}`,
      },
      v?.state ?? 'PAYMENT_REVIEW',
    );
  }
  async cancel(orderCode: number) {
    const v = this.links.get(orderCode);
    if (v && v.state === 'PENDING') v.state = 'CANCELED';
    return this.get(orderCode);
  }
  async verify(_body: unknown): Promise<PayosFact> {
    throw new Error('SYNTHETIC_PROVIDER_CANNOT_VERIFY_WEBHOOK');
  }
}
