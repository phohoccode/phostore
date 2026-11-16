import { createHash, createHmac, randomUUID } from 'node:crypto';
import {
  buildCanbosoPurchaseContract,
  normalizeCanbosoPurchaseResponse,
  canbosoPurchaseResponseSchema,
} from './canboso.contract.js';
import { parseCanbosoJson } from './canboso.schema.js';
import { safeCanbosoErrorCode } from './canboso.errors.js';
import { CanbosoError } from './canboso.errors.js';
import { safeCredential, safeEntitlement } from '../purchase.js';
import { CANBOSO_KNOWN_PRODUCT_TYPES } from './canboso.types.js';
import type {
  PartnerPurchaseProvider,
  PurchaseInput,
  PurchaseResult,
  HistoricalPurchaseResult,
} from '../core/supplier.contracts.js';

type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;
const ORIGIN = 'https://canboso.com';
const PATH = '/api/v2/telegram-buyer/purchase';

/** Live-capable CanBoSo POST adapter. Construction is inert; callers must opt in explicitly. */
export class CanbosoPurchaseProvider implements PartnerPurchaseProvider {
  readonly mode = 'LIVE' as const;
  private authBlocked = false;
  constructor(
    private readonly options: {
      buyerKey: string;
      enabled: boolean;
      fetchImpl?: FetchLike;
      timeoutMs?: number;
      maxBodyBytes?: number;
      reserve?: (signal: AbortSignal) => Promise<void>;
      penalize?: (milliseconds: number) => Promise<void>;
      run?: <T>(call: () => Promise<T>, signal: AbortSignal) => Promise<T>;
    },
  ) {}

  private result(status: number | null, reason: string, evidence?: unknown): PurchaseResult {
    if (reason === 'CANBOSO_PURCHASE_DISABLED' || status === 400 || status === 401 || status === 403 || status === 404)
      return { kind: 'DEFINITIVE_FAILURE', httpStatus: status, reason, ...(evidence === undefined ? {} : { evidence }) };
    return { kind: 'AMBIGUOUS', httpStatus: status, reason, ...(evidence === undefined ? {} : { evidence }) };
  }

