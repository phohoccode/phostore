import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import type { Pool, PoolClient, QueryResultRow } from 'pg';
import {
  CustomerRepository,
  customerCancellationColumns,
  type CustomerRepositoryOptions,
} from '@sumistore/customer';
import type {
  AdminPaymentListItem,
  PaymentView,
  PaymentStatus,
  PaymentHealth,
  PaymentMetrics,
  PaymentPage,
  AdminPaymentDetail,
  PaymentEventSummary,
  WebsiteCartLineInput,
  WebsiteCartQuote,
} from '@sumistore/contracts';
import {
  BOT_SUPPORT_TEXT,
  customerCancellationPolicy,
  validatePurchaseInputs,
  type PurchaseInputs,
} from '@sumistore/contracts';
import { encryptUtf8, loadFulfillmentKeyring } from '@sumistore/security';
import {
  purchaseInputsSchema,
  checkoutInputFingerprint,
  parsePurchaseInputs,
} from './purchase-inputs.js';
export { purchaseInputsSchema, parsePurchaseInputs } from './purchase-inputs.js';
import {
  DisabledQrPayosPort,
  LiveQrPayosAdapter,
  SyntheticQrProvider,
  liveSdk,
  PLATFORM_POLICY,
  PayosCreateError,
  PayosProviderError,
  PAYOS_SDK_VERSION,
  PayosWebhookVerificationError,
  type PayosDiagnostics,
  payosDescriptionMatches,
  type QrPayosPort,
  type PayosFact,
} from '@sumistore/payos';
import {
  createSupplierAdapter,
  SupplierRegistry,
  SumistoreSupplierAdapter,
  LEGACY_SUPPLIER_ID,
  SupplierAvailabilityService,
  type SupplierAdapterEnv,
  type AvailabilityResult,
} from '@sumistore/sumistore';
import { currentPerformanceTrace, performanceSummary } from '@sumistore/config';
export type { PaymentView } from '@sumistore/contracts';
export { PLATFORM_POLICY };
export class PaymentError extends Error {
  constructor(
    readonly code: string,
    readonly statusCode = 422,
  ) {
    super(code);
  }
}
export class PaymentWebhookVerificationError extends PaymentError {
  readonly verificationStage: PayosWebhookVerificationError['stage'];
  readonly invalidFields: readonly string[];
  constructor(error: PayosWebhookVerificationError) {
    // Preserve the public rejection contract while keeping safe internal diagnostics.
    super('INVALID_WEBHOOK_SIGNATURE', 400);
    this.verificationStage = error.stage;
    this.invalidFields = error.invalidFields;
  }
}
type Row = QueryResultRow;
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const canonicalProductReference = (value: string) =>
  /^[0-9a-f-]{36}$/i.test(value) ? value.toLowerCase() : value;
export const paymentIntentStatusSql = `(CASE WHEN i.status='PENDING' AND i.cancellation_state<>'NONE' THEN 'CANCEL_PENDING' ELSE i.status END)`;
const paymentIntentStatus = (r: Row): PaymentStatus =>
  r.status === 'PENDING' && r.cancellation_state !== 'NONE'
    ? 'CANCEL_PENDING'
    : (r.status as PaymentStatus);
export const websiteCheckoutOwner = (checkoutKey: string) =>
  `web:${hash(checkoutKey).slice(0, 48)}`;
