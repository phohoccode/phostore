import { createHash, createHmac, randomUUID } from 'node:crypto';
import type {
  PartnerPurchaseProvider,
  PurchaseInput,
  PurchaseResult,
} from '../core/supplier.contracts.js';
import { safeCredential, safeEntitlement } from '../purchase.js';
import { NghienaiClient, NghienaiError } from './nghienai.client.js';
import { nghienaiId, nghienaiOrderCode, nghienaiOrderSchema } from './nghienai.schema.js';

export function nghienaiPurchaseInputFingerprint(input: PurchaseInput, key?: string): string {
  const payload = {
    product_id: input.productId,
    quantity: input.quantity,
    ...(input.customerEmail === undefined ? {} : { customer_email: input.customerEmail }),
    ...(input.customerAccounts === undefined
      ? {}
      : { customer_accounts: [...input.customerAccounts] }),
  };
  return (key ? createHmac('sha256', Buffer.from(key, 'base64')) : createHash('sha256'))
    .update(JSON.stringify(payload))
    .digest('hex');
}

export class NghienaiPurchaseProvider implements PartnerPurchaseProvider {
  readonly mode = 'LIVE' as const;

  constructor(
    readonly client: NghienaiClient,
    private readonly options: {
      enabled: boolean;
      authorize?: () => Promise<boolean>;
      secret?: string;
    } = { enabled: false },
  ) {}

  async purchase(input: PurchaseInput): Promise<PurchaseResult> {
    if (!this.options.enabled || (this.options.authorize && !(await this.options.authorize())))
      return { kind: 'DEFINITIVE_FAILURE', httpStatus: null, reason: 'NGHIENAI_PURCHASE_DISABLED' };
    if (
      !/^[1-9][0-9]*$/.test(input.productId) ||
      !nghienaiId.safeParse(Number(input.productId)).success ||
      !Number.isSafeInteger(input.quantity) ||
      input.quantity < 1 ||
      input.quantity > 1000 ||
      !Number.isSafeInteger(input.unitCostVnd) ||
      input.unitCostVnd <= 0 ||
      !Number.isSafeInteger(input.unitCostVnd * input.quantity)
    )
      return { kind: 'DEFINITIVE_FAILURE', httpStatus: null, reason: 'NGHIENAI_INVALID_INPUT' };

    const idempotencyKey =
      input.idempotencyKey && /^[A-Za-z0-9._:-]{6,128}$/.test(input.idempotencyKey)
        ? input.idempotencyKey
        : `nai_${randomUUID().replaceAll('-', '')}`;

    const type = (input.productType || 'account').trim().toLowerCase();
    if (!['account', 'slot', 'upgrade_account'].includes(type))
      return { kind: 'DEFINITIVE_FAILURE', httpStatus: null, reason: 'NGHIENAI_UNSUPPORTED_TYPE' };

    if (type === 'slot' && !input.customerEmail)
      return { kind: 'DEFINITIVE_FAILURE', httpStatus: null, reason: 'NGHIENAI_EMAIL_REQUIRED' };
    if (
      type === 'upgrade_account' &&
      (!input.customerAccounts?.length || input.customerAccounts.length !== 1)
    )
      return {
        kind: 'DEFINITIVE_FAILURE',
        httpStatus: null,
        reason: 'NGHIENAI_CUSTOMER_ACCOUNT_REQUIRED',
      };

    const payload: {
      product_id: number;
      quantity: number;
      customer_email?: string;
      customer_account?: string;
    } = {
      product_id: Number(input.productId),
      quantity: input.quantity,
      ...(input.customerEmail ? { customer_email: input.customerEmail } : {}),
      ...(input.customerAccounts?.length ? { customer_account: input.customerAccounts[0] } : {}),
    };

    try {
      let status = 0;
      const body = await this.client.createOrder(
        payload,
        idempotencyKey,
        undefined,
        (code) => {
          status = code;
        },
      );
      return this.normalizeEvidence(input, status || 201, body.data);
    } catch (error) {
      const code = error instanceof NghienaiError ? error.code : 'NETWORK';
      const status = error instanceof NghienaiError ? error.httpStatus : null;
      const supplierOrderCode = error instanceof NghienaiError ? error.supplierOrderCode : undefined;
      const definite =
        [
          'INVALID_API_KEY',
          'UNAUTHORIZED',
          'FORBIDDEN',
          'PRODUCT_NOT_FOUND',
          'INSUFFICIENT_BALANCE',
          'OUT_OF_STOCK',
          'BAD_REQUEST',
        ].includes(code) &&
        status !== null &&
        [400, 401, 402, 403, 404, 409].includes(status);
      return {
        kind: definite && !supplierOrderCode ? 'DEFINITIVE_FAILURE' : 'AMBIGUOUS',
        httpStatus: status,
        reason: `NGHIENAI_${code}`,
        ...(supplierOrderCode ? { supplierOrderCode } : {}),
      };
    }
  }

