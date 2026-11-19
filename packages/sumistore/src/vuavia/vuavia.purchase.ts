import { z } from 'zod';
import type {
  PartnerPurchaseProvider,
  PurchaseInput,
  PurchaseResult,
} from '../core/supplier.contracts.js';
import { safeEntitlement } from '../purchase.js';
import { VuaviaClient, VuaviaError } from './vuavia.client.js';
import { vuaviaId, vuaviaOrderSchema } from './vuavia.schema.js';

/** No correlation contract exists for history: never match by time, price or quantity. */
export class VuaviaPurchaseProvider implements PartnerPurchaseProvider {
  readonly mode = 'LIVE' as const;
  constructor(
    readonly client: VuaviaClient,
    private readonly options: {
      enabled: boolean;
      authorize?: () => Promise<boolean>;
      secret?: string;
    } = { enabled: false },
  ) {}

  async purchase(input: PurchaseInput): Promise<PurchaseResult> {
    if (!this.options.enabled || !this.options.authorize || !(await this.options.authorize()))
      return { kind: 'DEFINITIVE_FAILURE', httpStatus: null, reason: 'VUAVIA_PURCHASE_DISABLED' };
    if (
      !/^[1-9][0-9]*$/.test(input.productId) ||
      !vuaviaId.safeParse(Number(input.productId)).success ||
      !Number.isSafeInteger(input.quantity) ||
      input.quantity < 1 ||
      input.quantity > 100 ||
      !Number.isSafeInteger(input.unitCostVnd) ||
      input.unitCostVnd <= 0 ||
      !Number.isSafeInteger(input.unitCostVnd * input.quantity)
    )
      return { kind: 'DEFINITIVE_FAILURE', httpStatus: null, reason: 'VUAVIA_INVALID_INPUT' };
    try {
      let status = 0;
      const data = await this.client.request(
        'POST',
        '/orders',
        z.unknown(),
        {},
        {
          productId: Number(input.productId),
          quantity: input.quantity,
        },
        undefined,
        (value) => {
          status = value;
        },
      );
      return this.normalizeEvidence(input, status, data);
    } catch (error) {
      const code = error instanceof VuaviaError ? error.code : 'NETWORK';
      const status = error instanceof VuaviaError ? error.httpStatus : null;
      const supplierOrderCode = error instanceof VuaviaError ? error.supplierOrderCode : undefined;
      const definite =
        [
          'UNAUTHORIZED',
          'INSUFFICIENT_BALANCE',
          'OUT_OF_STOCK',
          'BAD_REQUEST',
          'NOT_FOUND',
        ].includes(code) &&
        status !== null &&
        [400, 401, 404, 409].includes(status);
      return {
        kind: definite && !supplierOrderCode ? 'DEFINITIVE_FAILURE' : 'AMBIGUOUS',
        httpStatus: status,
        reason: `VUAVIA_${code}`,
        ...(supplierOrderCode
          ? { supplierOrderCode, evidence: { id: Number(supplierOrderCode) } }
          : {}),
      };
    }
  }

  normalizeEvidence(input: PurchaseInput, status: number, body: unknown): PurchaseResult {
    const identity = z.object({ id: vuaviaId }).safeParse(body);
    const supplierOrderCode = identity.success ? String(identity.data.id) : undefined;
    const parsed = vuaviaOrderSchema.safeParse(body);
    // Only recognized order fields may enter encrypted escrow. Vendor extras/messages are discarded.
    const evidence = parsed.success
      ? (JSON.parse(
          JSON.stringify(parsed.data, (_key, value: unknown) =>
            typeof value === 'string' && this.options.secret
              ? value.replaceAll(this.options.secret, '[REDACTED]')
              : value,
          ),
        ) as unknown)
      : identity.success
        ? { id: identity.data.id }
        : undefined;
    const unclear = (reason: string): PurchaseResult => ({
      kind: 'AMBIGUOUS',
      httpStatus: status,
      reason: `VUAVIA_${reason}`,
      ...(supplierOrderCode ? { supplierOrderCode } : {}),
      ...(evidence === undefined ? {} : { evidence }),
    });
    if (!parsed.success || (status !== 200 && status !== 201)) return unclear('INVALID_SCHEMA');
    const order = parsed.data;
    if (order.quantity !== input.quantity) return unclear('QUANTITY_MISMATCH');
    if (order.totalAmount !== input.unitCostVnd * input.quantity) return unclear('AMOUNT_MISMATCH');
    if (order.status === 'PENDING_DELIVERY')
      return {
        kind: 'PENDING',
        supplierPayment: 'processing',
        httpStatus: status,
        supplierOrderCode: String(order.id),
        reason: 'VUAVIA_PENDING_DELIVERY',
        evidence,
      };
    if (order.status !== 'DELIVERED') return unclear('UNKNOWN_STATUS');
    if (
      order.deliveredItems.length !== input.quantity ||
      order.deliveredItems.some(
        (item) => !item.trim() || (this.options.secret && item.includes(this.options.secret)),
      )
    )
      return unclear('DELIVERY_INVALID');
    try {
      // Canonical string[] retains the supplier payload; never assume email/password fields.
      const items = order.deliveredItems.map((item) => safeEntitlement(item));
      if (new Set(items).size !== items.length) return unclear('DUPLICATE_ENTITLEMENT');
      return { kind: 'CONFIRMED', httpStatus: status, supplierOrderCode: String(order.id), items };
    } catch {
      return unclear('DELIVERY_INVALID');
    }
  }

  async findHistoricalPurchase() {
    return { kind: 'NOT_SUPPORTED' as const };
  }

  async lookupOrder(input: PurchaseInput, supplierOrderCode: string): Promise<PurchaseResult> {
    if (
      !/^[1-9][0-9]*$/.test(supplierOrderCode) ||
      !vuaviaId.safeParse(Number(supplierOrderCode)).success
    )
      return { kind: 'AMBIGUOUS', httpStatus: null, reason: 'VUAVIA_REFERENCE_INVALID' };
    const order = await this.client.getOrder(Number(supplierOrderCode));
    return this.normalizeEvidence(input, 200, order);
  }
}