const select = `SELECT i.*,p.payos_payment_link_id,p.provider_transaction_id,o.public_code,o.store_product_id,o.product_title_snapshot,o.sale_price_snapshot_vnd,o.total_snapshot_vnd,o.quantity,o.supplier_purchase_snapshot,o.payment_expires_at,o.owner_telegram_snapshot,o.payment_state,o.purchase_state,o.fulfillment_state,o.refund_state,o.canceled_at,o.cancellation_reason,${customerCancellationColumns} FROM payment_intents i JOIN orders o ON o.id=i.order_id JOIN payments p ON p.id=i.payment_id`;
const PAYMENT_REVIEW_SQL = `(i.status='PAYMENT_REVIEW' OR EXISTS(SELECT 1 FROM payment_receipt_reviews pr WHERE pr.intent_id=i.id AND pr.resolved_at IS NULL) OR (i.status='FAILED' AND o.refund_state<>'REFUNDED' AND NOT EXISTS(SELECT 1 FROM reconciliation_cases rc WHERE rc.order_id=o.id AND rc.status='RESOLVED')))`;
const adminSelect = `SELECT i.*,o.public_code,o.sales_channel AS order_sales_channel,o.product_title_snapshot,o.sale_price_snapshot_vnd,o.total_snapshot_vnd,o.quantity,o.payment_expires_at,o.customer_id,o.refund_state,p.payos_order_code,p.payos_payment_link_id,p.provider_transaction_id,p.provider_event_id,p.received_at,c.telegram_user_id,c.telegram_username,c.telegram_first_name,c.telegram_last_name,c.telegram_profile_updated_at,inbox.inbox_exists,inbox.signature_verified,inbox.processed_at AS inbox_processed_at,review_ev.kind AS review_event_kind,(${PAYMENT_REVIEW_SQL}) AS needs_review FROM payment_intents i JOIN orders o ON o.id=i.order_id AND i.superseded_by IS NULL JOIN payments p ON p.id=i.payment_id LEFT JOIN customers c ON c.id=o.customer_id LEFT JOIN LATERAL (SELECT true AS inbox_exists,e.signature_verified,e.processed_at FROM payment_event_inbox e WHERE (p.provider_event_id IS NOT NULL AND e.event_key=p.provider_event_id) OR e.intent_id=i.id ORDER BY e.signature_verified DESC,e.processed_at DESC NULLS LAST,e.received_at DESC LIMIT 1) inbox ON true LEFT JOIN LATERAL (SELECT pe.kind FROM payment_events pe WHERE pe.intent_id=i.id AND (pe.next_status='PAYMENT_REVIEW' OR pe.kind IN ('ADDITIONAL_PAYMENT','REFERENCE_REUSED','AMOUNT_MISMATCH','ASSOCIATION_MISMATCH')) ORDER BY pe.created_at DESC,pe.id DESC LIMIT 1) review_ev ON true`;
function maskTelegramId(value: string | null): string | null {
  if (!value) return null;
  if (value.length <= 4) return '*'.repeat(value.length);
  return `${value.slice(0, 2)}${'*'.repeat(Math.max(2, value.length - 4))}${value.slice(-2)}`;
}
function mapAdminCustomer(r: Row, role: 'admin' | 'owner' = 'admin') {
  const idShort = String(r.customer_id).slice(0, 8);
  if (role !== 'owner') {
    return { customerDisplay: `Khách hàng #${idShort}`, customerIdMasked: null };
  }
  const first = r.telegram_first_name == null ? '' : String(r.telegram_first_name).trim();
  const last = r.telegram_last_name == null ? '' : String(r.telegram_last_name).trim();
  const username = r.telegram_username ? String(r.telegram_username) : null;
  const customerDisplay =
    first || last
      ? [first, last].filter(Boolean).join(' ')
      : username
        ? `@${username}`
        : `Khách hàng #${idShort}`;
  return {
    customerDisplay,
    customerIdMasked: maskTelegramId(r.telegram_user_id ? String(r.telegram_user_id) : null),
  };
}
export type PaymentOptions = {
  now?: () => Date;
  enabled: boolean;
  testMode: boolean;
  botTestMode: boolean;
  testUserIds: string[];
  liveEnabled?: boolean;
  mode?: 'TEST' | 'LIVE';
  channel?: 'TELEGRAM_QR' | 'WEBSITE';
  returnUrl?: string;
  cancelUrl?: string;
  salesMaintenance?: boolean;
  customer: CustomerRepositoryOptions;
  ttlSeconds?: number;
  supplierPreflight?: (productToken: string, quantity: number) => Promise<AvailabilityResult>;
  canbosoPurchaseEnabled?: boolean;
  purchaseInputKeys?: ReturnType<typeof loadFulfillmentKeyring>;
  logger?: PaymentLogger;
};
export type PaymentLogger = {
  info?: (fields: Record<string, unknown>, message?: string) => void;
  warn?: (fields: Record<string, unknown>, message?: string) => void;
  error?: (fields: Record<string, unknown>, message?: string) => void;
};
export class PaymentEngine {
  private now() {
    return this.options.now?.() ?? new Date();
  }
  constructor(
    private readonly pool: Pool,
    private readonly provider: QrPayosPort,
    private readonly options: PaymentOptions,
  ) {
    const mode = options.mode ?? provider.mode;
    if (options.liveEnabled === true && mode !== 'LIVE')
      throw new PaymentError(PLATFORM_POLICY, 503);
    if (provider.mode !== mode) throw new PaymentError('PAYMENT_PROVIDER_MODE_MISMATCH', 503);
    if (options.enabled && mode === 'LIVE') {
      for (const value of [options.returnUrl, options.cancelUrl]) {
        let url: URL;
        try {
          url = new URL(value ?? '');
        } catch {
          throw new PaymentError('PAYMENT_REDIRECT_URL_REQUIRED', 503);
        }
        if (
          url.protocol !== 'https:' ||
          url.username ||
          url.password ||
          url.hostname.endsWith('.invalid')
        )
          throw new PaymentError('PAYMENT_REDIRECT_URL_REQUIRED', 503);
      }
    }
    if (
      options.enabled &&
      mode === 'TEST' &&
      (!options.testMode || !options.botTestMode || !options.testUserIds.length)
    )
      throw new PaymentError('PAYMENT_TEST_GATE_REQUIRED', 503);
    if (
      !Number.isInteger(options.ttlSeconds ?? 900) ||
      (options.ttlSeconds ?? 900) < 60 ||
      (options.ttlSeconds ?? 900) > 3600
    )
      throw new PaymentError('INVALID_PAYMENT_TTL');
  }
  get enabled() {
    return this.options.enabled;
  }
  get paymentMode() {
    return this.mode();
  }
  get publicWebsiteCheckoutEnabled() {
    return this.enabled && this.mode() === 'LIVE' && this.channel() === 'WEBSITE';
  }
  private mode(): 'TEST' | 'LIVE' {
    return this.options.mode ?? this.provider.mode;
  }
  private merchantFingerprint() {
    if (this.provider.merchantFingerprint) return this.provider.merchantFingerprint;
    if (this.mode() === 'LIVE') throw new PaymentError('PAYOS_MERCHANT_BINDING_REQUIRED', 503);
    return hash('sumistore-test-merchant:v1');
  }
  private log(level: 'info' | 'warn' | 'error', fields: Record<string, unknown>, message: string) {
    const logger = this.options.logger;
    if (logger?.[level]) {
      logger[level]!(fields, message);
      return;
    }
    const line = JSON.stringify(fields);
    if (level === 'error') console.error(line);
    else if (level === 'warn') console.warn(line);
    else console.info(line);
  }
  private requestId(): string | undefined {
    return currentPerformanceTrace()?.correlationId;
  }
  private orderCodeMasked(value: unknown): string | undefined {
    if (typeof value !== 'number' && typeof value !== 'string') return undefined;
    const text = String(value);
    return text.length <= 4 ? '*'.repeat(text.length) : `***${text.slice(-4)}`;
  }
  private emitPayos(
    event: string,
    fields: {
      operation: string;
      orderCode?: unknown;
      durationMs?: number;
      diagnostics?: PayosDiagnostics;
      outcome?: string;
      reconciliationNeeded?: boolean;
      intentId?: string;
      orderId?: string;
    },
  ) {
    const diagnostics = fields.diagnostics;
    const payload: Record<string, unknown> = {
      event,
      service: 'payments',
      provider: 'payos',
      operation: fields.operation,
      sdkVersion: PAYOS_SDK_VERSION,
      ...(['create_payment_link', 'lookup_payment_link', 'cancel_payment_link'].includes(
        fields.operation,
      )
        ? {
            httpMethod: fields.operation === 'lookup_payment_link' ? 'GET' : 'POST',
            endpointTemplate:
              fields.operation === 'lookup_payment_link'
                ? '/v2/payment-requests/{orderCode}'
                : fields.operation === 'cancel_payment_link'
                  ? '/v2/payment-requests/{orderCode}/cancel'
                  : '/v2/payment-requests',
          }
        : {}),
      environment: this.mode().toLowerCase(),
      ...(this.provider.merchantFingerprint
        ? { merchantFingerprint: this.provider.merchantFingerprint }
        : {}),
      ...(fields.intentId ? { intentId: fields.intentId } : {}),
      ...(fields.orderId ? { orderId: fields.orderId } : {}),
      ...(this.requestId() ? { requestId: this.requestId(), correlationId: this.requestId() } : {}),
      durationMs: Math.max(0, Math.round(fields.durationMs ?? 0)),
      ...(fields.orderCode === undefined
        ? {}
        : { orderCodeMasked: this.orderCodeMasked(fields.orderCode) }),
      ...(diagnostics
        ? {
            failureCategory: diagnostics.failureCategory,
            providerCode: diagnostics.providerCode,
            providerDescSafe: diagnostics.providerDescSafe,
            httpStatus: diagnostics.httpStatus,
            networkCauseCode: diagnostics.networkCauseCode,
            phase: diagnostics.phase,
            outcome: diagnostics.outcome,
            reconciliationNeeded: diagnostics.reconciliationNeeded,
            isOutcomeAmbiguous: diagnostics.isOutcomeAmbiguous,
            sdkErrorName: diagnostics.sdkErrorName,
          }
        : {
            ...(fields.outcome ? { outcome: fields.outcome } : {}),
            ...(fields.reconciliationNeeded === undefined
              ? {}
              : { reconciliationNeeded: fields.reconciliationNeeded }),
          }),
      ...(currentPerformanceTrace() ? performanceSummary(currentPerformanceTrace()!) : {}),
      ...(fields.outcome ? { outcome: fields.outcome } : {}),
      ...(fields.reconciliationNeeded === undefined
        ? {}
        : { reconciliationNeeded: fields.reconciliationNeeded }),
    };
    const level = event.endsWith('.outcome_unknown')
      ? 'error'
      : event.endsWith('.failed')
        ? diagnostics?.outcome === 'rejected'
          ? 'warn'
          : 'error'
        : 'info';
    this.log(level, payload, event);
  }
  private channel(): 'TELEGRAM_QR' | 'WEBSITE' {
    return this.options.channel ?? 'TELEGRAM_QR';
  }
  private allow(user: string) {
    if (!this.enabled) throw new PaymentError('QR_CHECKOUT_DISABLED', 503);
    if (this.mode() === 'TEST') {
      if (!/^[0-9]{1,16}$/.test(user) || !this.options.testUserIds.includes(user))
        throw new PaymentError('PAYMENT_NOT_FOUND', 404);
    } else if (
      !(this.channel() === 'TELEGRAM_QR' ? /^[0-9]{1,16}$/ : /^web:[a-f0-9]{48}$/).test(user)
    ) {
      throw new PaymentError('PAYMENT_NOT_FOUND', 404);
    }
  }
  private async tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
    const c = await this.pool.connect();
    try {
      await c.query('BEGIN');
      await c.query("SET LOCAL statement_timeout='4000ms'");
      const result = await fn(c);
      await c.query('COMMIT');
      return result;
    } catch (error) {
      const code =
        error && typeof error === 'object' ? (error as { code?: unknown }).code : undefined;
      if (typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code))
        this.log(
          'error',
          {
            service: 'payments',
            event: 'payment.database.failed',
            operation: 'transaction',
            sqlState: code,
            ...(this.requestId() ? { correlationId: this.requestId() } : {}),
            ...(currentPerformanceTrace() ? performanceSummary(currentPerformanceTrace()!) : {}),
          },
          'payment database operation failed',
        );
      await c.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      c.release();
    }
  }
  private view(r: Row): PaymentView {
    const reconciliationRequired =
      (r.status === 'PENDING' &&
        ['PENDING', 'UNKNOWN', 'REJECTED'].includes(r.cancellation_state)) ||
      r.status === 'CREATE_UNKNOWN' ||
      r.status === 'PAYMENT_REVIEW' ||
      (r.status === 'PENDING' && r.create_outcome === 'UNKNOWN');
    const result: PaymentView = {
      token: String(r.callback_token),
      publicCode: String(r.public_code),
      productId: String(r.store_product_id),
      title: String(r.product_title_snapshot),
      unitPriceVnd: Number(r.sale_price_snapshot_vnd),
      quantity: Number(r.quantity),
      amountVnd: Number(r.total_snapshot_vnd),
      expiresAt: new Date(r.payment_expires_at).toISOString(),
      status: paymentIntentStatus(r),
      cancellationState: r.cancellation_state,
      canceledAt: r.canceled_at ? new Date(r.canceled_at).toISOString() : null,
      cancellationReason: r.cancellation_reason ?? null,
      mode: r.mode,
      policy: r.sales_channel === 'TELEGRAM_QR' ? PLATFORM_POLICY : 'NONE',
      ...(reconciliationRequired
        ? {
            checkoutOutcome:
              r.status === 'CREATE_UNKNOWN'
                ? ('PAYMENT_UNKNOWN' as const)
                : ('RECONCILE_REQUIRED' as const),
          }
        : {}),
    };
    if (r.transfer_description && !reconciliationRequired)
      result.transferDescription = String(r.transfer_description);
    if (
      r.sales_channel === 'WEBSITE' &&
      r.status === 'PENDING' &&
      !reconciliationRequired &&
      new Date(r.payment_expires_at) > this.now()
    ) {
      if (r.checkout_url) result.checkoutUrl = String(r.checkout_url);
      if (r.qr_payload) result.qrPayload = String(r.qr_payload);
    }
    return result;
  }
  private async owned(
    token: string,
    user: string,
    c: Pick<Pool, 'query'> = this.pool,
    lock = false,
  ) {
    this.allow(user);
    if (!/^[A-Za-z0-9_-]{24}$/.test(token)) throw new PaymentError('PAYMENT_NOT_FOUND', 404);
    const r = (
      await c.query(
        `${select} WHERE i.callback_token=$1 AND o.owner_telegram_snapshot=$2 AND i.mode=$3 AND i.sales_channel=$4${lock ? ' FOR UPDATE OF i,o,p' : ''}`,
        [token, user, this.mode(), this.channel()],
      )
    ).rows[0];
    if (!r) throw new PaymentError('PAYMENT_NOT_FOUND', 404);
    return r;
  }
  private async audit(
    c: PoolClient,
    id: string | null,
    key: string,
    kind: string,
    previous: string | null,
    next: string | null,
    ref?: string,
  ) {
    await c.query(
      'INSERT INTO payment_events(intent_id,event_key,kind,previous_status,next_status,reference_hash) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(event_key) DO NOTHING',
      [id, key, kind, previous, next, ref ? hash(ref) : null],
    );
  }
  private async notice(c: PoolClient, id: string, status: string) {
    await c.query(
      'INSERT INTO payment_notifications(intent_id,status) VALUES($1,$2) ON CONFLICT DO NOTHING',
      [id, status],
    );
  }
  async checkout(
    productToken: string,
    user: string,
    checkoutKey = 'default',
    quantity = 1,
    expected?: { token: string; revision: number; chat: string },
    customerId?: string,
    quoted?: {
      unitPriceVnd: number;
      version: number;
      expiresAt: number;
      inputFingerprint?: string;
      sourceFingerprint?: string;
    },
    rawPurchaseInputs?: PurchaseInputs,
  ): Promise<PaymentView> {
    this.allow(user);
    const parsedInputs = purchaseInputsSchema.optional().safeParse(rawPurchaseInputs);
    if (!parsedInputs.success) throw new PaymentError('INVALID_PURCHASE_INPUT', 400);
    const canonicalInputs = parsePurchaseInputs(parsedInputs.data);
    const inputFingerprint = checkoutInputFingerprint(
      canonicalInputs,
      this.options.customer.callbackSecret,
    );
    const sameInput = (row: Row) =>
      row.supplier_purchase_snapshot?.version === 2
        ? row.supplier_purchase_snapshot.inputFingerprint === inputFingerprint
        : !canonicalInputs || Object.keys(canonicalInputs).length === 0;
    const originalReference = productToken;
    const originalUser = user;
    const resolvedId = await new CustomerRepository(
      this.pool,
      this.options.customer,
    ).checkoutProductId(productToken);
    if (!resolvedId) throw new PaymentError('PRODUCT_UNAVAILABLE');
    productToken = resolvedId;
    if (this.channel() === 'WEBSITE' && customerId) {
      customerId = customerId.toLowerCase();
      user = websiteCheckoutOwner(customerId);
    }
    this.emitPayos('payment.checkout.started', { operation: 'checkout', outcome: 'STARTED' });
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(checkoutKey)) throw new PaymentError('INVALID_CHECKOUT_KEY');
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100)
      throw new PaymentError('INVALID_QUANTITY');
    const idempotency = hash(
      `checkout:${this.mode()}:${this.channel()}:${user}:${productToken}:${checkoutKey}`,
    );
    const requestHash = hash(
      `checkout-request:v1:${this.mode()}:${this.channel()}:${user}:${checkoutKey}`,
    );
    const legacyKeys = [
      ...new Set([
        originalUser,
        user,
        ...(customerId ? [websiteCheckoutOwner(`${customerId}:${checkoutKey}`)] : []),
      ]),
    ].flatMap((owner) =>
      [originalReference, productToken].map((reference) =>
        hash(`checkout:${this.mode()}:${this.channel()}:${owner}:${reference}:${checkoutKey}`),
      ),
    );
    const requestSelect = `${select} WHERE i.superseded_by IS NULL AND
      (EXISTS(SELECT 1 FROM checkout_request_keys k WHERE k.order_id=o.id AND k.request_hash=$1)
       OR (i.idempotency_key=ANY($2::text[]) AND (o.owner_telegram_snapshot=$3 OR o.customer_id=$4::uuid))) LIMIT 1`;
    const requestValues = [requestHash, legacyKeys, user, customerId ?? null];
    const prior = (await this.pool.query(requestSelect, requestValues)).rows[0];
    if (prior) {
      if (
        prior.quantity !== quantity ||
        String(prior.store_product_id) !== productToken ||
        !sameInput(prior)
      )
        throw new PaymentError('CHECKOUT_CONFLICT', 409);
      const result = await this.status(
        String(prior.callback_token),
        String(prior.owner_telegram_snapshot),
      );
      return this.checkoutResult(result, false);
    }
    const source = (
      await this.pool.query('SELECT supplier_offer_id FROM store_products WHERE id=$1', [
        productToken,
      ])
    ).rows[0];
    const availability = source?.supplier_offer_id
      ? undefined
      : await this.options.supplierPreflight?.(productToken, quantity);
    if (availability && availability.status !== 'AVAILABLE') {
      const code =
        availability.status === 'OUT_OF_STOCK'
          ? 'SUPPLIER_OUT_OF_STOCK'
          : availability.status === 'INSUFFICIENT_QTY'
            ? 'SUPPLIER_INSUFFICIENT_QTY'
            : availability.status === 'SUPPLIER_PRICE_CHANGED'
              ? 'SUPPLIER_PRICE_CHANGED'
              : 'SUPPLIER_STOCK_UNVERIFIED';
      throw new PaymentError(code);
    }
    const reservation = await this.tx(async (c) => {
      await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        `checkout:${this.mode()}:${this.channel()}:${user}`,
      ]);
      const existing = (await c.query(requestSelect, requestValues)).rows[0];
      if (existing) {
        if (
          existing.quantity !== quantity ||
          String(existing.store_product_id) !== productToken ||
          !sameInput(existing)
        )
          throw new PaymentError('CHECKOUT_CONFLICT', 409);
        return { r: existing, create: false };
      }
      const draft = expected
        ? (
            await c.query(
              `SELECT * FROM bot_quantity_drafts WHERE token=$1 AND owner_telegram_id=$2 AND chat_id=$3
         AND revision=$4 AND stage='CONFIRM' AND expires_at>now() FOR UPDATE`,
              [expected.token, user, expected.chat, expected.revision],
            )
          ).rows[0]
        : null;
      if (
        expected &&
        (!draft || draft.quantity !== quantity || draft.product_token !== originalReference)
      )
        throw new PaymentError('DRAFT_EXPIRED');
      if (this.mode() === 'LIVE') {
        const unresolved = (
          await c.query(
            `${select} WHERE (o.owner_telegram_snapshot=$1 OR o.customer_id=$4::uuid)
           AND o.store_product_id=$2::uuid AND i.mode=$3 AND i.superseded_by IS NULL
           AND (i.status IN ('CREATE_UNKNOWN','PAYMENT_REVIEW')
             OR (i.status='CREATE_PENDING' AND o.payment_expires_at<=$5)
             OR (i.status='PENDING' AND i.cancellation_state<>'NONE')) LIMIT 1`,
            [user, productToken, this.mode(), customerId ?? null, this.now()],
          )
        ).rows[0];
        if (unresolved) {
          if (
            unresolved.quantity !== quantity ||
            unresolved.cancellation_state !== 'NONE' ||
            !sameInput(unresolved)
          )
            throw new PaymentError('PAYMENT_RECONCILIATION_REQUIRED', 409);
          await c.query(
            'INSERT INTO checkout_request_keys(request_hash,order_id) VALUES($1,$2) ON CONFLICT DO NOTHING',
            [requestHash, unresolved.order_id],
          );
          return { r: unresolved, create: false };
        }
        const active = (
          await c.query(
            `${select} WHERE (o.owner_telegram_snapshot=$1 OR o.customer_id=$6::uuid) AND o.store_product_id=$2::uuid AND i.mode=$3 AND i.sales_channel=$4 AND i.superseded_by IS NULL AND
              i.status IN ('CREATE_PENDING','PENDING') AND i.cancellation_state='NONE' AND o.payment_expires_at>$5
              ORDER BY i.created_at DESC LIMIT 1`,
            [user, productToken, this.mode(), this.channel(), this.now(), customerId ?? null],
          )
        ).rows[0];
        if (active) {
          if (active.quantity !== quantity)
            throw new PaymentError('ACTIVE_ORDER_DIFFERENT_QUANTITY');
          if (!sameInput(active)) throw new PaymentError('CHECKOUT_CONFLICT', 409);
          await c.query(
            'INSERT INTO checkout_request_keys(request_hash,order_id) VALUES($1,$2) ON CONFLICT DO NOTHING',
            [requestHash, active.order_id],
          );
          return { r: active, create: false };
        }

        // A cancellation request is a different safety fence: the original
        // payment may still settle, so a replacement order would create a
        // second charge against an order that is actively being canceled.
        const canceling = (
          await c.query(
            `${select} WHERE o.owner_telegram_snapshot=$1 AND i.product_token=$2 AND i.mode=$3 AND i.sales_channel=$4 AND i.superseded_by IS NULL
             AND i.status='PENDING' AND i.cancellation_state<>'NONE'
             ORDER BY i.created_at DESC LIMIT 1`,
            [user, productToken, this.mode(), this.channel()],
          )
        ).rows[0];
        if (canceling) throw new PaymentError('PAYMENT_RECONCILIATION_REQUIRED', 409);

        const setting = (await c.query("SELECT value FROM settings WHERE key='sales_maintenance'"))
          .rows[0];

        if (setting?.value?.enabled ?? this.options.salesMaintenance ?? false)
          throw new PaymentError('SALES_MAINTENANCE', 503);
      }
      const snapshot = await new CustomerRepository(c, this.options.customer).checkoutSnapshot(
        productToken,
      );
      if (!snapshot) throw new PaymentError('PRODUCT_UNAVAILABLE');
      const validatedInputs = this.validatedInputs(snapshot, quantity, canonicalInputs);
      const sourceFingerprint = this.sourceFingerprint(snapshot);
      if (
        snapshot.supplierId === 'canboso' &&
        (!quoted ||
          quoted.inputFingerprint !== inputFingerprint ||
          quoted.sourceFingerprint !== sourceFingerprint)
      )
        throw new PaymentError('INVALID_QUOTE', 400);
      if (
        quoted &&
        (quoted.expiresAt <= this.now().getTime() ||
          quoted.unitPriceVnd !== snapshot.unitPriceVnd ||
          quoted.version !== snapshot.version)
      )
        throw new PaymentError('QUOTE_CHANGED', 409);
      if (
        availability &&
        (Date.now() - Date.parse(availability.checkedAt) > 45_000 ||
          availability.unitCostVnd !== snapshot.costVnd ||
          quantity > (availability.stockQty ?? 0))
      )
        throw new PaymentError('SUPPLIER_STOCK_UNVERIFIED');
      if (
        draft &&
        (Number(draft.unit_price_vnd) !== snapshot.unitPriceVnd ||
          draft.stock_snapshot !== snapshot.stockQty ||
          draft.version_snapshot !== snapshot.version)
      )
        throw new PaymentError('QUOTE_CHANGED');
      if (quantity > (this.options.customer.quantityMax ?? 100) || quantity > snapshot.stockQty)
        throw new PaymentError('QUANTITY_UNAVAILABLE');
      if (
        this.mode() === 'LIVE' &&
        quantity >
          (await this.availableStock(
            c,
            snapshot.supplierProductId,
            availability?.stockQty ?? snapshot.stockQty,
            null,
            snapshot.supplierOfferId,
          ))
      )
        throw new PaymentError('QUANTITY_UNAVAILABLE');
      const total = BigInt(snapshot.unitPriceVnd) * BigInt(quantity);
      if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new PaymentError('AMOUNT_OUT_OF_RANGE');
      const cid = customerId
        ? (await c.query('SELECT id FROM customers WHERE id=$1::uuid FOR UPDATE', [customerId]))
            .rows[0]?.id
        : ((
            await c.query(
              'INSERT INTO customers(telegram_user_id) VALUES($1) ON CONFLICT DO NOTHING RETURNING id',
              [user],
            )
          ).rows[0]?.id ??
          (await c.query('SELECT id FROM customers WHERE telegram_user_id=$1', [user])).rows[0]
            ?.id);
      if (!cid) throw new PaymentError('CUSTOMER_NOT_FOUND', 404);
      const oid = randomUUID(),
        publicCode = `SS${randomBytes(8).toString('hex').toUpperCase()}`,
        expires = new Date(this.now().getTime() + (this.options.ttlSeconds ?? 900) * 1000);
      await c.query(
        `INSERT INTO orders(id,public_code,customer_id,store_product_id,quantity,sale_price_snapshot_vnd,cost_price_snapshot_vnd,product_title_snapshot,product_version_snapshot,effective_sellable_snapshot,owner_telegram_snapshot,total_snapshot_vnd,payment_expires_at,payment_mode,sales_channel,payment_provider,payment_currency,supplier_product_snapshot,supplier_id,supplier_offer_id,supplier_purchase_snapshot) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,true,$10,$11,$12,$13,$14,'PAYOS','VND',$15,$16,$17,$18)`,
        [
          oid,
          publicCode,
          cid,
          snapshot.shopId,
          quantity,
          snapshot.unitPriceVnd,
          snapshot.costVnd,
          snapshot.title,
          snapshot.version,
          user,
          Number(total),
          expires,
          this.mode(),
          this.channel(),
          snapshot.supplierProductId,
          snapshot.supplierId || 'sumistore',
          snapshot.supplierOfferId || null,
          JSON.stringify(snapshot.supplierId === 'canboso'
            ? {
                version: 2,
                productType: snapshot.productType,
                purchaseRequirements: snapshot.purchaseRequirements || {},
                currency: 'VND',
                amount: String(snapshot.costVnd),
                approved: true,
                inputFingerprint,
                inputs: encryptUtf8(
                  JSON.stringify(validatedInputs || {}),
                  this.options.purchaseInputKeys!.keyring[
                    this.options.purchaseInputKeys!.currentKeyVersion
                  ]!,
                  this.options.purchaseInputKeys!.currentKeyVersion,
                  `checkout-inputs:${oid}:${user}`,
                ),
              }
            : {}),
        ],
      );
      const merchantFingerprint = this.merchantFingerprint();
      const orderCode = (
        await c.query('SELECT reserve_payos_order_code($1,$2) AS n', [
          merchantFingerprint,
          this.mode(),
        ])
      ).rows[0]!.n;
      const pid = (
        await c.query(
          "INSERT INTO payments(order_id,provider,payos_order_code,amount_vnd,currency,status) VALUES($1,'PAYOS',$2,$3,'VND','PENDING') RETURNING id",
          [oid, orderCode, Number(total)],
        )
      ).rows[0]!.id;
      const intent = (
        await c.query(
          "INSERT INTO payment_intents(order_id,payment_id,idempotency_key,callback_token,product_token,status,mode,sales_channel,payment_provider,currency,order_code,merchant_fingerprint,create_outcome,reconcile_lease_until) VALUES($1,$2,$3,$4,$5,'CREATE_PENDING',$7,$8,'PAYOS','VND',$6,$9,'RESERVED',$10) RETURNING id",
          [
            oid,
            pid,
            idempotency,
            randomBytes(18).toString('base64url'),
            productToken,
            orderCode,
            this.mode(),
            this.channel(),
            merchantFingerprint,
            new Date(this.now().getTime() + 60_000),
          ],
        )
      ).rows[0]!;
      await this.audit(
        c,
        intent.id,
        `create:${intent.id}`,
        'CREATE_RESERVED',
        null,
        'CREATE_PENDING',
      );
      await c.query('INSERT INTO checkout_request_keys(request_hash,order_id) VALUES($1,$2)', [
        requestHash,
        oid,
      ]);
      if (this.mode() === 'LIVE')
        await c.query(
          snapshot.supplierOfferId
            ? 'INSERT INTO checkout_stock_reservations(order_id,supplier_offer_id,quantity) VALUES($1,$2,$3)'
            : `INSERT INTO checkout_stock_reservations(order_id,supplier_product_id,quantity)
               SELECT $1,id,$3 FROM supplier_products WHERE supplier_product_id=$2`,
          [oid, snapshot.supplierOfferId || snapshot.supplierProductId, quantity],
        );
      return { r: (await c.query(`${select} WHERE i.id=$1`, [intent.id])).rows[0]!, create: true };
    });
    if (reservation.create) return this.createReserved(reservation.r, user);
    return this.checkoutResult(
      await this.status(
        String(reservation.r.callback_token),
        String(reservation.r.owner_telegram_snapshot),
      ),
      false,
    );
  }
  private async availableStock(
    c: Pick<Pool, 'query'>,
    supplierProductId: string,
    remoteStock: number,
    ownOrderId: string | null = null,
    supplierOfferId?: string,
  ) {
    if (supplierOfferId) {
      const row = (
        await c.query(
          `SELECT GREATEST(0,$2::integer-COALESCE(sum(r.quantity)
        FILTER(WHERE r.state='HELD' OR (r.state='CONSUMED' AND r.consumed_at>=o.last_synced_at)),0))::integer AS available
        FROM supplier_offers o LEFT JOIN checkout_stock_reservations r ON r.supplier_offer_id=o.id AND r.order_id IS DISTINCT FROM $3::uuid
        WHERE o.id=$1 GROUP BY o.id`,
          [supplierOfferId, remoteStock, ownOrderId],
        )
      ).rows[0];
      return Number(row?.available || 0);
    }
    const row = (
      await c.query(
        `SELECT GREATEST(0,LEAST(p.stock_qty,$2::integer)-COALESCE(sum(r.quantity)
      FILTER(WHERE r.state='HELD' OR (r.state='CONSUMED' AND r.consumed_at>=p.synced_at)),0))::integer AS available
      FROM supplier_products p LEFT JOIN checkout_stock_reservations r ON r.supplier_product_id=p.id AND r.order_id IS DISTINCT FROM $3::uuid
      WHERE p.supplier_product_id=$1 GROUP BY p.id`,
        [supplierProductId, remoteStock, ownOrderId],
      )
    ).rows[0];
    return Number(row?.available ?? 0);
  }
  async websiteQuote(customerId: string, lines: WebsiteCartLineInput[]): Promise<WebsiteCartQuote> {
    if (!/^[0-9a-f-]{36}$/i.test(customerId)) throw new PaymentError('CUSTOMER_NOT_FOUND', 404);
    if (!Array.isArray(lines) || lines.length < 1 || lines.length > 20)
      throw new PaymentError('INVALID_CART', 400);
    const deduped = new Map<string, number>();
    const lineInputs = new Map<string, PurchaseInputs | undefined>();
    const sourceTerms = new Map<string, string>();
    for (const line of lines) {
      if (
        !/^[0-9a-f-]{36}$/i.test(line.productId) ||
        !Number.isSafeInteger(line.quantity) ||
        line.quantity < 1 ||
        line.quantity > (this.options.customer.quantityMax ?? 100)
      )
        throw new PaymentError('INVALID_QUANTITY', 400);
      const productId = canonicalProductReference(line.productId);
      const parsed = purchaseInputsSchema.optional().safeParse(line.purchaseInputs);
      if (!parsed.success) throw new PaymentError('INVALID_PURCHASE_INPUT', 400);
      const canonical = parsePurchaseInputs(parsed.data);
      if (
        deduped.has(productId) &&
        checkoutInputFingerprint(
          lineInputs.get(productId),
          this.options.customer.callbackSecret,
        ) !== checkoutInputFingerprint(canonical, this.options.customer.callbackSecret)
      )
        throw new PaymentError('CHECKOUT_CONFLICT', 409);
      lineInputs.set(productId, canonical);
      deduped.set(productId, (deduped.get(productId) ?? 0) + line.quantity);
    }
    if (
      [...deduped.values()].some(
        (quantity) => quantity > (this.options.customer.quantityMax ?? 100),
      )
    )
      throw new PaymentError('INVALID_QUANTITY', 400);
    const quoteLines = await this.tx(async (c) => {
      await c.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
      const repository = new CustomerRepository(c, this.options.customer);
      const lines = [] as WebsiteCartQuote['lines'];
      // One MVCC snapshot covers every line and its stock holds.
      for (const [productId, quantity] of [...deduped.entries()].sort(([a], [b]) =>
        a.localeCompare(b),
      )) {
        const snapshot = await repository.checkoutSnapshot(productId, false);
        if (!snapshot) throw new PaymentError('PRODUCT_UNAVAILABLE', 422);
        this.validatedInputs(snapshot, quantity, lineInputs.get(productId));
        sourceTerms.set(productId, this.sourceFingerprint(snapshot));
        // A retry may need a fresh quote after the original response was lost.
        // Its own pending hold must not make the same checkout appear sold out.
        const ownOrder =
          this.mode() === 'LIVE'
            ? (
                await c.query(
                  `SELECT o.id FROM orders o JOIN payment_intents i ON i.order_id=o.id
           WHERE o.customer_id=$1 AND o.store_product_id=$2 AND o.quantity=$3
           AND i.mode='LIVE' AND i.sales_channel='WEBSITE' AND i.superseded_by IS NULL
           AND i.status IN ('CREATE_PENDING','CREATE_UNKNOWN','PENDING','PAYMENT_REVIEW')
           AND i.cancellation_state='NONE' ORDER BY i.created_at DESC LIMIT 1`,
                  [customerId, productId, quantity],
                )
              ).rows[0]?.id
            : null;
        const stock =
          this.mode() === 'LIVE'
            ? await this.availableStock(
                c,
                snapshot.supplierProductId,
                snapshot.stockQty,
                ownOrder ?? null,
                snapshot.supplierOfferId,
              )
            : snapshot.stockQty;
        if (quantity > stock) throw new PaymentError('QUANTITY_UNAVAILABLE', 422);
        const lineTotal = BigInt(snapshot.unitPriceVnd) * BigInt(quantity);
        if (lineTotal > BigInt(Number.MAX_SAFE_INTEGER))
          throw new PaymentError('AMOUNT_OUT_OF_RANGE', 422);
        lines.push({
          productId,
          title: snapshot.title,
          quantity,
          unitPriceVnd: snapshot.unitPriceVnd,
          lineTotalVnd: Number(lineTotal),
          availableStock: stock,
          version: snapshot.version,
        });
      }
      return lines;
    });
    const total = quoteLines.reduce((sum, line) => sum + line.lineTotalVnd, 0);
    if (!Number.isSafeInteger(total)) throw new PaymentError('AMOUNT_OUT_OF_RANGE', 422);
    const now = this.now();
    const expiresAt = now.getTime() + 30_000;
    const singleLine = quoteLines.length === 1 ? quoteLines[0] : undefined;
    const quotePayload = singleLine
      ? Buffer.from(
          JSON.stringify({
            customerId: customerId.toLowerCase(),
            productId: singleLine.productId,
            quantity: singleLine.quantity,
            unitPriceVnd: singleLine.unitPriceVnd,
            version: singleLine.version,
            expiresAt,
            inputFingerprint: checkoutInputFingerprint(
              lineInputs.get(singleLine.productId),
              this.options.customer.callbackSecret,
            ),
            sourceFingerprint: sourceTerms.get(singleLine.productId),
          }),
        ).toString('base64url')
      : undefined;
    return {
      currency: 'VND',
      lines: quoteLines,
      totalVnd: total,
      quotedAt: now.toISOString(),
      expiresAt: new Date(expiresAt).toISOString(),
      ...(quotePayload
        ? { quoteToken: `${quotePayload}.${this.quoteSignature(quotePayload)}` }
        : {}),
      checkoutAllowed: quoteLines.length === 1,
      checkoutBlockReason: quoteLines.length === 1 ? null : 'MULTI_ITEM_CHECKOUT_UNSUPPORTED',
    };
  }
  async websiteCheckout(
    customerId: string,
    productId: string,
    idempotencyKey: string,
    quantity: number,
    quoteToken?: string,
    purchaseInputs?: PurchaseInputs,
  ) {
    if (!/^[0-9a-f-]{36}$/i.test(customerId)) throw new PaymentError('CUSTOMER_NOT_FOUND', 404);
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(idempotencyKey))
      throw new PaymentError('INVALID_IDEMPOTENCY_KEY', 400);
    const quoted = quoteToken
      ? this.verifyQuote(quoteToken, customerId, productId, quantity, purchaseInputs)
      : undefined;
    return this.checkout(
      canonicalProductReference(productId),
      websiteCheckoutOwner(customerId),
      idempotencyKey,
      quantity,
      undefined,
      customerId,
      quoted,
      purchaseInputs,
    );
  }
  private quoteSignature(payload: string) {
    return createHmac('sha256', this.options.customer.callbackSecret)
      .update(`website-quote:v1:${payload}`)
      .digest('base64url');
  }
  private sourceFingerprint(
    snapshot: NonNullable<Awaited<ReturnType<CustomerRepository['checkoutSnapshot']>>>,
  ) {
    return createHmac('sha256', this.options.customer.callbackSecret)
      .update(
        JSON.stringify({
          supplier: snapshot.supplierId || 'sumistore',
          offer: snapshot.supplierOfferId || null,
          product: snapshot.supplierProductId,
          productType: snapshot.productType || 'account',
          requirements: snapshot.purchaseRequirements || {},
          costVnd: snapshot.costVnd,
        }),
      )
      .digest('hex');
  }
  private validatedInputs(
    snapshot: NonNullable<Awaited<ReturnType<CustomerRepository['checkoutSnapshot']>>>,
    quantity: number,
    inputs: PurchaseInputs | undefined,
  ) {
    const result = validatePurchaseInputs(
      {
        supplierId: snapshot.supplierId || 'sumistore',
        externalProductId: snapshot.supplierProductId,
        productType: snapshot.productType,
        purchaseRequirements: snapshot.purchaseRequirements,
        quantity,
      },
      inputs,
    );
    if (!result.ok) throw new PaymentError(result.code, 422);
    if (snapshot.supplierId === 'canboso') {
      // A source price is not evidence for a selectable month's total. Keep
      // this blocked until a separately verified pricing contract exists.
      if (
        snapshot.supplierProductId === 'slot_chatgpt_business' ||
        snapshot.purchaseRequirements?.slotMonths ||
        inputs?.slotMonths !== undefined
      )
        throw new PaymentError('CANBOSO_VARIANT_PRICE_UNVERIFIED', 422);
      if (!this.options.canbosoPurchaseEnabled)
        throw new PaymentError('CANBOSO_PURCHASE_DISABLED', 503);
      if (!this.options.purchaseInputKeys)
        throw new PaymentError('PURCHASE_INPUT_ENCRYPTION_UNAVAILABLE', 503);
    }
    return result.inputs;
  }
  private verifyQuote(
    token: string,
    customerId: string,
    productId: string,
    quantity: number,
    inputs?: PurchaseInputs,
  ) {
    try {
      if (token.length > 2048) throw new Error();
      const [payload, signature, extra] = token.split('.');
      if (!payload || !signature || extra) throw new Error();
      const actual = Buffer.from(signature);
      const expected = Buffer.from(this.quoteSignature(payload));
      if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
        throw new Error();
      const quote = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
      if (
        quote.customerId !== customerId.toLowerCase() ||
        quote.productId !== canonicalProductReference(productId) ||
        quote.quantity !== quantity ||
        (quote.inputFingerprint !== undefined &&
          quote.inputFingerprint !==
            checkoutInputFingerprint(inputs, this.options.customer.callbackSecret)) ||
        !Number.isSafeInteger(quote.unitPriceVnd) ||
        quote.unitPriceVnd <= 0 ||
        !Number.isSafeInteger(quote.version) ||
        !Number.isSafeInteger(quote.expiresAt)
      )
        throw new Error();
      return quote as {
        unitPriceVnd: number;
        version: number;
        expiresAt: number;
        inputFingerprint?: string;
        sourceFingerprint?: string;
      };
    } catch {
      throw new PaymentError('INVALID_QUOTE', 400);
    }
  }
  private async createReserved(r: Row, user: string): Promise<PaymentView> {
    let linkCreated = false;
    {
      this.emitPayos('payment.code.reserved', {
        operation: 'reserve_order_code',
        orderCode: r.order_code,
        intentId: r.id,
        orderId: r.order_id,
        outcome: 'LOCAL_INTENT_CREATED',
      });
      const startedAt = performance.now();
      this.emitPayos('payos.create.requested', {
        operation: 'create_payment_link',
        orderCode: r.order_code,
        intentId: r.id,
        orderId: r.order_id,
        durationMs: 0,
      });
      try {
        const result = await this.provider.create({
          orderCode: Number(r.order_code),
          amount: Number(r.total_snapshot_vnd),
          description: String(r.public_code),
          returnUrl: this.options.returnUrl ?? 'https://example.invalid/payment-return',
          cancelUrl: this.options.cancelUrl ?? 'https://example.invalid/payment-cancel',
          expiredAt: Math.floor(new Date(r.payment_expires_at).getTime() / 1000),
        });
        if (
          result.orderCode !== Number(r.order_code) ||
          result.amount !== Number(r.total_snapshot_vnd) ||
          (this.mode() === 'LIVE'
            ? !payosDescriptionMatches(result.description, String(r.public_code))
            : result.description !== String(r.public_code)) ||
          (this.mode() === 'TEST' && !result.qrCode.startsWith('TEST_ONLY|')) ||
          (this.mode() === 'LIVE' && /TEST_ONLY|MOCK_NOT_A_PAYMENT/i.test(result.qrCode)) ||
          !result.qrCode ||
          Buffer.byteLength(result.qrCode, 'utf8') > 2048 ||
          !result.paymentLinkId ||
          result.paymentLinkId.length > 128
        )
          throw new Error('INVALID_LINK_RESPONSE');
        const linkUrl = new URL(result.checkoutUrl);
        if (
          (this.mode() === 'TEST' && linkUrl.origin !== 'https://example.invalid') ||
          linkUrl.protocol !== 'https:' ||
          linkUrl.username ||
          linkUrl.password
        )
          throw new Error('INVALID_LINK_URL');
        await this.tx(async (c) => {
          const current = await this.owned(String(r.callback_token), user, c, true);
          // A signed webhook can arrive before create returns. Preserve captured state and association.
          if (
            current.payos_payment_link_id &&
            current.payos_payment_link_id !== result.paymentLinkId
          )
            throw new Error('LINK_ID_MISMATCH');
          await c.query('UPDATE payments SET payos_payment_link_id=$2 WHERE id=$1', [
            r.payment_id,
            result.paymentLinkId,
          ]);
          await c.query(
            "UPDATE payment_intents SET qr_payload=$2,checkout_url=$3,transfer_description=$4,create_outcome='LINK_CREATED',reconcile_lease_until=NULL,status=CASE WHEN status IN ('CREATE_PENDING','CREATE_UNKNOWN') THEN 'PENDING' ELSE status END WHERE id=$1",
            [r.id, result.qrCode, result.checkoutUrl, result.description],
          );
          await this.audit(
            c,
            r.id,
            `link:${r.id}`,
            'LINK_CREATED',
            current.status,
            ['CREATE_PENDING', 'CREATE_UNKNOWN'].includes(current.status)
              ? 'PENDING'
              : current.status,
          );
        });
        this.emitPayos('payos.create.response_received', {
          operation: 'create_payment_link',
          orderCode: r.order_code,
          durationMs: performance.now() - startedAt,
          outcome: 'PAYOS_LINK_CREATED',
          reconciliationNeeded: false,
        });
        linkCreated = true;
      } catch (error) {
        const reason = error instanceof PayosCreateError ? error.stage : 'VALIDATION_OR_STORAGE';
        const diagnostics =
          error instanceof PayosCreateError
            ? error.diagnostics
            : error instanceof PayosProviderError
              ? error.diagnostics
              : {
                  failureCategory: 'PROVIDER_SDK_ERROR' as const,
                  providerCode: null,
                  providerDescSafe: null,
                  httpStatus: null,
                  networkCauseCode: null,
                  phase: 'request' as const,
                  outcome: 'unknown' as const,
                  reconciliationNeeded: true,
                  isOutcomeAmbiguous: true,
                  sdkErrorName: null,
                };
        this.emitPayos('payos.create.failed', {
          operation: 'create_payment_link',
          orderCode: r.order_code,
          durationMs: performance.now() - startedAt,
          ...(diagnostics ? { diagnostics } : {}),
          outcome:
            diagnostics.providerCode === '231'
              ? 'PAYOS_ALREADY_EXISTS'
              : diagnostics.isOutcomeAmbiguous
                ? 'PAYMENT_UNKNOWN'
                : 'FAILED',
          reconciliationNeeded:
            diagnostics.providerCode === '231' || diagnostics.reconciliationNeeded,
        });
        // Ambiguous create result remains durable. Never retry POST on a second click.
        await this.tx(async (c) => {
          const current = await this.owned(String(r.callback_token), user, c, true);
          const definitiveRejection =
            diagnostics.providerCode !== '231' &&
            diagnostics.outcome === 'rejected' &&
            !diagnostics.isOutcomeAmbiguous;
          const nextStatus =
            definitiveRejection && ['CREATE_PENDING', 'CREATE_UNKNOWN'].includes(current.status)
              ? 'FAILED'
              : current.status === 'CREATE_PENDING'
                ? 'CREATE_UNKNOWN'
                : current.status;
          if (definitiveRejection && ['CREATE_PENDING', 'CREATE_UNKNOWN'].includes(current.status))
            await c.query(
              "UPDATE payment_intents SET status='FAILED',create_outcome='REJECTED',reconcile_lease_until=NULL WHERE id=$1 AND status IN ('CREATE_PENDING','CREATE_UNKNOWN')",
              [r.id],
            );
          else if (current.status === 'CREATE_PENDING')
            await c.query(
              "UPDATE payment_intents SET status='CREATE_UNKNOWN',create_outcome='UNKNOWN' WHERE id=$1 AND status='CREATE_PENDING'",
              [r.id],
            );
          else if (current.status === 'CREATE_UNKNOWN')
            await this.audit(
              c,
              r.id,
              `unknown:${r.id}`,
              'CREATE_UNKNOWN',
              'CREATE_UNKNOWN',
              'CREATE_UNKNOWN',
            );
          await this.audit(
            c,
            r.id,
            `create-failure:${r.id}`,
            `CREATE_FAILURE_${reason}`,
            current.status,
            nextStatus,
          );
          if (!definitiveRejection && current.status !== 'PAID')
            await c.query(
              'UPDATE payment_intents SET create_outcome=$2,reconcile_lease_until=NULL WHERE id=$1',
              [r.id, diagnostics.providerCode === '231' ? 'ALREADY_EXISTS' : 'UNKNOWN'],
            );
        });
        if (
          this.mode() === 'LIVE' &&
          (diagnostics.providerCode === '231' || diagnostics.isOutcomeAmbiguous)
        ) {
          const reconciled = await this.reconcileCreate(String(r.callback_token), user);
          return this.checkoutResult(reconciled, false);
        }
      }
    }
    return this.checkoutResult(await this.status(String(r.callback_token), user), linkCreated);
  }
  private checkoutResult(view: PaymentView, created: boolean): PaymentView {
    const checkoutOutcome =
      view.checkoutOutcome ??
      (view.status === 'PENDING'
        ? created
          ? 'PAYOS_LINK_CREATED'
          : 'PAYOS_LINK_REUSED'
        : view.status === 'PAID'
          ? 'VERIFIED_PAYMENT_RECORDED'
          : view.status === 'CREATE_PENDING'
            ? 'LOCAL_INTENT_CREATED'
            : view.status === 'CREATE_UNKNOWN'
              ? 'PAYMENT_UNKNOWN'
              : view.status === 'PAYMENT_REVIEW'
                ? 'RECONCILE_REQUIRED'
                : 'FAILED');
    this.emitPayos('payment.checkout.completed', {
      operation: 'checkout',
      outcome: checkoutOutcome,
      reconciliationNeeded: ['PAYMENT_UNKNOWN', 'RECONCILE_REQUIRED'].includes(checkoutOutcome),
    });
    return { ...view, checkoutOutcome };
  }
  /** Requires a row lock. Never rewrites captured history or queues fulfillment. */
  private async manualReview(c: PoolClient, r: Row, reason: string) {
    if (r.status === 'PAID') return;
    await c.query(
      "UPDATE payment_intents SET status='PAYMENT_REVIEW',create_outcome='NEEDS_MANUAL_RECONCILIATION',reconcile_lease_until=NULL WHERE id=$1",
      [r.id],
    );
    await c.query(
      "UPDATE orders SET payment_state='PAYMENT_RECONCILING' WHERE id=$1 AND payment_state IN ('PENDING_PAYMENT','PAYMENT_EXPIRED','PAYMENT_MISMATCH')",
      [r.order_id],
    );
    await c.query("UPDATE payments SET status='RECONCILING' WHERE id=$1 AND status<>'PAID'", [
      r.payment_id,
    ]);
    await this.audit(c, r.id, `manual:${r.id}:${reason}`, reason, r.status, 'PAYMENT_REVIEW');
  }
  private remoteBindingMatches(r: Row, fact: PayosFact) {
    return (
      Number(r.order_code) === fact.orderCode &&
      fact.currency === 'VND' &&
      fact.linkAmount === Number(r.total_snapshot_vnd) &&
      Boolean(r.payos_payment_link_id) &&
      r.payos_payment_link_id === fact.linkId &&
      (!r.merchant_fingerprint || r.merchant_fingerprint === this.provider.merchantFingerprint)
    );
  }
  private collisionCanBeReissued(r: Row, fact: PayosFact) {
    const remoteTime = Date.parse(String(fact.createdAt));
    const reservedTime = new Date(r.created_at).getTime();
    const remoteOrder = fact.description?.match(/^(?:[A-Za-z0-9]{1,32} )?(SS[A-F0-9]{16})$/)?.[1];
    return (
      r.status === 'CREATE_UNKNOWN' &&
      !r.superseded_by &&
      r.create_outcome === 'ALREADY_EXISTS' &&
      r.attempt_no < 3 &&
      r.payment_state === 'PENDING_PAYMENT' &&
      r.purchase_state === 'NOT_QUEUED' &&
      r.fulfillment_state === 'NOT_READY' &&
      r.refund_state === 'NONE' &&
      r.cancellation_state === 'NONE' &&
      new Date(r.payment_expires_at) > this.now() &&
      fact.orderCode === Number(r.order_code) &&
      fact.currency === 'VND' &&
      fact.signedMerchantFingerprint === this.merchantFingerprint() &&
      r.merchant_fingerprint === fact.signedMerchantFingerprint &&
      ['EXPIRED', 'CANCELED'].includes(fact.status) &&
      fact.amount === 0 &&
      fact.transactionCount === 0 &&
      Number.isFinite(remoteTime) &&
      remoteTime > 0 &&
      remoteTime < reservedTime - 24 * 60 * 60 * 1000 &&
      reservedTime <= this.now().getTime() + 60_000 &&
      Boolean(remoteOrder) &&
      remoteOrder !== r.public_code &&
      Boolean(fact.linkId) &&
      !r.payos_payment_link_id &&
      !r.qr_payload &&
      !r.checkout_url
    );
  }
  /** Called under the original intent/order lock. Commit replacement before POST. */
  private async reserveReplacement(c: PoolClient, current: Row, fact: PayosFact): Promise<Row> {
    const id = randomUUID();
    const code = (
      await c.query('SELECT reserve_payos_order_code($1,$2) AS n', [
        this.merchantFingerprint(),
        this.mode(),
      ])
    ).rows[0]!.n;
    await c.query(
      "UPDATE payment_intents SET status='FAILED',create_outcome='REJECTED',superseded_by=$2,reconcile_lease_until=NULL WHERE id=$1",
      [current.id, id],
    );
    await c.query("UPDATE payments SET status='EXPIRED' WHERE id=$1 AND status='PENDING'", [
      current.payment_id,
    ]);
    const payment = (
      await c.query(
        "INSERT INTO payments(order_id,provider,payos_order_code,amount_vnd,currency,status) VALUES($1,'PAYOS',$2,$3,'VND','PENDING') RETURNING id",
        [current.order_id, code, current.total_snapshot_vnd],
      )
    ).rows[0]!;
    await c.query(
      `INSERT INTO payment_intents(id,order_id,payment_id,idempotency_key,callback_token,product_token,mode,sales_channel,order_code,merchant_fingerprint,create_outcome,reconcile_lease_until,attempt_no,supersedes_intent_id)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'RESERVED',$11,$12,$13)`,
      [
        id,
        current.order_id,
        payment.id,
        current.idempotency_key,
        randomBytes(18).toString('base64url'),
        current.product_token,
        this.mode(),
        this.channel(),
        code,
        this.merchantFingerprint(),
        new Date(this.now().getTime() + 60_000),
        current.attempt_no + 1,
        current.id,
      ],
    );
    await this.audit(
      c,
      current.id,
      `collision:${current.id}`,
      'HISTORICAL_231_COLLISION',
      current.status,
      'FAILED',
      JSON.stringify([fact.linkId, fact.createdAt, fact.description, fact.status]),
    );
    await this.audit(c, id, `create:${id}`, 'CREATE_RESERVED', null, 'CREATE_PENDING');
    return (await c.query(`${select} WHERE i.id=$1`, [id])).rows[0]!;
  }
  /** One GET per durable claim, at most three attempts across all processes.
   * A remote orderCode/amount match alone is deliberately insufficient. */
  private async reconcileCreate(token: string, user: string): Promise<PaymentView> {
    const claim = await this.tx(async (c) => {
      const r = await this.owned(token, user, c, true);
      if (['PAID', 'PAYMENT_REVIEW', 'FAILED', 'CANCELED', 'EXPIRED'].includes(r.status))
        return null;
      if (r.reconcile_lease_until && new Date(r.reconcile_lease_until) > this.now()) return null;
      if (r.reconcile_after && new Date(r.reconcile_after) > this.now()) return null;
      if (r.reconcile_attempts >= 3) {
        await this.manualReview(c, r, 'NEEDS_MANUAL_RECONCILIATION');
        return null;
      }
      const attempt = Number(r.reconcile_attempts) + 1;
      await c.query(
        "UPDATE payment_intents SET status=CASE WHEN status='CREATE_PENDING' THEN 'CREATE_UNKNOWN' ELSE status END,reconcile_attempts=$2,reconcile_lease_until=$3 WHERE id=$1",
        [r.id, attempt, new Date(this.now().getTime() + 60_000)],
      );
      return { r, attempt };
    });
    if (!claim) return this.status(token, user);
    const { r, attempt } = claim;
    const startedAt = performance.now();
    let fact: PayosFact;
    try {
      fact = await this.provider.get(Number(r.order_code));
      this.emitPayos('payos.get.completed', {
        operation: 'lookup_payment_link',
        orderCode: r.order_code,
        intentId: r.id,
        orderId: r.order_id,
        durationMs: performance.now() - startedAt,
        outcome: fact.status,
        reconciliationNeeded: true,
      });
    } catch (error) {
      const diagnostics = error instanceof PayosProviderError ? error.diagnostics : undefined;
      this.emitPayos('payos.get.completed', {
        operation: 'lookup_payment_link',
        orderCode: r.order_code,
        intentId: r.id,
        durationMs: performance.now() - startedAt,
        ...(diagnostics ? { diagnostics } : {}),
        outcome: 'PAYMENT_UNKNOWN',
        reconciliationNeeded: true,
      });
      await this.tx(async (c) => {
        const current = await this.owned(token, user, c, true);
        if (current.status === 'PAID' || current.reconcile_attempts !== attempt) return;
        // 101 after 231 can be eventual consistency. 401 is not retryable;
        // timeouts, 429 and malformed responses consume the same bounded budget.
        if (attempt >= 3 || diagnostics?.httpStatus === 401 || diagnostics?.httpStatus === 403)
          await this.manualReview(c, current, 'NEEDS_MANUAL_RECONCILIATION');
        else
          await c.query(
            'UPDATE payment_intents SET reconcile_lease_until=NULL,reconcile_after=$2 WHERE id=$1',
            [r.id, new Date(this.now().getTime() + [1000, 5000, 30000][attempt - 1]!)],
          );
        await this.audit(
          c,
          r.id,
          `recheck:${r.id}:${attempt}`,
          'RECONCILE_DEFERRED',
          current.status,
          attempt >= 3 ? 'PAYMENT_REVIEW' : current.status,
        );
      });
      this.emitPayos('payment.reconcile.result', {
        operation: 'lookup_payment_link',
        orderCode: r.order_code,
        intentId: r.id,
        outcome: 'RECONCILE_REQUIRED',
        reconciliationNeeded: true,
      });
      return this.status(token, user);
    }
    let outcome = 'RECONCILE_REQUIRED';
    let replacement: Row | undefined;
    await this.tx(async (c) => {
      const current = await this.owned(token, user, c, true);
      if (current.status === 'PAID') {
        outcome = 'VERIFIED_PAYMENT_RECORDED';
        return;
      }
      if (
        current.reconcile_attempts !== attempt ||
        current.superseded_by ||
        current.status !== 'CREATE_UNKNOWN'
      )
        return;
      if (!this.remoteBindingMatches(current, fact)) {
        if (this.collisionCanBeReissued(current, fact)) {
          replacement = await this.reserveReplacement(c, current, fact);
          outcome = 'PAYOS_COLLISION_RECOVERED';
          return;
        }
        await this.manualReview(
          c,
          current,
          current.create_outcome === 'ALREADY_EXISTS'
            ? 'PAYMENT_ORDER_CODE_COLLISION'
            : 'PAYMENT_OWNERSHIP_UNPROVEN',
        );
        return;
      }
      if (
        fact.status === 'PENDING' &&
        current.qr_payload &&
        current.checkout_url &&
        new Date(current.payment_expires_at) > this.now() &&
        current.status === 'CREATE_UNKNOWN'
      ) {
        await c.query(
          "UPDATE payment_intents SET status='PENDING',create_outcome='LINK_CREATED',reconcile_lease_until=NULL,reconcile_after=NULL WHERE id=$1",
          [r.id],
        );
        await this.audit(
          c,
          r.id,
          `recovered:${r.id}`,
          'LINK_RECONCILED',
          current.status,
          'PENDING',
        );
        outcome = 'PAYOS_LINK_REUSED';
      } else {
        // GET has no guaranteed checkoutUrl/QR. A paid GET is signed but cannot
        // substitute for the verified webhook required by fulfillment.
        await this.manualReview(
          c,
          current,
          fact.status === 'PAID'
            ? 'VERIFIED_PAYMENT_WEBHOOK_REQUIRED'
            : fact.status === 'PENDING'
              ? 'PAYMENT_QR_RECOVERY_REQUIRED'
              : 'PROVIDER_REVIEW',
        );
      }
    });
    if (replacement) {
      const view = await this.createReserved(replacement, user);
      this.emitPayos('payos.collision.recovered', {
        operation: 'reissue_payment_link',
        intentId: replacement.id,
        orderId: replacement.order_id,
        outcome:
          view.status === 'PENDING' ? 'PAYOS_COLLISION_RECOVERED' : 'RECONCILIATION_REQUIRED',
        reconciliationNeeded: view.status !== 'PENDING',
      });
      return {
        ...view,
        checkoutOutcome:
          view.status === 'PENDING' ? ('PAYOS_COLLISION_RECOVERED' as const) : 'RECONCILE_REQUIRED',
      };
    }
    this.emitPayos('payment.reconcile.result', {
      operation: 'lookup_payment_link',
      orderCode: r.order_code,
      intentId: r.id,
      outcome,
      reconciliationNeeded: outcome === 'RECONCILE_REQUIRED',
    });
    return this.status(token, user);
  }
  async status(token: string, user: string): Promise<PaymentView> {
    this.allow(user);
    await this.expireDue();
    return this.view(await this.owned(token, user));
  }
  async websiteStatus(token: string): Promise<PaymentView> {
    if (!this.publicWebsiteCheckoutEnabled)
      throw new PaymentError('WEBSITE_CHECKOUT_UNAVAILABLE', 503);
    if (!/^[A-Za-z0-9_-]{24}$/.test(token)) throw new PaymentError('PAYMENT_NOT_FOUND', 404);
    await this.expireDue();
    const row = (
      await this.pool.query(`${select} WHERE i.callback_token=$1 AND i.sales_channel='WEBSITE'`, [
        token,
      ])
    ).rows[0];
    if (!row) throw new PaymentError('PAYMENT_NOT_FOUND', 404);
    return this.view(row);
  }
  async websiteStatusForCustomer(token: string, customerId: string): Promise<PaymentView> {
    if (!this.publicWebsiteCheckoutEnabled)
      throw new PaymentError('WEBSITE_CHECKOUT_UNAVAILABLE', 503);
    customerId = customerId.toLowerCase();
    if (!/^[A-Za-z0-9_-]{24}$/.test(token) || !/^[0-9a-f-]{36}$/i.test(customerId))
      throw new PaymentError('PAYMENT_NOT_FOUND', 404);
    await this.expireDue();
    const row = (
      await this.pool.query(
        `${select} WHERE i.callback_token=$1 AND i.sales_channel='WEBSITE' AND o.customer_id=$2::uuid`,
        [token, customerId],
      )
    ).rows[0];
    if (!row) throw new PaymentError('PAYMENT_NOT_FOUND', 404);
    if (await this.claimStatusCheck(row))
      return this.check(token, String(row.owner_telegram_snapshot));
    return this.view(row);
  }
  private async claimStatusCheck(r: Row) {
    if (
      this.mode() !== 'LIVE' ||
      !['CREATE_PENDING', 'CREATE_UNKNOWN', 'PENDING'].includes(r.status)
    )
      return false;
    const result = await this.pool.query(
      `UPDATE payment_intents SET status_check_after=$3
      WHERE id=$1 AND status IN ('CREATE_PENDING','CREATE_UNKNOWN','PENDING')
      AND created_at<=$2::timestamptz-interval '15 seconds'
      AND (status_check_after IS NULL OR status_check_after<=$2)
      AND (reconcile_lease_until IS NULL OR reconcile_lease_until<=$2)
      AND (reconcile_after IS NULL OR reconcile_after<=$2) RETURNING id`,
      [r.id, this.now(), new Date(this.now().getTime() + 30_000)],
    );
    return Boolean(result.rowCount);
  }
  async recoverPending(limit = 20) {
    if (!this.enabled || this.mode() !== 'LIVE') return 0;
    if (!Number.isInteger(limit) || limit < 1 || limit > 100)
      throw new PaymentError('INVALID_DRAIN_LIMIT');
    const rows = (
      await this.pool.query(
        `${select} WHERE i.mode=$1 AND i.sales_channel=$2
      AND i.superseded_by IS NULL AND i.status IN ('CREATE_PENDING','CREATE_UNKNOWN','PENDING')
      AND (i.status_check_after IS NULL OR i.status_check_after<=$3)
      ORDER BY i.status_check_after NULLS FIRST,i.created_at LIMIT $4`,
        [this.mode(), this.channel(), this.now(), limit],
      )
    ).rows;
    let count = 0;
    for (const row of rows) {
      if (!(await this.claimStatusCheck(row))) continue;
      try {
        await this.check(String(row.callback_token), String(row.owner_telegram_snapshot));
      } catch {
        this.log(
          'warn',
          { event: 'payment.recovery.deferred', intentId: row.id },
          'payment recovery deferred',
        );
      }
      count++;
    }
    return count;
  }
  /**
   * Read the active website attempt for an owned order without accepting a
   * callback token from the browser. This is deliberately read-only: it runs
   * expiry reconciliation and returns the same authoritative PaymentView used
   * by the checkout page, but never creates or replaces an attempt.
   */
  async websiteStatusForCustomerOrder(
    publicCode: string,
    customerId: string,
  ): Promise<PaymentView> {
    if (!this.publicWebsiteCheckoutEnabled)
      throw new PaymentError('WEBSITE_CHECKOUT_UNAVAILABLE', 503);
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(publicCode) || !/^[0-9a-f-]{36}$/i.test(customerId))
      throw new PaymentError('PAYMENT_NOT_FOUND', 404);
    await this.expireDue();
    const row = (
      await this.pool.query(
        `${select} WHERE o.public_code=$1 AND o.customer_id=$2::uuid AND i.sales_channel='WEBSITE' AND i.superseded_by IS NULL`,
        [publicCode, customerId],
      )
    ).rows[0];
    if (!row) throw new PaymentError('PAYMENT_NOT_FOUND', 404);
    return this.view(row);
  }
  async qr(token: string, user: string): Promise<string | null> {
    const r = await this.owned(token, user);
    return r.status === 'PENDING' &&
      r.cancellation_state === 'NONE' &&
      r.create_outcome !== 'UNKNOWN' &&
      new Date(r.payment_expires_at) > this.now() &&
      r.qr_payload
      ? String(r.qr_payload)
      : null;
  }
  async expireDue() {
    return this.tx(async (c) => {
      const rows = (
        await c.query(
          `${select} WHERE i.status IN ('CREATE_PENDING','CREATE_UNKNOWN','PENDING')
            AND i.cancellation_state='NONE'
            AND NOT (i.mode='LIVE' AND i.status IN ('CREATE_PENDING','CREATE_UNKNOWN'))
            AND o.payment_expires_at<=$1 FOR UPDATE OF i,o,p SKIP LOCKED LIMIT 100`,
          [this.now()],
        )
      ).rows;
      for (const r of rows) {
        await c.query("UPDATE payment_intents SET status='EXPIRED' WHERE id=$1", [r.id]);
        await c.query(
          "UPDATE orders SET payment_state='PAYMENT_EXPIRED' WHERE id=$1 AND payment_state='PENDING_PAYMENT'",
          [r.order_id],
        );
        await c.query("UPDATE payments SET status='EXPIRED' WHERE id=$1 AND status='PENDING'", [
          r.payment_id,
        ]);
        await this.audit(c, r.id, `expired:${r.id}`, 'EXPIRED', r.status, 'EXPIRED');
        await this.notice(c, r.id, 'EXPIRED');
      }
      return rows.length;
    });
  }
  async check(token: string, user: string): Promise<PaymentView> {
    const r = await this.owned(token, user);
    if (['PENDING', 'UNKNOWN'].includes(r.cancellation_state)) {
      await this.recoverCancellation(String(r.id));
      return this.status(token, user);
    }
    if (this.mode() === 'LIVE' && ['CREATE_PENDING', 'CREATE_UNKNOWN'].includes(r.status))
      return this.reconcileCreate(token, user);
    if (['PAID', 'PAYMENT_REVIEW', 'FAILED', 'EXPIRED', 'CANCELED'].includes(r.status))
      return this.status(token, user);
    const startedAt = performance.now();
    this.emitPayos('payos.reconcile.started', {
      operation: 'lookup_payment_link',
      orderCode: r.order_code,
      durationMs: 0,
    });
    let fact: PayosFact | undefined;
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        fact = await this.provider.get(Number(r.order_code));
        break;
      } catch (error) {
        lastError = error;
        if (attempt === 1) {
          const diagnostics = error instanceof PayosProviderError ? error.diagnostics : undefined;
          this.emitPayos('payos.lookup.failed', {
            operation: 'lookup_payment_link',
            orderCode: r.order_code,
            durationMs: performance.now() - startedAt,
            ...(diagnostics ? { diagnostics } : {}),
            outcome: 'failed',
            reconciliationNeeded: true,
          });
          // A provider NOT_FOUND/business response is a lookup result only. It
          // never proves that another order's create request was absent.
          if (diagnostics?.providerCode === '101' && diagnostics.outcome === 'rejected')
            return this.status(token, user);
          this.emitPayos('payos.reconcile.deferred', {
            operation: 'lookup_payment_link',
            orderCode: r.order_code,
            durationMs: performance.now() - startedAt,
            ...(diagnostics ? { diagnostics } : {}),
            outcome: 'unknown',
            reconciliationNeeded: true,
          });
          throw new PaymentError('PROVIDER_STATUS_UNAVAILABLE', 503);
        }
        const diagnostics = error instanceof PayosProviderError ? error.diagnostics : undefined;
        if (diagnostics?.outcome === 'rejected') {
          this.emitPayos('payos.lookup.failed', {
            operation: 'lookup_payment_link',
            orderCode: r.order_code,
            durationMs: performance.now() - startedAt,
            diagnostics,
            outcome: 'rejected',
            reconciliationNeeded: false,
          });
          if (diagnostics.providerCode === '101') return this.status(token, user);
          throw new PaymentError('PROVIDER_STATUS_REJECTED', 422);
        }
      }
    }
    if (!fact && lastError) throw new PaymentError('PROVIDER_STATUS_UNAVAILABLE', 503);
    if (fact) {
      this.emitPayos('payos.get.completed', {
        operation: 'lookup_payment_link',
        orderCode: r.order_code,
        durationMs: performance.now() - startedAt,
        outcome: fact.status === 'PAYMENT_REVIEW' ? 'review' : fact.status.toLowerCase(),
        reconciliationNeeded: this.mode() === 'LIVE' && fact.status === 'PAID',
      });
    }
    if (fact && this.mode() === 'LIVE') {
      const current = await this.owned(token, user);
      if (!this.remoteBindingMatches(current, fact)) {
        await this.tx(async (c) =>
          this.manualReview(
            c,
            await this.owned(token, user, c, true),
            'PAYMENT_ORDER_CODE_COLLISION',
          ),
        );
        this.emitPayos('payment.reconcile.result', {
          operation: 'lookup_payment_link',
          orderCode: r.order_code,
          intentId: r.id,
          outcome: 'RECONCILE_REQUIRED',
          reconciliationNeeded: true,
        });
        return this.status(token, user);
      }
      if (fact.status === 'PAID') {
        // Keep PENDING eligible for a later verified webhook, but suppress all
        // payment instructions and replacement checkouts while receipt is pending.
        await this.tx(async (c) => {
          const current = await this.owned(token, user, c, true);
          if (current.status !== 'PENDING') return;
          await c.query("UPDATE payment_intents SET create_outcome='UNKNOWN' WHERE id=$1", [
            current.id,
          ]);
          await this.audit(
            c,
            current.id,
            `await-webhook:${current.id}`,
            'VERIFIED_PAYMENT_WEBHOOK_REQUIRED',
            current.status,
            current.status,
          );
        });
      }
    }
    if (fact && !(this.mode() === 'LIVE' && fact.status === 'PAID'))
      await this.ingest(fact, 'RECONCILE');
    if (fact)
      this.emitPayos('payment.reconcile.result', {
        operation: 'lookup_payment_link',
        orderCode: r.order_code,
        durationMs: performance.now() - startedAt,
        outcome:
          this.mode() === 'LIVE' && fact.status === 'PAID'
            ? 'RECONCILE_REQUIRED'
            : fact.status.toLowerCase(),
        reconciliationNeeded: this.mode() === 'LIVE' && fact.status === 'PAID',
      });
    return this.status(token, user);
  }
  async cancel(token: string, user: string): Promise<PaymentView> {
    const before = await this.owned(token, user);
    if (before.superseded_by) return this.status(token, user);
    await this.requestCustomerOrderCancellation(user, String(before.public_code));
    return this.status(token, user);
  }
  /** Public codes are locators, never authority. Both immutable owner and current
   * customer binding are checked again inside the transaction on every request. */
  async requestCustomerOrderCancellation(
    user: string,
    publicCode: string,
  ): Promise<{
    outcome: 'CANCELED' | 'PAID' | 'EXPIRED' | 'DENIED' | 'RECONCILE';
  }> {
    this.allow(user);
    if (!/^SS[A-Z0-9]{1,32}$/.test(publicCode)) throw new PaymentError('ORDER_NOT_FOUND', 404);
    const intent = await this.tx(async (c) => {
      const r = (
        await c.query(
          `${select} WHERE o.public_code=$1 AND o.owner_telegram_snapshot=$2
        AND (i.sales_channel='WEBSITE' OR EXISTS(SELECT 1 FROM customers cu WHERE cu.id=o.customer_id AND cu.telegram_user_id=$2))
        AND i.mode=$3 AND i.sales_channel=$4 AND i.superseded_by IS NULL FOR UPDATE OF i,o,p`,
          [publicCode, user, this.mode(), this.channel()],
        )
      ).rows[0];
      if (!r) throw new PaymentError('ORDER_NOT_FOUND', 404);
      const policy = customerCancellationPolicy(r, this.now());
      if (policy === 'ALLOW') {
        await c.query(
          "UPDATE payment_intents SET cancellation_state='PENDING',cancellation_requested_at=now() WHERE id=$1",
          [r.id],
        );
        await c.query("UPDATE orders SET payment_state='PAYMENT_CANCELING' WHERE id=$1", [
          r.order_id,
        ]);
        await this.audit(
          c,
          r.id,
          `cancel-request:${r.id}`,
          'CUSTOMER_CANCEL_REQUESTED',
          r.status,
          r.status,
        );
      }
      return {
        id: String(r.id),
        token: String(r.callback_token),
        status: String(r.status),
        policy,
        recover: policy === 'ALLOW' || ['PENDING', 'UNKNOWN'].includes(r.cancellation_state),
      };
    });
    if (intent.recover) await this.recoverCancellation(intent.id);
    else if (
      intent.policy === 'RECONCILE' &&
      this.mode() === 'LIVE' &&
      ['CREATE_PENDING', 'CREATE_UNKNOWN'].includes(intent.status)
    )
      await this.reconcileCreate(intent.token, user);
    const r = (await this.pool.query(`${select} WHERE i.id=$1`, [intent.id])).rows[0]!;
    return {
      outcome:
        r.status === 'PAID'
          ? 'PAID'
          : r.status === 'CANCELED'
            ? 'CANCELED'
            : r.status === 'EXPIRED'
              ? 'EXPIRED'
              : intent.policy === 'DENY' &&
                  !intent.recover &&
                  r.status !== 'PAYMENT_REVIEW' &&
                  r.payment_state !== 'PAYMENT_RECONCILING'
                ? 'DENIED'
                : 'RECONCILE',
    };
  }
  /** Durable lease shared by Local/VPS. A retry always GETs the same bound link
   * before considering another cancel; never creates a payment or changes codes. */
  private async recoverCancellation(id: string): Promise<void> {
    const lease = randomUUID();
    const claim = await this.tx(async (c) => {
      const r = (
        await c.query(
          `${select} WHERE i.id=$1 AND i.mode=$2 AND i.sales_channel=$3 FOR UPDATE OF i,o,p`,
          [id, this.mode(), this.channel()],
        )
      ).rows[0];
      if (
        !r ||
        !['PENDING', 'UNKNOWN'].includes(r.cancellation_state) ||
        r.status !== 'PENDING' ||
        (r.cancellation_lease_until && new Date(r.cancellation_lease_until) > this.now())
      )
        return null;
      if (r.cancellation_attempts >= 10) {
        await c.query(
          "UPDATE payment_intents SET cancellation_state='REJECTED',create_outcome='UNKNOWN',cancellation_lease_token=NULL,cancellation_lease_until=NULL WHERE id=$1",
          [id],
        );
        await c.query(
          "UPDATE orders SET payment_state='PAYMENT_RECONCILING' WHERE id=$1 AND payment_state='PAYMENT_CANCELING'",
          [r.order_id],
        );
        await this.audit(
          c,
          id,
          `cancel-review:${id}`,
          'CANCEL_REQUIRES_REVIEW',
          r.status,
          r.status,
        );
        return null;
      }
      await c.query(
        'UPDATE payment_intents SET cancellation_lease_token=$2,cancellation_lease_until=$3,cancellation_attempts=cancellation_attempts+1 WHERE id=$1',
        [id, lease, new Date(this.now().getTime() + 90_000)],
      );
      return r;
    });
    if (!claim) return;
    try {
      let fact = await this.provider.get(Number(claim.order_code));
      if (!this.cancellationBindingMatches(claim, fact)) throw new Error('CANCEL_BINDING_UNPROVEN');
      if (fact.status === 'PENDING') {
        // Recheck after GET: an independently processed webhook may already own
        // the order. Do not hold a database transaction during network calls.
        const safe = await this.tx(async (c) => {
          const r = (await c.query(`${select} WHERE i.id=$1 FOR UPDATE OF i,o,p`, [id])).rows[0]!;
          return (
            r.cancellation_lease_token === lease &&
            r.status === 'PENDING' &&
            r.payment_state === 'PAYMENT_CANCELING' &&
            r.purchase_state === 'NOT_QUEUED' &&
            r.fulfillment_state === 'NOT_READY' &&
            r.refund_state === 'NONE' &&
            r.provider_status === 'PENDING' &&
            !r.provider_transaction_id &&
            !r.cancellation_blocked
          );
        });
        if (!safe) throw new Error('CANCEL_STATE_CHANGED');
        fact = await this.provider.cancel(Number(claim.order_code));
        if (!this.cancellationBindingMatches(claim, fact))
          throw new Error('CANCEL_BINDING_UNPROVEN');
      }
      if (fact.status === 'PAID' && this.mode() === 'LIVE') {
        // GET/cancel cannot authenticate settlement. Keep the signed-webhook
        // path eligible and hide payment instructions until it arrives.
        throw new Error('VERIFIED_PAYMENT_WEBHOOK_REQUIRED');
      }
      if (!['CANCELED', 'EXPIRED', 'PAID'].includes(fact.status))
        throw new Error('CANCEL_NOT_CONFIRMED');
      await this.ingest(fact, 'RECONCILE');
    } catch (error) {
      const diagnostics = error instanceof PayosProviderError ? error.diagnostics : undefined;
      this.log(
        'warn',
        {
          service: 'payments',
          event: 'payment.cancel.deferred',
          intentId: id,
          ...(diagnostics
            ? {
                failureCategory: diagnostics.failureCategory,
                providerCode: diagnostics.providerCode,
                httpStatus: diagnostics.httpStatus,
              }
            : {}),
          reconciliationNeeded: true,
        },
        'Cancellation not confirmed',
      );
      // If the provider succeeded but storage failed, this durable request
      // survives. Recovery sees CANCELED on its next GET and commits once.
      await this.pool
        .query(
          "UPDATE payment_intents SET cancellation_state='UNKNOWN',cancellation_lease_token=NULL,cancellation_lease_until=$3 WHERE id=$1 AND cancellation_lease_token=$2 AND status='PENDING'",
          [id, lease, new Date(this.now().getTime() + 30_000)],
        )
        .catch(() => {});
    }
  }
  private cancellationBindingMatches(r: Row, fact: PayosFact) {
    return (
      Number(r.order_code) === fact.orderCode &&
      r.payos_payment_link_id === fact.linkId &&
      (fact.status === 'PAID' || fact.amount === 0) &&
      fact.currency === 'VND' &&
      (this.mode() === 'LIVE'
        ? this.remoteBindingMatches(r, fact)
        : fact.linkAmount === undefined || fact.linkAmount === Number(r.total_snapshot_vnd))
    );
  }
  async recoverCancellations(limit = 10): Promise<number> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 100)
      throw new PaymentError('INVALID_RECOVERY_LIMIT');
    if (!this.enabled) return 0;
    const rows = (
      await this.pool.query(
        `SELECT id FROM payment_intents WHERE mode=$1 AND sales_channel=$2
      AND cancellation_state IN ('PENDING','UNKNOWN') AND status='PENDING'
      AND (cancellation_lease_until IS NULL OR cancellation_lease_until<=$3) ORDER BY updated_at,id LIMIT $4`,
        [this.mode(), this.channel(), this.now(), limit],
      )
    ).rows;
    for (const r of rows) await this.recoverCancellation(String(r.id));
    return rows.length;
  }
  async webhook(body: unknown) {
    let fact: PayosFact;
    try {
      fact = await this.provider.verify(body);
    } catch (error) {
      if (error instanceof PayosWebhookVerificationError)
        throw new PaymentWebhookVerificationError(error);
      throw new PaymentError('INVALID_WEBHOOK_SIGNATURE', 400);
    }
    await this.ingestTrusted(fact, 'WEBHOOK', true);
    return { code: '00', desc: 'success' };
  }
  async ingest(fact: PayosFact, source: 'WEBHOOK' | 'RECONCILE') {
    return this.ingestTrusted(fact, source, false);
  }
  private async ingestTrusted(
    fact: PayosFact,
    source: 'WEBHOOK' | 'RECONCILE',
    signatureVerified: boolean,
  ) {
    if (!this.enabled || this.provider.mode !== this.mode())
      throw new PaymentError('PAYMENT_PROCESSING_DISABLED', 503);
    if (
      this.mode() === 'LIVE' &&
      fact.status === 'PAID' &&
      (source !== 'WEBHOOK' || !signatureVerified)
    )
      throw new PaymentError('VERIFIED_PAYMENT_WEBHOOK_REQUIRED', 422);
    if (
      !Number.isSafeInteger(fact.orderCode) ||
      fact.orderCode <= 0 ||
      !Number.isSafeInteger(fact.amount) ||
      fact.amount < 0 ||
      (fact.linkAmount !== undefined &&
        (!Number.isSafeInteger(fact.linkAmount) || fact.linkAmount < 0)) ||
      fact.eventKey.length > 128 ||
      !fact.reference ||
      fact.reference.length > 128 ||
      !fact.linkId ||
      fact.linkId.length > 128 ||
      fact.currency.length > 10 ||
      (fact.description !== undefined && fact.description.length > 1000) ||
      !['PAID', 'PENDING', 'EXPIRED', 'CANCELED', 'PAYMENT_REVIEW'].includes(fact.status)
    )
      throw new PaymentError('INVALID_PAYMENT_FACT');
    // The provider event key is the replay identity. Keep it independent of
    // source (WEBHOOK vs RECONCILE) and payload formatting so a replay cannot
    // create a second capture or job.
    const eventKey = hash(fact.eventKey);
    // Durable verified projection: no account numbers, descriptions, raw response or signature retained.
    await this.pool.query(
      `INSERT INTO payment_event_inbox(event_key,source,order_code,link_id,reference,amount,link_amount,currency,remote_status,mode,signature_verified,remote_description,remote_created_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       ON CONFLICT(event_key) DO UPDATE SET source=CASE WHEN EXCLUDED.signature_verified THEN 'WEBHOOK' ELSE payment_event_inbox.source END,
         signature_verified=payment_event_inbox.signature_verified OR EXCLUDED.signature_verified`,
      [
        eventKey,
        source,
        fact.orderCode,
        fact.linkId,
        fact.reference,
        fact.amount,
        fact.linkAmount ?? null,
        fact.currency,
        fact.status,
        this.mode(),
        signatureVerified,
        fact.description && /^(?:[A-Za-z0-9]{1,32} )?SS[A-F0-9]{16}$/.test(fact.description)
          ? fact.description
          : null,
        fact.createdAt && Number.isFinite(Date.parse(fact.createdAt)) ? fact.createdAt : null,
      ],
    );
    // A bounded drain may leave this event behind a backlog or another consumer.
    // Keep claiming short drain passes until this receipt is durably processed;
    // concurrent webhook deliveries may each hold a different inbox row lock.
    // The loop is deliberately bounded so a broken database still fails closed.
    for (let attempt = 0; attempt < 20; attempt++) {
      await this.drain();
      const processed = await this.pool.query(
        'SELECT processed_at FROM payment_event_inbox WHERE event_key=$1',
        [eventKey],
      );
      if (processed.rows[0]?.processed_at) return;
      if (attempt < 19) await new Promise((resolve) => setTimeout(resolve, 5));
    }
    throw new PaymentError('PAYMENT_PROCESSING_PENDING', 503);
  }
  async drain(limit = 100) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 1000)
      throw new PaymentError('INVALID_DRAIN_LIMIT');
    let count = 0;
    for (; count < limit; count++) {
      const processed = await this.tx(async (c) => {
        const e = (
          await c.query(
            'SELECT * FROM payment_event_inbox WHERE processed_at IS NULL AND mode=$1 ORDER BY received_at,id FOR UPDATE SKIP LOCKED LIMIT 1',
            [this.mode()],
          )
        ).rows[0];
        if (!e) return false;
        const r = (
          await c.query(`${select} WHERE i.order_code=$1 FOR UPDATE OF i,o,p`, [e.order_code])
        ).rows[0];
        if (!r) {
          await this.audit(
            c,
            null,
            e.event_key,
            'UNKNOWN_ORDER',
            null,
            'PAYMENT_REVIEW',
            e.reference,
          );
          await c.query(
            "UPDATE payment_event_inbox SET processed_at=now(),result='UNKNOWN_ORDER' WHERE id=$1",
            [e.id],
          );
          return true;
        }
        if (r.superseded_by) {
          // The collided remote link was never owned by this checkout. Retain
          // receipts for investigation without touching the active order/payment.
          await this.audit(
            c,
            r.id,
            e.event_key,
            'SUPERSEDED_ATTEMPT_WEBHOOK',
            r.status,
            r.status,
            e.reference,
          );
          await c.query(
            "UPDATE payment_event_inbox SET processed_at=now(),result='SUPERSEDED_ATTEMPT',intent_id=$2 WHERE id=$1",
            [e.id, r.id],
          );
          return true;
        }
        let reason: string | null = null;
        if (
          e.mode !== r.mode ||
          (r.mode === 'LIVE' &&
            r.merchant_fingerprint &&
            r.merchant_fingerprint !== this.provider.merchantFingerprint) ||
          (r.mode === 'LIVE' &&
            e.remote_status === 'PAID' &&
            (!e.signature_verified || e.source !== 'WEBHOOK')) ||
          e.currency !== 'VND' ||
          (r.payos_payment_link_id && e.link_id !== r.payos_payment_link_id)
        )
          reason = 'ASSOCIATION_MISMATCH';
        else if (
          r.mode === 'LIVE' &&
          !r.payos_payment_link_id &&
          !(
            e.source === 'WEBHOOK' &&
            e.signature_verified &&
            r.merchant_fingerprint === this.provider.merchantFingerprint &&
            e.remote_description &&
            payosDescriptionMatches(e.remote_description, String(r.public_code))
          )
        )
          reason = 'PAYMENT_OWNERSHIP_UNPROVEN';
        else if (e.remote_status === 'PAID' && Number(e.amount) !== Number(r.total_snapshot_vnd))
          reason = 'AMOUNT_MISMATCH';
        else if (
          e.source === 'RECONCILE' &&
          e.link_amount != null &&
          Number(e.link_amount) !== Number(r.total_snapshot_vnd)
        )
          reason = 'AMOUNT_MISMATCH';
        else if (
          e.remote_status === 'PAYMENT_REVIEW' ||
          (['CANCELED', 'EXPIRED'].includes(e.remote_status) && Number(e.amount) !== 0)
        )
          reason = 'PROVIDER_REVIEW';
        else if (
          e.remote_status === 'PAID' &&
          r.status !== 'PAID' &&
          (new Date(r.payment_expires_at) <= this.now() ||
            ['EXPIRED', 'FAILED', 'PAYMENT_REVIEW'].includes(r.status) ||
            (r.status === 'CANCELED' && !r.cancellation_requested_at))
        )
          reason = 'LATE_OR_CLOSED_PAYMENT';
        if (e.remote_status === 'PAID') {
          await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
            `payos-reference:${e.reference}`,
          ]);
          const claimed = (
            await c.query(
              "SELECT id FROM payments WHERE provider='PAYOS' AND provider_transaction_id=$1",
              [e.reference],
            )
          ).rows[0];
          if (claimed && claimed.id !== r.payment_id) reason = 'REFERENCE_REUSED';
          if (r.status === 'PAID' && r.provider_transaction_id !== e.reference)
            reason = 'ADDITIONAL_PAYMENT';
        }
        let next = r.status as PaymentStatus;
        if (reason) {
          if (r.status !== 'PAID') {
            next = 'PAYMENT_REVIEW';
            await c.query("UPDATE payment_intents SET status='PAYMENT_REVIEW' WHERE id=$1", [r.id]);
            await c.query(
              "UPDATE orders SET payment_state='PAYMENT_RECONCILING' WHERE id=$1 AND payment_state IN ('PENDING_PAYMENT','PAYMENT_CANCELING','PAYMENT_CANCELED','PAYMENT_EXPIRED','PAYMENT_MISMATCH')",
              [r.order_id],
            );
            await c.query(
              "UPDATE payments SET status='RECONCILING' WHERE id=$1 AND status<>'PAID'",
              [r.payment_id],
            );
          }
          await this.notice(c, r.id, 'PAYMENT_REVIEW');
          if (r.status === 'PAID')
            await c.query(
              'INSERT INTO payment_receipt_reviews(event_key,intent_id,reason) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
              [e.event_key, r.id, reason],
            );
        } else if (e.remote_status === 'PAID' && r.status !== 'PAID') {
          next = 'PAID';
          await c.query(
            "UPDATE payments SET status='PAID',provider_transaction_id=$2,provider_event_id=$3,payos_payment_link_id=COALESCE(payos_payment_link_id,$4),received_at=now() WHERE id=$1",
            [r.payment_id, e.reference, e.event_key, e.link_id],
          );
          await c.query(
            "UPDATE payment_intents SET status='PAID',cancellation_state=CASE WHEN cancellation_state<>'NONE' THEN 'REJECTED' ELSE 'NONE' END,cancellation_lease_until=NULL,cancellation_lease_token=NULL WHERE id=$1",
            [r.id],
          );
          await c.query(
            "UPDATE orders SET payment_state='PAID',canceled_at=NULL,cancellation_reason=NULL WHERE id=$1 AND payment_state IN ('PENDING_PAYMENT','PAYMENT_CANCELING','PAYMENT_CANCELED','PAYMENT_RECONCILING')",
            [r.order_id],
          );
          await c.query(
            'INSERT INTO worker_jobs(kind,aggregate_id,dedupe_key,payload) VALUES(\'PURCHASE\',$1,$2,\'{"source":"payment"}\') ON CONFLICT DO NOTHING',
            [r.order_id, `purchase:${r.order_id}`],
          );
          await this.notice(c, r.id, 'PAID');
        } else if (
          ['CANCELED', 'EXPIRED'].includes(e.remote_status) &&
          ['PENDING', 'CREATE_PENDING', 'CREATE_UNKNOWN'].includes(r.status)
        ) {
          next = e.remote_status as PaymentStatus;
          await c.query(
            "UPDATE payment_intents SET status=$2,cancellation_state=CASE WHEN $2='CANCELED' THEN 'CONFIRMED' WHEN cancellation_state<>'NONE' THEN 'REJECTED' ELSE 'NONE' END,cancellation_lease_until=NULL,cancellation_lease_token=NULL WHERE id=$1",
            [r.id, next],
          );
          await c.query(
            `UPDATE orders SET payment_state=$2,canceled_at=CASE WHEN $2='PAYMENT_CANCELED' THEN now() ELSE NULL END,
            cancellation_reason=CASE WHEN $2='PAYMENT_CANCELED' THEN $3 ELSE NULL END
            WHERE id=$1 AND payment_state IN ('PENDING_PAYMENT','PAYMENT_CANCELING')`,
            [
              r.order_id,
              next === 'CANCELED' ? 'PAYMENT_CANCELED' : 'PAYMENT_EXPIRED',
              r.cancellation_requested_at ? 'CUSTOMER_REQUEST' : 'PROVIDER_CANCELED',
            ],
          );
          await c.query("UPDATE payments SET status=$2 WHERE id=$1 AND status='PENDING'", [
            r.payment_id,
            next === 'CANCELED' ? 'CANCELLED' : 'EXPIRED',
          ]);
          if (!(next === 'CANCELED' && r.cancellation_requested_at))
            await this.notice(c, r.id, next);
        }
        await this.audit(
          c,
          r.id,
          e.event_key,
          reason ?? `${e.source}_${e.remote_status}`,
          r.status,
          next,
          e.reference,
        );
        await c.query(
          'UPDATE payment_event_inbox SET processed_at=now(),result=$2,intent_id=$3 WHERE id=$1',
          [e.id, reason ?? next, r.id],
        );
        return true;
      });
      if (!processed) break;
    }
    return count;
  }
  async recoveryNotifications(send: (userId: string, text: string) => Promise<void>) {
    const token = randomUUID();
    const notice = (
      await this.pool.query(
        `WITH candidate AS (
      SELECT n.id FROM recovery_notifications n JOIN orders o ON o.id=n.order_id
      JOIN customers c ON c.id=o.customer_id
      WHERE (n.state='PENDING' OR (n.state='SENDING' AND n.lease_expires_at<now()))
      AND n.next_attempt_at<=now() AND o.payment_state='PAID' AND o.fulfillment_state<>'DELIVERED'
      AND o.payment_mode=$1 AND o.sales_channel='TELEGRAM_QR'
      AND o.owner_telegram_snapshot=c.telegram_user_id AND o.owner_telegram_snapshot ~ '^[1-9][0-9]{0,15}$'
      AND ($2::boolean=false OR o.owner_telegram_snapshot=ANY($3::text[]))
      ORDER BY n.created_at FOR UPDATE OF n SKIP LOCKED LIMIT 1
    ) UPDATE recovery_notifications n SET state='SENDING',lease_token=$4,
      lease_expires_at=now()+interval '90 seconds',attempts=attempts+1 FROM candidate c, orders o
      WHERE n.id=c.id AND o.id=n.order_id RETURNING n.id,n.reason_code,o.public_code,o.owner_telegram_snapshot`,
        [this.mode(), this.mode() === 'TEST', this.options.testUserIds, token],
      )
    ).rows[0];
    if (!notice) return;
    const confirmedOos = [
      'OUT_OF_STOCK',
      'SUPPLIER_CONFIRMED_OUT_OF_STOCK',
      'INSUFFICIENT_QTY',
    ].includes(notice.reason_code);
    const text = `📦 Cập nhật đơn ${notice.public_code}\n\nThanh toán: Đã xác nhận\n${confirmedOos ? 'Nguồn hàng tạm hết; cửa hàng đang kiểm tra.' : 'Việc mua/giao hàng đang cần kiểm tra; kết quả nhà cung cấp chưa được xác minh.'}\n\nBạn không cần thanh toán lại.\n${BOT_SUPPORT_TEXT}`;
    try {
      await send(String(notice.owner_telegram_snapshot), text);
      await this.pool.query(
        "UPDATE recovery_notifications SET state='SENT',sent_at=now(),lease_token=NULL,lease_expires_at=NULL,last_error_code=NULL WHERE id=$1 AND lease_token=$2",
        [notice.id, token],
      );
    } catch {
      await this.pool.query(
        "UPDATE recovery_notifications SET state='PENDING',next_attempt_at=now()+make_interval(secs=>LEAST(3600,30*attempts)),last_error_code='TELEGRAM_NOTICE_FAILED',lease_token=NULL,lease_expires_at=NULL WHERE id=$1 AND lease_token=$2",
        [notice.id, token],
      );
    }
  }
  async notifications(send: (userId: string, view: PaymentView) => Promise<void>) {
    // One consumer at a time; ambiguous send crash may repeat an informational notification, never a purchase.
    const ids = (
      await this.pool.query(
        "SELECT n.id FROM payment_notifications n JOIN payment_intents i ON i.id=n.intent_id JOIN orders o ON o.id=i.order_id WHERE n.sent_at IS NULL AND i.sales_channel='TELEGRAM_QR' AND i.mode=$1 AND ($2::boolean=false OR o.owner_telegram_snapshot=ANY($3::text[])) ORDER BY n.created_at LIMIT 50",
        [this.mode(), this.mode() === 'TEST' || this.options.botTestMode, this.options.testUserIds],
      )
    ).rows;
    for (const item of ids)
      await this.tx(async (c) => {
        const n = (
          await c.query(
            'SELECT * FROM payment_notifications WHERE id=$1 AND sent_at IS NULL FOR UPDATE SKIP LOCKED',
            [item.id],
          )
        ).rows[0];
        if (!n) return;
        const r = (await c.query(`${select} WHERE i.id=$1`, [n.intent_id])).rows[0]!;
        if (n.status !== r.status) {
          await c.query('UPDATE payment_notifications SET sent_at=now() WHERE id=$1', [n.id]);
          return;
        }
        if (!/^[0-9]{1,16}$/.test(String(r.owner_telegram_snapshot))) return;
        await send(String(r.owner_telegram_snapshot), {
          ...this.view(r),
          status: n.status as PaymentStatus,
        });
        await c.query('UPDATE payment_notifications SET sent_at=now() WHERE id=$1', [n.id]);
      });
  }
  private adminItem(r: Row, role: 'admin' | 'owner' = 'admin'): AdminPaymentListItem {
    const customer = mapAdminCustomer(r, role);
    const payosOrderCodeRaw = r.payos_order_code ?? r.order_code;
    const payosOrderCodeNum = payosOrderCodeRaw == null ? null : Number(payosOrderCodeRaw);
    const idempotentProcessed = r.inbox_exists === true ? r.inbox_processed_at != null : null;
    const signatureVerified =
      r.signature_verified === true ? true : r.signature_verified === false ? false : null;
    return {
      id: String(r.id),
      orderId: String(r.order_id),
      publicCode: String(r.public_code),
      title: String(r.product_title_snapshot),
      unitPriceVnd: Number(r.sale_price_snapshot_vnd),
      quantity: Number(r.quantity),
      amountVnd: Number(r.total_snapshot_vnd),
      expiresAt: new Date(r.payment_expires_at).toISOString(),
      status: paymentIntentStatus(r),
      mode: r.mode,
      policy: r.sales_channel === 'TELEGRAM_QR' ? PLATFORM_POLICY : 'NONE',
      ...(r.transfer_description ? { transferDescription: String(r.transfer_description) } : {}),
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
      payosOrderCode: Number.isSafeInteger(payosOrderCodeNum) ? payosOrderCodeNum : null,
      payosPaymentLinkId: r.payos_payment_link_id ? String(r.payos_payment_link_id) : null,
      safeTransactionRef: r.provider_transaction_id
        ? hash(String(r.provider_transaction_id)).slice(0, 16)
        : null,
      paidAt: r.received_at ? new Date(r.received_at).toISOString() : null,
      salesChannel:
        (r.sales_channel ?? r.order_sales_channel) === 'TELEGRAM_QR' ||
        (r.sales_channel ?? r.order_sales_channel) === 'TELEGRAM_STARS' ||
        (r.sales_channel ?? r.order_sales_channel) === 'WEBSITE'
          ? ((r.sales_channel ?? r.order_sales_channel) as
              'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE')
          : ('UNKNOWN' as const),
      customerRef: String(r.customer_id),
      customerDisplay: customer.customerDisplay,
      customerIdMasked: customer.customerIdMasked,
      signatureVerified,
      idempotentProcessed,
      reconciliationReason: r.review_event_kind
        ? String(r.review_event_kind)
        : r.status === 'FAILED'
          ? 'PAYMENT_CREATE_FAILED'
          : null,
      refundState:
        r.refund_state === 'NONE' ||
        r.refund_state === 'REFUND_PENDING' ||
        r.refund_state === 'REFUNDED'
          ? (r.refund_state as 'NONE' | 'REFUND_PENDING' | 'REFUNDED')
          : ('UNKNOWN' as const),
      needsReview: Boolean(r.needs_review),
    };
  }
  async list(
    query: {
      page?: number;
      limit?: number;
      status?: PaymentStatus;
      attentionOnly?: boolean;
      search?: string | undefined;
      channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN' | undefined;
      from?: string | undefined;
      to?: string | undefined;
      dateField?: 'createdAt' | 'paidAt' | undefined;
    } = {},
    role: 'admin' | 'owner' = 'admin',
  ): Promise<PaymentPage> {
    const page = query.page ?? 1,
      limit = query.limit ?? 25;
    if (
      !Number.isInteger(page) ||
      page < 1 ||
      page > 100000 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100
    )
      throw new PaymentError('INVALID_QUERY', 400);
    const search = query.search?.trim() || null;
    const pattern = search ? `%${search}%` : null;
    const attentionOnly = Boolean(query.attentionOnly);
    const dateColumn = query.dateField === 'paidAt' ? 'p.received_at' : 'i.created_at';
    const values: unknown[] = [query.status ?? null, attentionOnly, pattern];
    const param = (value: unknown) => {
      values.push(value);
      return `$${values.length}`;
    };
    const where: string[] = [
      `(${paymentIntentStatusSql}=$1 OR $1::text IS NULL)`,
      `(NOT $2::boolean OR ${PAYMENT_REVIEW_SQL})`,
      `($3::text IS NULL OR o.public_code ILIKE $3 OR COALESCE(o.product_title_snapshot,'') ILIKE $3 OR i.order_code::text ILIKE $3)`,
    ];
    if (query.channel === 'UNKNOWN')
      where.push('COALESCE(i.sales_channel,o.sales_channel) IS NULL');
    else if (query.channel)
      where.push(`COALESCE(i.sales_channel,o.sales_channel)=${param(query.channel)}::text`);
    if (query.from) where.push(`${dateColumn}>=${param(query.from)}::timestamptz`);
    if (query.to) where.push(`${dateColumn}<${param(query.to)}::timestamptz`);
    const whereSql = `WHERE ${where.join(' AND ')}`;
    const limitParam = param(limit);
    const offsetParam = param((page - 1) * limit);
    const rows = (
      await this.pool.query(
        `${adminSelect.replace('SELECT i.*', 'SELECT count(*) OVER()::int total_count,i.*')} ${whereSql} ORDER BY i.created_at DESC,i.id LIMIT ${limitParam} OFFSET ${offsetParam}`,
        values,
      )
    ).rows;
    const total = rows[0]
      ? Number(rows[0].total_count)
      : Number(
          (
            await this.pool.query(
              `SELECT count(*) FROM payment_intents i JOIN orders o ON o.id=i.order_id AND i.superseded_by IS NULL JOIN payments p ON p.id=i.payment_id ${whereSql}`,
              values.slice(0, -2),
            )
          ).rows[0]?.count ?? 0,
        );
    return {
      items: rows.map((r) => this.adminItem(r, role)),
      page,
      limit,
      total,
    };
  }
  async detail(id: string, role: 'admin' | 'owner' = 'admin'): Promise<AdminPaymentDetail> {
    if (!/^[a-f0-9-]{36}$/i.test(id)) throw new PaymentError('INVALID_ID', 400);
    const r = (await this.pool.query(`${adminSelect} WHERE i.id=$1`, [id])).rows[0];
    if (!r) throw new PaymentError('PAYMENT_NOT_FOUND', 404);
    const events = (
      await this.pool.query(
        'SELECT * FROM payment_events WHERE intent_id=$1 ORDER BY created_at ASC,id ASC LIMIT 100',
        [id],
      )
    ).rows.map((e) => ({
      id: String(e.id),
      kind: String(e.kind),
      previousStatus: e.previous_status,
      nextStatus: e.next_status,
      referenceHash: e.reference_hash,
      createdAt: new Date(e.created_at).toISOString(),
    })) as PaymentEventSummary[];
    return {
      ...this.adminItem(r, role),
      events,
      purchaseBlocked: true,
    };
  }
  async health(): Promise<PaymentHealth> {
    const r = (
      await this.pool.query(
        'SELECT (SELECT count(*)::int FROM payment_event_inbox WHERE processed_at IS NULL) AS pending,max(created_at) AS last FROM payment_events',
      )
    ).rows[0]!;
    return {
      mode: this.enabled ? this.mode() : 'DISABLED',
      policy: this.channel() === 'TELEGRAM_QR' ? PLATFORM_POLICY : 'NONE',
      liveEnabled: this.enabled && this.mode() === 'LIVE',
      pendingInbox: r.pending,
      lastEventAt: r.last ? new Date(r.last).toISOString() : null,
    };
  }
  async metrics(): Promise<PaymentMetrics> {
    const r = (
      await this.pool.query(
        `SELECT
          count(*)::int AS total,
          count(*) FILTER(WHERE i.status='PAID')::int AS paid,
          COALESCE(sum(COALESCE(o.total_snapshot_vnd,o.sale_price_snapshot_vnd::numeric*o.quantity)) FILTER(WHERE i.status='PAID'),0)::text AS amount,
          count(*) FILTER(WHERE i.status IN ('PENDING','CREATE_PENDING','CREATE_UNKNOWN'))::int AS pending,
          COALESCE(sum(COALESCE(o.total_snapshot_vnd,o.sale_price_snapshot_vnd::numeric*o.quantity)) FILTER(WHERE i.status IN ('PENDING','CREATE_PENDING','CREATE_UNKNOWN')),0)::text AS pending_amount,
          count(*) FILTER(WHERE i.status='EXPIRED')::int AS expired,
          count(*) FILTER(WHERE i.status='CANCELED')::int AS canceled,
          count(*) FILTER(WHERE i.status='FAILED')::int AS failed,
          count(*) FILTER(WHERE ${PAYMENT_REVIEW_SQL})::int AS review
        FROM payment_intents i JOIN orders o ON o.id=i.order_id AND i.superseded_by IS NULL
        JOIN payments p ON p.id=i.payment_id`,
      )
    ).rows[0]!;
    const amount = Number(r.amount);
    const pendingAmount = Number(r.pending_amount);
    if (!Number.isSafeInteger(amount) || !Number.isSafeInteger(pendingAmount))
      throw new PaymentError('METRICS_OUT_OF_RANGE', 500);
    return {
      currency: 'VND',
      mode: this.enabled ? this.mode() : 'DISABLED',
      totalCount: Number(r.total),
      paidCount: Number(r.paid),
      paidAmountVnd: amount,
      pendingCount: Number(r.pending),
      pendingAmountVnd: pendingAmount,
      expiredCount: Number(r.expired),
      canceledCount: Number(r.canceled),
      failedCount: Number(r.failed),
      reviewCount: Number(r.review),
    };
  }
}

