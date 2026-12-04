import { createHash, createHmac, randomUUID } from 'node:crypto';
import type {
  PartnerPurchaseProvider,
  PurchaseInput,
  PurchaseResult,
} from '../core/supplier.contracts.js';
import { safeCredential, safeEntitlement } from '../purchase.js';
import { normalizeEntitlementItem } from '../entitlement-codec.js';
import { LehaiClient, LehaiError } from './lehai.client.js';
import {
  lehaiBuyerPurchaseResponseSchema,
  lehaiChatGptBusinessOrderResponseSchema,
  lehaiIdempotencyKeySchema,
  lehaiOrderCodeSchema,
  lehaiProductIdSchema,
} from './lehai.schema.js';

const DEFINITE_PRE_DEBIT_CODES = new Set([
  'INVALID_API_KEY',
  'API_KEY_SCOPE_DENIED',
  'TELEGRAM_OWNER_REQUIRED',
  'CHANNEL_MEMBERSHIP_REQUIRED',
  'PRODUCT_NOT_FOUND',
  'PRODUCT_NOT_CHATGPT_BUSINESS',
  'CUSTOMER_EMAIL_REQUIRED',
  'INVALID_EMAILS',
  'INVALID_REQUEST',
  'IDEMPOTENCY_KEY_REQUIRED',
  'INVALID_IDEMPOTENCY_KEY',
  'INVALID_QUANTITY',
  'INSUFFICIENT_BALANCE',
  'INVENTORY_NOT_ENOUGH',
  'WALLET_FROZEN',
]);