  async purchase(input: PurchaseInput): Promise<PurchaseResult> {
    if (!this.options.enabled) return this.result(0, 'CANBOSO_PURCHASE_DISABLED');
    if (this.authBlocked) return this.result(401, 'SUPPLIER_AUTH_ERROR');
    if (!this.options.buyerKey || /[\r\n]/.test(this.options.buyerKey))
      return this.result(400, 'BUYER_KEY_REQUIRED');
    if (!Number.isSafeInteger(input.unitCostVnd) || input.unitCostVnd <= 0 ||
        !Number.isSafeInteger(input.quantity) || input.quantity < 1 || input.quantity > 100 ||
        !input.productType || !CANBOSO_KNOWN_PRODUCT_TYPES.some(type => type === input.productType))
      return this.result(400, 'PURCHASE_INPUT_INVALID');
    if (!input.idempotencyKey) return this.result(400, 'IDEMPOTENCY_KEY_REQUIRED');
    if (!/^[A-Za-z0-9._~-]{8,128}$/.test(input.idempotencyKey))
      return this.result(400, 'IDEMPOTENCY_KEY_INVALID');
    const payload = {
      key: this.options.buyerKey,
      product_id: input.productId,
      quantity: input.quantity,
      ...(input.customerEmail === undefined ? {} : { customer_email: input.customerEmail }),
      ...(input.customerAccounts === undefined ? {} : { customer_accounts: [...input.customerAccounts] }),
      ...(input.slotMonths === undefined ? {} : { slot_months: input.slotMonths }),
    };
    let contract;
    try {
      const product = input.productType
        ? {
            productType: input.productType as 'account' | 'slot' | 'upgrade_account',
            ...(input.purchaseRequirements ? { requirements: input.purchaseRequirements } : {}),
          }
        : undefined;
      contract = buildCanbosoPurchaseContract(input.idempotencyKey, payload, product);
    } catch {
      return this.result(400, 'PURCHASE_INPUT_INVALID');
    }
    const timeoutMs = this.options.timeoutMs ?? 10000;
    const maxBodyBytes = this.options.maxBodyBytes ?? 1_000_000;
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30000 ||
        !Number.isInteger(maxBodyBytes) || maxBodyBytes < 1 || maxBodyBytes > 2_000_000)
      return this.result(400, 'PURCHASE_LIMITS_INVALID');
    const deadline = AbortSignal.timeout(timeoutMs);
    const request = async () => {
      await this.options.reserve?.(deadline);
      const response = await (this.options.fetchImpl ?? fetch)(new URL(PATH, ORIGIN), {
        method: 'POST',
        redirect: 'error',
        signal: deadline,
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'Idempotency-Key': contract.idempotencyKey,
        },
        body: JSON.stringify(contract.payload),
      });
      if (response.status === 429) {
        const header = response.headers.get('retry-after') ?? '';
        const seconds = /^\d+(?:\.\d+)?$/.test(header) ? Number(header) : 60;
        const milliseconds = Number.isFinite(seconds) && seconds > 0
          ? Math.min(Math.ceil(seconds * 1000), Number.MAX_SAFE_INTEGER - Date.now())
          : 60000;
        await this.options.penalize?.(milliseconds);
        await response.body?.cancel();
        throw new CanbosoError('RATE_LIMITED', undefined, 429, milliseconds);
      }
      if (response.status === 401 || response.status === 403) {
        this.authBlocked = true;
        await response.body?.cancel();
        return { response, body: null as unknown };
      }
      if (!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') ?? '')) {
        await response.body?.cancel();
        throw new Error('INVALID_RESPONSE');
      }
      const reader = response.body?.getReader();
      if (!reader) return { response, body: null as unknown };
      const chunks: Uint8Array[] = [];
      let size = 0;
      try {
        for (;;) {
          const part = await reader.read();
          if (part.done) break;
          size += part.value.byteLength;
          if (size > maxBodyBytes) {
            await reader.cancel();
            throw new Error('RESPONSE_TOO_LARGE');
          }
          chunks.push(part.value);
        }
      } finally {
        reader.releaseLock();
      }
      let body: unknown = null;
      try {
        body = parseCanbosoJson(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
      } catch {
        throw new Error('INVALID_RESPONSE');
      }
      return { response, body };
    };
    try {
      const result = this.options.run ? await this.options.run(request, deadline) : await request();
      if (!result.response.ok) {
        const documented = safeCanbosoErrorCode(result.body);
        const reason = documented ?? `HTTP_${result.response.status}`;
        if (result.response.status === 429) return this.result(429, 'RATE_LIMITED', { documentedCode: documented });
        if (result.response.status === 409) return this.result(409, 'IDEMPOTENCY_OR_INVENTORY_CONFLICT', { documentedCode: documented });
        return this.result(result.response.status, reason, { documentedCode: documented });
      }
      return this.normalizeEvidence(input, result.response.status, result.body);
    } catch (error) {
      if (error instanceof CanbosoError && error.canbosoCode === 'RATE_LIMITED')
        return this.result(429, 'RATE_LIMITED');
      return this.result(null, error instanceof Error && error.message === 'RESPONSE_TOO_LARGE' ? 'RESPONSE_TOO_LARGE' : 'PURCHASE_TIMEOUT_UNKNOWN');
    }
  }

  /** Used by encrypted escrow recovery as well as the original HTTP response. */
  normalizeEvidence(input: PurchaseInput, status: number, body: unknown): PurchaseResult {
    // Vendor evidence may echo the request. Keep delivery evidence encrypted by
    // the engine, but never let an echoed buyer credential enter the escrow.
    const evidence = JSON.parse(JSON.stringify(body ?? null, (_name, value: unknown) =>
      typeof value === 'string' && this.options.buyerKey
        ? value.replaceAll(this.options.buyerKey, '[REDACTED]') : value));
    const unclear = (reason: string): PurchaseResult => this.result(null, reason, evidence);
    try {
      if (status !== 200) return unclear('UNSUPPORTED_RESPONSE_STATUS');
      const parsed = canbosoPurchaseResponseSchema.safeParse(body);
      if (!parsed.success) return unclear('INVALID_RESPONSE');
      const normalized = normalizeCanbosoPurchaseResponse(parsed.data);
      if (!/^[A-Za-z0-9_-]{1,100}$/.test(normalized.supplierOrderId ?? '') ||
          normalized.productId !== input.productId || normalized.quantity !== input.quantity ||
          normalized.productType !== input.productType || !normalized.purchaseSupported)
        return unclear('SUPPLIER_IDENTITY_MISMATCH');
      // P03 fulfillment remains VND only. Discounts are accepted only within
      // the snapshotted total; all source figures remain encrypted in escrow.
      const integer = (amount: string) => /^\d+(?:\.0+)?$/.test(amount) ? BigInt(amount.split('.')[0]!) : null;
      const expected = BigInt(input.unitCostVnd) * BigInt(input.quantity);
      const original = integer(normalized.payment.originalAmount), amount = integer(normalized.payment.amount);
      if (normalized.payment.currency !== 'VND' || original !== expected || amount === null || amount > expected)
        return unclear('SUPPLIER_AMOUNT_MISMATCH');
      if (input.slotMonths !== undefined && normalized.slotMonths !== input.slotMonths)
        return unclear('SUPPLIER_SLOT_MISMATCH');
      if (normalized.status === 'paid' || normalized.status === 'processing')
        return {
          kind: 'PENDING',
          supplierPayment: normalized.status,
          httpStatus: status,
          ...(normalized.supplierOrderId ? { supplierOrderCode: normalized.supplierOrderId } : {}),
          reason: 'SUPPLIER_PENDING_MANUAL',
          evidence,
        };
      if (normalized.status !== 'completed') return unclear('UNKNOWN_SUPPLIER_STATUS');
      if (normalized.bonusQuantity !== 0 || normalized.finalQuantity !== input.quantity)
        return unclear('SUPPLIER_BONUS_REVIEW_REQUIRED');
      const accounts = parsed.data.delivery?.accounts ?? [];
      if (accounts.length !== input.quantity) return unclear('SUPPLIER_DELIVERY_MISSING_OR_PARTIAL');
      const items = accounts.map((account) => {
        if (typeof account.user !== 'string' || typeof account.password !== 'string') throw new Error('DELIVERY_ACCOUNT_INCOMPLETE');
        safeCredential(account.user);
        safeCredential(account.password);
        if (account.verifyEmail) safeCredential(account.verifyEmail);
        if (account.expiryText) safeCredential(account.expiryText);
        const value = {
          user: account.user,
          password: account.password,
          ...(account.verifyEmail == null ? {} : { verifyEmail: account.verifyEmail }),
          ...(account.expiryText == null ? {} : { expiryText: account.expiryText }),
          ...(account.otherInfo == null ? {} : { otherInfo: account.otherInfo }),
        };
        return safeEntitlement(JSON.stringify(value));
      });
      if (new Set(items).size !== items.length) return unclear('DUPLICATE_ENTITLEMENT');
      return { kind: 'CONFIRMED', httpStatus: 200, supplierOrderCode: normalized.supplierOrderId!, items };
    } catch {
      return unclear('INVALID_OR_UNSAFE_RESPONSE');
    }
  }

  async findHistoricalPurchase(_value: string | PurchaseInput): Promise<HistoricalPurchaseResult> {
    return { kind: 'NOT_SUPPORTED' };
  }
}

export function newCanbosoIdempotencyKey(): string {
  return `cb_${randomUUID().replaceAll('-', '')}`;
}

/** Fingerprint the immutable supplier payload, excluding the buyer credential and header key. */
export function canbosoPurchaseInputFingerprint(input: PurchaseInput, key?: string): string {
  const payload = {
    product_id: input.productId,
    quantity: input.quantity,
    ...(input.customerEmail === undefined ? {} : { customer_email: input.customerEmail }),
    ...(input.customerAccounts === undefined ? {} : { customer_accounts: [...input.customerAccounts] }),
    ...(input.slotMonths === undefined ? {} : { slot_months: input.slotMonths }),
  };
  // The unkeyed path is retained only for old P03 account intents without PII.
  return (key ? createHmac('sha256', Buffer.from(key, 'base64')) : createHash('sha256'))
    .update(JSON.stringify(payload)).digest('hex');
}