export function createStockPreflight(
  pool: Pool,
  customer: CustomerRepositoryOptions,
  supplierEnv: SupplierAdapterEnv = process.env,
) {
  let service: SupplierAvailabilityService | undefined;
  try {
    const registry = new SupplierRegistry();
    registry.register(new SumistoreSupplierAdapter(createSupplierAdapter(supplierEnv)));
    service = new SupplierAvailabilityService(registry.catalog(LEGACY_SUPPLIER_ID));
  } catch {
    /* Missing read consent fails closed at checkout. */
  }
  return async (token: string, quantity: number): Promise<AvailabilityResult> => {
    const snapshot = await new CustomerRepository(pool, customer).checkoutSnapshot(token, false);
    if (!snapshot || !service)
      return {
        status: 'UNKNOWN',
        stockQty: null,
        unitCostVnd: null,
        checkedAt: new Date().toISOString(),
        reason: snapshot ? 'SUPPLIER_CONFIG_OR_CONSENT_MISSING' : 'PRODUCT_UNAVAILABLE',
      };
    const result = await service.check(snapshot.supplierProductId, quantity, snapshot.costVnd);
    await pool.query(
      `UPDATE supplier_products SET availability_checked_at=$2,availability_status=$3,
      availability_reason=$4,availability_source='PARTNER_PRODUCT_GET',availability_stock_qty=$5,availability_cost_vnd=$6
      WHERE supplier_product_id=$1 AND (availability_checked_at IS NULL OR availability_checked_at<=$2)`,
      [
        snapshot.supplierProductId,
        result.checkedAt,
        result.status,
        result.reason,
        result.stockQty,
        result.unitCostVnd,
      ],
    );
    return result;
  };
}

