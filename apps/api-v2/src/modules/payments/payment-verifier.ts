import { createHash } from 'node:crypto';
import { PayOS } from '@payos/node';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { PaymentV2Error } from '../../common/filters/http-errors.js';

const integer = z.number().int().safe();
const webhook = z
  .object({
    signature: z.string().regex(/^[a-f0-9]{64}$/),
    data: z
      .object({
        orderCode: integer.positive(),
        amount: integer.nonnegative(),
        currency: z.string().min(1).max(10),
        reference: z.string().min(1).max(128),
        paymentLinkId: z.string().min(1).max(128),
        description: z.string().max(1000),
        code: z.string().max(10),
        desc: z.string().max(1000),
        accountNumber: z.string().max(100),
        transactionDateTime: z.string().max(64),
      })
      .passthrough(),
  })
  .passthrough();
export const sha256 = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
export type VerifiedPaymentEvent = {
  eventKey: string;
  merchant: string;
  rawHash: string;
  orderCode: number;
  amount: number;
  currency: string;
  linkId: string;
  receiptHash: string;
  description: string | null;
  status: 'PAID' | 'PAYMENT_REVIEW';
};

@Injectable()
export class PaymentWebhookVerifier {
  readonly merchant: string;
  private readonly sdk: PayOS | undefined;
  constructor(@Inject(API_V2_CONFIG) private readonly config: ApiV2Config) {
    this.merchant = sha256(
      `payos-channel:v1:https://api-merchant.payos.vn:${config.API_V2_PAYOS_CLIENT_ID ?? ''}`,
    );
    if (!config.API_V2_PAYMENT_ENABLED) return;
    this.sdk = new PayOS({
      clientId: config.API_V2_PAYOS_CLIENT_ID!,
      apiKey: 'VERIFICATION_ONLY_NO_HTTP',
      checksumKey: config.API_V2_PAYMENT_WEBHOOK_SECRET!,
      baseURL: 'https://api-merchant.payos.vn',
      maxRetries: 0,
      timeout: 3000,
      logLevel: 'off',
      fetch: async () => {
        throw new Error('V2_PAYMENT_HTTP_DISABLED');
      },
    });
  }
  async verify(raw: Buffer | undefined): Promise<VerifiedPaymentEvent> {
    if (!this.config.API_V2_PAYMENT_ENABLED || !this.sdk)
      throw new PaymentV2Error('PAYMENT_DISABLED');
    if (!raw || !raw.length || raw.length > 65536) throw new BadRequestException();
    let value: unknown;
    try {
      value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
    } catch {
      throw new BadRequestException();
    }
    const parsed = webhook.safeParse(value);
    if (!parsed.success) throw new BadRequestException();
    // The SDK verifies every original data key, including extensions; envelope
    // code/success is unsigned and never decides the payment outcome.
    try {
      await this.sdk.webhooks.verify(value as Parameters<PayOS['webhooks']['verify']>[0]);
    } catch {
      throw new PaymentV2Error('WEBHOOK_INVALID_SIGNATURE');
    }
    const d = parsed.data.data,
      status = d.code === '00' ? 'PAID' : 'PAYMENT_REVIEW';
    return {
      eventKey: sha256(
        JSON.stringify([
          this.merchant,
          d.orderCode,
          d.paymentLinkId,
          d.reference,
          d.amount,
          d.currency,
          status,
        ]),
      ),
      merchant: this.merchant,
      rawHash: sha256(raw),
      orderCode: d.orderCode,
      amount: d.amount,
      currency: d.currency,
      linkId: d.paymentLinkId,
      receiptHash: sha256(JSON.stringify([this.merchant, d.reference])),
      description: /^(?:[A-Za-z0-9]{1,32} )?V2[A-F0-9]{16}$/.test(d.description)
        ? d.description
        : null,
      status,
    };
  }
}