  normalizeEvidence(input: PurchaseInput, status: number, body: unknown): PurchaseResult {
    const raw =
      typeof body === 'object' && body !== null && 'data' in body
        ? (body as { data: unknown }).data
        : body;
    const parsed = nghienaiOrderSchema.safeParse(raw);
    const identity = nghienaiOrderCode.safeParse(
      typeof raw === 'object' && raw !== null && 'order_code' in raw
        ? (raw as { order_code: unknown }).order_code
        : undefined,
    );
    const supplierOrderCode = identity.success ? identity.data : undefined;
    const evidence = parsed.success
      ? (JSON.parse(
          JSON.stringify(parsed.data, (_key, value: unknown) =>
            typeof value === 'string' && this.options.secret
              ? value.replaceAll(this.options.secret, '[REDACTED]')
              : value,
          ),
        ) as unknown)
      : supplierOrderCode
        ? { order_code: supplierOrderCode }
        : undefined;

    const unclear = (reason: string): PurchaseResult => ({
      kind: 'AMBIGUOUS',
      httpStatus: status,
      reason: `NGHIENAI_${reason}`,
      ...(supplierOrderCode ? { supplierOrderCode } : {}),
      ...(evidence === undefined ? {} : { evidence }),
    });

    if (!parsed.success || (status !== 200 && status !== 201)) return unclear('INVALID_SCHEMA');
    const order = parsed.data;
    if (String(order.product_id) !== input.productId) return unclear('PRODUCT_MISMATCH');
    if (order.quantity !== input.quantity) return unclear('QUANTITY_MISMATCH');
    if (order.currency !== 'VND' || order.total_price !== input.unitCostVnd * input.quantity)
      return unclear('AMOUNT_MISMATCH');
    if (order.input_mode === 'otp_rental') return unclear('UNSUPPORTED_INPUT_MODE');

    if (order.status === 'processing') {
      return {
        kind: 'PENDING',
        supplierPayment: 'processing',
        httpStatus: status,
        supplierOrderCode: order.order_code,
        reason: 'NGHIENAI_PROCESSING',
        evidence,
      };
    }
    if (order.status === 'failed' || order.status === 'refunded') {
      return {
        kind: 'DEFINITIVE_FAILURE',
        httpStatus: status,
        supplierOrderCode: order.order_code,
        reason: order.error_code
          ? `NGHIENAI_${order.error_code}`
          : `NGHIENAI_${order.status.toUpperCase()}`,
        evidence,
      };
    }
    if (order.status !== 'delivered') return unclear('UNKNOWN_STATUS');

    try {
      if (order.input_mode === 'instant') {
        if (order.accounts.length !== input.quantity) return unclear('DELIVERY_INVALID');
        const items = order.accounts.map((item) => {
          if (!item.trim() || (this.options.secret && item.includes(this.options.secret)))
            throw new Error('DELIVERY_INVALID');
          return safeEntitlement(item);
        });
        if (new Set(items).size !== items.length) return unclear('DUPLICATE_ENTITLEMENT');
        return {
          kind: 'CONFIRMED',
          httpStatus: status,
          supplierOrderCode: order.order_code,
          items,
        };
      }

      // Async email/username upgrade orders succeed without raw credentials in accounts[].
      const instructions = order.instructions?.trim();
      const rawItems = order.accounts.length
        ? order.accounts
        : [
            safeCredential(
              `Đã hoàn tất nâng cấp (${order.order_code})${
                order.customer_input ? ` • ${order.customer_input}` : ''
              }${instructions ? ` — ${instructions}` : ''}`,
            ),
          ];
      const items = rawItems.map((item) => {
        if (!item.trim() || (this.options.secret && item.includes(this.options.secret)))
          throw new Error('DELIVERY_INVALID');
        return safeEntitlement(item);
      });
      return {
        kind: 'CONFIRMED',
        httpStatus: status,
        supplierOrderCode: order.order_code,
        items,
      };
    } catch {
      return unclear('DELIVERY_INVALID');
    }
  }

  async findHistoricalPurchase() {
    return { kind: 'NOT_SUPPORTED' as const };
  }

  async lookupOrder(input: PurchaseInput, supplierOrderCode: string): Promise<PurchaseResult> {
    if (!nghienaiOrderCode.safeParse(supplierOrderCode).success)
      return { kind: 'AMBIGUOUS', httpStatus: null, reason: 'NGHIENAI_REFERENCE_INVALID' };
    const order = await this.client.getOrder(supplierOrderCode);
    return this.normalizeEvidence(input, 200, order);
  }
}