type PaymentRuntimeEnv = {
  PAYMENT_RUNTIME_MODE: 'disabled' | 'test' | 'live';
  PAYOS_CLIENT_ID?: string | undefined;
  PAYOS_API_KEY?: string | undefined;
  PAYOS_CHECKSUM_KEY?: string | undefined;
  PAYOS_BASE_URL: string;
  PAYOS_REQUEST_TIMEOUT_MS: number;
  PAYOS_MAX_RETRIES: number;
  PAYMENT_RETURN_URL?: string | undefined;
  PAYMENT_CANCEL_URL?: string | undefined;
  BOT_TEST_MODE: boolean;
  BOT_TEST_USER_IDS: string;
  PAYMENT_LINK_TTL_SECONDS: number;
  SALES_MAINTENANCE: boolean;
  LIVE_READ_ONLY_CONSENT?: boolean | undefined;
  SUMISTORE_PARTNER_API_KEY?: string | undefined;
  SUMISTORE_BASE_URL?: string | undefined;
  SUMISTORE_REQUEST_TIMEOUT_MS?: number | undefined;
  SUMISTORE_MAX_RETRIES?: number | undefined;
  SUMISTORE_MIN_INTERVAL_MS?: number | undefined;
  CANBOSO_PURCHASE_ENABLED?: boolean | undefined;
  FULFILLMENT_ENCRYPTION_KEY_VERSION?: string | undefined;
  FULFILLMENT_ENCRYPTION_KEY_BASE64?: string | undefined;
  FULFILLMENT_KEYRING_FILE?: string | undefined;
  ADMIN_SESSION_ENCRYPTION_KEY_BASE64?: string | undefined;
};