export function lehaiPurchaseInputFingerprint(input: PurchaseInput, key?: string): string {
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

function isChatGptBusinessInput(input: PurchaseInput): boolean {
  return (
    input.purchaseRequirements?.customerAccountEmailFormat === true ||
    (input.productType === 'upgrade_account' && Boolean(input.customerAccounts?.length))
  );
}

export class LehaiPurchaseProvider implements PartnerPurchaseProvider {
  readonly mode = 'LIVE' as const;

  constructor(
    readonly client: LehaiClient,
    private readonly options: {
      enabled: boolean;
      authorize?: () => Promise<boolean>;
      secret?: string;
    } = { enabled: false },
  ) {}

  private redact(value: unknown): unknown {
    return JSON.parse(
      JSON.stringify(value ?? null, (_key, item: unknown) =>
        typeof item === 'string' && this.options.secret
          ? item.replaceAll(this.options.secret, '[REDACTED]')
          : item,
      ),
    ) as unknown;
  }

  async purchase(input: PurchaseInput): Promise<PurchaseResult> {
    if (!this.options.enabled || (this.options.authorize && !(await this.options.authorize())))
      return { kind: 'DEFINITIVE_FAILURE', httpStatus: null, reason: 'LEHAI_PURCHASE_DISABLED' };

    if (
      !lehaiProductIdSchema.safeParse(input.productId).success ||
      !Number.isSafeInteger(input.quantity) ||
      input.quantity < 1 ||
      input.quantity > 1000 ||
      !Number.isSafeInteger(input.unitCostVnd) ||
      input.unitCostVnd <= 0 ||
      !Number.isSafeInteger(input.unitCostVnd * input.quantity)
    )
      return { kind: 'DEFINITIVE_FAILURE', httpStatus: null, reason: 'LEHAI_INVALID_INPUT' };

    const idempotencyKey =
      input.idempotencyKey && lehaiIdempotencyKeySchema.safeParse(input.idempotencyKey).success
        ? input.idempotencyKey
        : `lh_${randomUUID().replaceAll('-', '')}`;

    const type = (input.productType || 'account').trim().toLowerCase();
    if (!['account', 'slot', 'upgrade_account'].includes(type))
      return { kind: 'DEFINITIVE_FAILURE', httpStatus: null, reason: 'LEHAI_UNSUPPORTED_TYPE' };

    if (input.purchaseRequirements?.slotMonths || input.slotMonths !== undefined)
      return {
        kind: 'DEFINITIVE_FAILURE',
        httpStatus: null,
        reason: 'LEHAI_SLOT_MONTHS_UNSUPPORTED',
      };

    if (isChatGptBusinessInput(input)) {
      const emails = input.customerAccounts?.map((item) => item.trim().toLowerCase()) ?? [];
      if (
        emails.length !== input.quantity ||
        new Set(emails).size !== emails.length ||
        emails.some((email) => email.length < 3 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      )
        return { kind: 'DEFINITIVE_FAILURE', httpStatus: null, reason: 'LEHAI_INVALID_EMAILS' };

      try {
        let status = 0;
        const body = await this.client.createChatGptBusinessOrder(
          {
            product_id: input.productId,
            emails,
            idempotency_key: idempotencyKey,
          },
          undefined,
          (code) => {
            status = code;
          },
        );
        return this.normalizeChatGptBusinessEvidence(input, status || 202, body);
      } catch (error) {
        return this.mapError(error);
      }
    }

    if ((type === 'slot' || input.purchaseRequirements?.customerEmail) && !input.customerEmail)
      return { kind: 'DEFINITIVE_FAILURE', httpStatus: null, reason: 'LEHAI_EMAIL_REQUIRED' };

    const customerEmail = input.customerEmail?.trim();
    if (customerEmail && (customerEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)))
      return { kind: 'DEFINITIVE_FAILURE', httpStatus: null, reason: 'LEHAI_INVALID_EMAIL' };

    try {
      let status = 0;
      const body = await this.client.createPurchase(
        {
          product_id: input.productId,
          quantity: input.quantity,
          idempotency_key: idempotencyKey,
          ...(customerEmail ? { customer_email: customerEmail } : {}),
        },
        undefined,
        (code) => {
          status = code;
        },
      );
      return this.normalizeInstantEvidence(input, status || 200, body);
    } catch (error) {
      return this.mapError(error);
    }
  }

  private mapError(error: unknown): PurchaseResult {
    const code = error instanceof LehaiError ? error.code : 'NETWORK';
    const status = error instanceof LehaiError ? error.httpStatus : null;
    const supplierOrderCode = error instanceof LehaiError ? error.supplierOrderCode : undefined;
    const definite =
      DEFINITE_PRE_DEBIT_CODES.has(code) &&
      status !== null &&
      [400, 401, 403, 409, 422, 423].includes(status);
    return {
      kind: definite && !supplierOrderCode ? 'DEFINITIVE_FAILURE' : 'AMBIGUOUS',
      httpStatus: status,
      reason: `LEHAI_${code}`,
      ...(supplierOrderCode ? { supplierOrderCode } : {}),
    };
  }

  normalizeEvidence(input: PurchaseInput, status: number, body: unknown): PurchaseResult {
    if (
      isChatGptBusinessInput(input) ||
      (typeof body === 'object' && body !== null && 'invitations' in body && 'terminal' in body)
    )
      return this.normalizeChatGptBusinessEvidence(input, status, body);
    return this.normalizeInstantEvidence(input, status, body);
  }

  private normalizeInstantEvidence(
    input: PurchaseInput,
    status: number,
    body: unknown,
  ): PurchaseResult {
    const parsed = lehaiBuyerPurchaseResponseSchema.safeParse(body);
    const identity =
      typeof body === 'object' && body !== null && 'orderCode' in body
        ? lehaiOrderCodeSchema.safeParse((body as { orderCode: unknown }).orderCode)
        : null;
    const supplierOrderCode = identity?.success ? identity.data : undefined;
    const evidence = parsed.success
      ? this.redact(parsed.data)
      : supplierOrderCode
        ? { orderCode: supplierOrderCode }
        : undefined;

    const unclear = (reason: string): PurchaseResult => ({
      kind: 'AMBIGUOUS',
      httpStatus: status,
      reason: `LEHAI_${reason}`,
      ...(supplierOrderCode ? { supplierOrderCode } : {}),
      ...(evidence === undefined ? {} : { evidence }),
    });

    if (!parsed.success || (status !== 200 && status !== 201)) return unclear('INVALID_SCHEMA');
    const order = parsed.data;
    if (order.walletCurrency !== 'VND') return unclear('CURRENCY_MISMATCH');
    if (order.quantity !== input.quantity) return unclear('QUANTITY_MISMATCH');
    if (order.bonusQuantity !== 0 || order.finalQuantity !== input.quantity)
      return unclear('BONUS_REVIEW_REQUIRED');

    const expected = input.unitCostVnd * input.quantity;
    if (
      !Number.isSafeInteger(order.originalAmount) ||
      !Number.isSafeInteger(order.amount) ||
      order.originalAmount !== expected ||
      order.amount > expected
    )
      return unclear('AMOUNT_MISMATCH');

    if (order.deliveredAccounts.length !== input.quantity) return unclear('DELIVERY_MISSING');

    try {
      const items = order.deliveredAccounts.map((account) => {
        if (this.options.secret && account.user.includes(this.options.secret))
          throw new Error('SECRET_LEAK');
        const hasPassword = account.password !== null && account.password !== undefined && account.password !== '';
        const hasVerifyEmail =
          account.verifyEmail !== null && account.verifyEmail !== undefined && account.verifyEmail !== '';

        if (!hasPassword && !hasVerifyEmail) {
          const trimmed = account.user.trim();
          if (/^https:\/\//i.test(trimmed)) return normalizeEntitlementItem({ url: trimmed });
          return safeEntitlement(account.user);
        }

        safeCredential(account.user);
        if (hasPassword) {
          if (this.options.secret && account.password!.includes(this.options.secret))
            throw new Error('SECRET_LEAK');
          safeCredential(account.password!);
        }
        if (hasVerifyEmail) {
          if (this.options.secret && account.verifyEmail!.includes(this.options.secret))
            throw new Error('SECRET_LEAK');
          safeCredential(account.verifyEmail!);
        }
        const value = {
          user: account.user,
          ...(hasPassword ? { password: account.password! } : {}),
          ...(hasVerifyEmail ? { verifyEmail: account.verifyEmail! } : {}),
        };
        return safeEntitlement(JSON.stringify(value));
      });
      if (new Set(items).size !== items.length) return unclear('DUPLICATE_ENTITLEMENT');
      return {
        kind: 'CONFIRMED',
        httpStatus: status === 201 ? 201 : 200,
        supplierOrderCode: order.orderCode,
        items,
      };
    } catch {
      return unclear('DELIVERY_INVALID');
    }
  }

  private normalizeChatGptBusinessEvidence(
    input: PurchaseInput,
    status: number,
    body: unknown,
  ): PurchaseResult {
    const parsed = lehaiChatGptBusinessOrderResponseSchema.safeParse(body);
    const identity =
      typeof body === 'object' && body !== null && 'orderCode' in body
        ? lehaiOrderCodeSchema.safeParse((body as { orderCode: unknown }).orderCode)
        : null;
    const supplierOrderCode = identity?.success ? identity.data : undefined;
    const evidence = parsed.success
      ? this.redact(parsed.data)
      : supplierOrderCode
        ? { orderCode: supplierOrderCode }
        : undefined;

    const unclear = (reason: string): PurchaseResult => ({
      kind: 'AMBIGUOUS',
      httpStatus: status,
      reason: `LEHAI_${reason}`,
      ...(supplierOrderCode ? { supplierOrderCode } : {}),
      ...(evidence === undefined ? {} : { evidence }),
    });

    if (!parsed.success || (status !== 200 && status !== 201 && status !== 202))
      return unclear('INVALID_SCHEMA');
    const order = parsed.data;
    if (order.walletCurrency !== 'VND') return unclear('CURRENCY_MISMATCH');
    if (order.quantity !== input.quantity) return unclear('QUANTITY_MISMATCH');

    const expected = input.unitCostVnd * input.quantity;
    if (!Number.isSafeInteger(order.amount) || order.amount > expected)
      return unclear('AMOUNT_MISMATCH');

    if (order.status === 'processing' && !order.terminal) {
      return {
        kind: 'PENDING',
        supplierPayment: 'paid',
        httpStatus: status,
        supplierOrderCode: order.orderCode,
        reason: 'LEHAI_BUSINESS_PROCESSING',
        evidence,
      };
    }

    if (order.status === 'manual_review') {
      return unclear('MANUAL_REVIEW');
    }

    if ((order.status === 'refunded' || order.status === 'failed') && order.terminal) {
      return {
        kind: 'DEFINITIVE_FAILURE',
        httpStatus: status,
        supplierOrderCode: order.orderCode,
        reason: order.status === 'refunded' ? 'LEHAI_ORDER_REFUNDED' : 'LEHAI_ORDER_FAILED',
        evidence,
      };
    }

    if (order.status !== 'completed' || !order.terminal) {
      return unclear('UNKNOWN_STATUS');
    }

    if (
      order.invitations.length !== input.quantity ||
      order.invitations.some((inv) => inv.status !== 'invited')
    )
      return unclear('INVITATIONS_INCOMPLETE');

    try {
      const items = order.invitations.map((inv) => {
        safeCredential(inv.email);
        return safeEntitlement(
          JSON.stringify({
            type: 'chatgpt_business_invite',
            orderCode: order.orderCode,
            email: inv.email,
            status: inv.status,
            updatedAt: order.updatedAt,
          }),
        );
      });
      if (new Set(items).size !== items.length) return unclear('DUPLICATE_ENTITLEMENT');
      return {
        kind: 'CONFIRMED',
        httpStatus: 200,
        supplierOrderCode: order.orderCode,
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
    if (!lehaiOrderCodeSchema.safeParse(supplierOrderCode).success)
      return { kind: 'AMBIGUOUS', httpStatus: null, reason: 'LEHAI_REFERENCE_INVALID' };
    try {
      const order = await this.client.getChatGptBusinessOrder(supplierOrderCode);
      return this.normalizeChatGptBusinessEvidence(input, 200, order);
    } catch (error) {
      const code = error instanceof LehaiError ? error.code : 'NETWORK';
      const status = error instanceof LehaiError ? error.httpStatus : null;
      return {
        kind: 'AMBIGUOUS',
        httpStatus: status,
        supplierOrderCode,
        reason: `LEHAI_${code}`,
      };
    }
  }
}
