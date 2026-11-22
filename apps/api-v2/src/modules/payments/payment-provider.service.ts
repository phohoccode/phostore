import { Inject, Injectable } from '@nestjs/common';
import { LiveQrPayosAdapter, liveSdk, type QrPayosPort } from '@sumistore/payos';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { PaymentV2Error } from '../../common/filters/http-errors.js';

type PaymentLinkInput = {
  orderCode: number;
  amount: number;
  description: string;
  expiresAt: Date;
};

@Injectable()
export class PaymentProviderService {
  private readonly provider: QrPayosPort | undefined;
  constructor(@Inject(API_V2_CONFIG) config: ApiV2Config) {
    if (!config.API_V2_PAYMENT_LIVE_ENABLED) return;
    if (!config.API_V2_PAYOS_CLIENT_ID || !config.API_V2_PAYOS_API_KEY || !config.API_V2_PAYMENT_WEBHOOK_SECRET)
      throw new Error('API_V2_CONFIG_INVALID');
    this.provider = new LiveQrPayosAdapter(
      liveSdk({
        clientId: config.API_V2_PAYOS_CLIENT_ID,
        apiKey: config.API_V2_PAYOS_API_KEY,
        checksumKey: config.API_V2_PAYMENT_WEBHOOK_SECRET,
        baseURL: 'https://api-merchant.payos.vn',
        timeoutMs: 3000,
        maxRetries: 0,
      }),
      { timeoutMs: 3000, maxRetries: 0 },
    );
  }
  get enabled() { return !!this.provider; }
  get merchant() { return this.provider?.merchantFingerprint; }
  async create(input: PaymentLinkInput) {
    if (!this.provider) throw new PaymentV2Error('PAYMENT_DISABLED');
    const link = await this.provider.create({
      orderCode: input.orderCode,
      amount: input.amount,
      description: input.description,
      returnUrl: 'https://sumistore.me/payment/success',
      cancelUrl: 'https://sumistore.me/payment/cancel',
      expiredAt: Math.floor(input.expiresAt.getTime() / 1000),
    });
    if (Buffer.byteLength(link.qrCode) > 2048 || link.checkoutUrl.length > 2048)
      throw new PaymentV2Error('PAYMENT_REVIEW_REQUIRED');
    return link;
  }
  lookup(orderCode: number) {
    if (!this.provider) throw new PaymentV2Error('PAYMENT_DISABLED');
    return this.provider.get(orderCode);
  }
  cancel(orderCode: number) {
    if (!this.provider) throw new PaymentV2Error('PAYMENT_DISABLED');
    return this.provider.cancel(orderCode);
  }
}