/** Safe names only; values and provider responses are never included. */
export function livePaymentConfigurationIssues(env: PaymentRuntimeEnv): string[] {
  const issues: string[] = [];
  const credentials: [string, string | undefined][] = [
    ['PAYOS_CLIENT_ID', env.PAYOS_CLIENT_ID],
    ['PAYOS_API_KEY', env.PAYOS_API_KEY],
    ['PAYOS_CHECKSUM_KEY', env.PAYOS_CHECKSUM_KEY],
  ];
  for (const [name, value] of credentials)
    if (!value || /^(replace_me|placeholder|<)/i.test(value)) issues.push(name);

  try {
    const url = new URL(env.PAYOS_BASE_URL ?? '');
    if (url.protocol !== 'https:' || url.username || url.password) issues.push('PAYOS_BASE_URL');
  } catch {
    issues.push('PAYOS_BASE_URL');
  }
  for (const [name, value] of [
    ['PAYMENT_RETURN_URL', env.PAYMENT_RETURN_URL],
    ['PAYMENT_CANCEL_URL', env.PAYMENT_CANCEL_URL],
  ] as const) {
    try {
      const url = new URL(value ?? '');
      if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        url.hostname.endsWith('.invalid')
      )
        issues.push(name);
    } catch {
      issues.push(name);
    }
  }
  if (env.LIVE_READ_ONLY_CONSENT !== true) issues.push('LIVE_READ_ONLY_CONSENT');
  if (
    !env.SUMISTORE_PARTNER_API_KEY ||
    /^(replace_me|placeholder|<)/i.test(env.SUMISTORE_PARTNER_API_KEY)
  )
    issues.push('SUMISTORE_PARTNER_API_KEY');
  if (
    env.SUMISTORE_BASE_URL &&
    env.SUMISTORE_BASE_URL.replace(/\/$/, '') !== 'https://sumistore.me'
  )
    issues.push('SUMISTORE_BASE_URL');
  return [...new Set(issues)];
}

export function createPaymentRuntime(
  pool: Pool,
  env: PaymentRuntimeEnv,
  options: { channel: 'TELEGRAM_QR' | 'WEBSITE'; customer: CustomerRepositoryOptions },
) {
  let purchaseInputKeys: ReturnType<typeof loadFulfillmentKeyring> | undefined;
  try {
    if (env.FULFILLMENT_ENCRYPTION_KEY_BASE64 || env.FULFILLMENT_KEYRING_FILE)
      purchaseInputKeys = loadFulfillmentKeyring(env);
  } catch {
    // Only CanBoSo variants requiring inputs fail closed at checkout.
  }
  const commonBase = {
    ...options,
    botTestMode: env.BOT_TEST_MODE,
    testUserIds: env.BOT_TEST_USER_IDS.split(',').filter(Boolean),
    ttlSeconds: env.PAYMENT_LINK_TTL_SECONDS,
    salesMaintenance: env.SALES_MAINTENANCE,
    canbosoPurchaseEnabled: env.CANBOSO_PURCHASE_ENABLED === true,
    ...(purchaseInputKeys ? { purchaseInputKeys } : {}),
  };
  if (env.PAYMENT_RUNTIME_MODE === 'test' && options.channel === 'WEBSITE')
    return {
      engine: new PaymentEngine(pool, new DisabledQrPayosPort(), {
        ...commonBase,
        enabled: false,
        mode: 'LIVE',
        testMode: false,
      }),
      reason: 'PAYMENT_TEST_CHANNEL_UNSUPPORTED',
    };
  if (env.PAYMENT_RUNTIME_MODE === 'test')
    return {
      engine: new PaymentEngine(pool, new SyntheticQrProvider(), {
        ...commonBase,
        enabled: true,
        mode: 'TEST',
        testMode: true,
      }),
      reason: null,
    };
  let reason = 'PAYMENT_DISABLED';
  if (env.PAYMENT_RUNTIME_MODE === 'live') {
    const issues = livePaymentConfigurationIssues(env);
    if (issues.length)
      return {
        engine: new PaymentEngine(pool, new DisabledQrPayosPort(), {
          ...commonBase,
          enabled: false,
          mode: 'LIVE',
          testMode: false,
        }),
        reason: 'PAYMENT_CONFIGURATION_UNAVAILABLE',
        missing: issues,
      };
    try {
      const provider = new LiveQrPayosAdapter(
        liveSdk({
          clientId: env.PAYOS_CLIENT_ID!,
          apiKey: env.PAYOS_API_KEY!,
          checksumKey: env.PAYOS_CHECKSUM_KEY!,
          baseURL: env.PAYOS_BASE_URL,
          timeoutMs: env.PAYOS_REQUEST_TIMEOUT_MS,
          maxRetries: env.PAYOS_MAX_RETRIES,
        }),
        { timeoutMs: env.PAYOS_REQUEST_TIMEOUT_MS, maxRetries: env.PAYOS_MAX_RETRIES },
      );
      return {
        engine: new PaymentEngine(pool, provider, {
          ...commonBase,
          supplierPreflight: createStockPreflight(pool, options.customer, {
            LIVE_READ_ONLY_CONSENT: env.LIVE_READ_ONLY_CONSENT,
            SUMISTORE_PARTNER_API_KEY: env.SUMISTORE_PARTNER_API_KEY,
            SUMISTORE_BASE_URL: env.SUMISTORE_BASE_URL,
            SUMISTORE_REQUEST_TIMEOUT_MS: env.SUMISTORE_REQUEST_TIMEOUT_MS,
            SUMISTORE_MAX_RETRIES: env.SUMISTORE_MAX_RETRIES,
            SUMISTORE_MIN_INTERVAL_MS: env.SUMISTORE_MIN_INTERVAL_MS,
          }),
          enabled: true,
          mode: 'LIVE',
          testMode: false,
          ...(env.PAYMENT_RETURN_URL ? { returnUrl: env.PAYMENT_RETURN_URL } : {}),
          ...(env.PAYMENT_CANCEL_URL ? { cancelUrl: env.PAYMENT_CANCEL_URL } : {}),
        }),
        reason: null,
      };
    } catch {
      reason = 'PAYMENT_CONFIGURATION_UNAVAILABLE';
    }
  }
  return {
    engine: new PaymentEngine(pool, new DisabledQrPayosPort(), {
      ...commonBase,
      enabled: false,
      mode: 'LIVE',
      testMode: false,
    }),
    reason,
  };
}
