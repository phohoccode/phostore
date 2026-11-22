import { currentPerformanceTrace, performanceSummary } from '@sumistore/config';
import type { PaymentView } from '@sumistore/contracts';
import {
  PAYOS_SDK_VERSION,
  PLATFORM_POLICY,
  type PayosDiagnostics,
  type QrPayosPort,
} from '@sumistore/payos';
import type { Pool, PoolClient } from 'pg';
import {
  PaymentError,
  PaymentOptions,
  Row,
  hash,
  paymentIntentStatus,
  select,
} from './payment-shared.js';

export class PaymentRepository {
  now() {
    return this.options.now?.() ?? new Date();
  }

  constructor(
    readonly pool: Pool,
    readonly provider: QrPayosPort,
    readonly options: PaymentOptions,
    readonly drainInbox: () => Promise<number>,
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

  get publicWebsitePaymentEnabled() {
    // Existing payments remain accessible when only new purchases are paused.
    return this.enabled && this.mode() === 'LIVE' && this.channel() === 'WEBSITE';
  }

  get publicWebsiteCheckoutEnabled() {
    return this.publicWebsitePaymentEnabled && this.options.purchaseRuntimeEnabled !== false;
  }

  mode(): 'TEST' | 'LIVE' {
    return this.options.mode ?? this.provider.mode;
  }

  merchantFingerprint() {
    if (this.provider.merchantFingerprint) return this.provider.merchantFingerprint;
    if (this.mode() === 'LIVE') throw new PaymentError('PAYOS_MERCHANT_BINDING_REQUIRED', 503);
    return hash('sumistore-test-merchant:v1');
  }

  log(level: 'info' | 'warn' | 'error', fields: Record<string, unknown>, message: string) {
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

  requestId(): string | undefined {
    return currentPerformanceTrace()?.correlationId;
  }

  orderCodeMasked(value: unknown): string | undefined {
    if (typeof value !== 'number' && typeof value !== 'string') return undefined;
    const text = String(value);
    return text.length <= 4 ? '*'.repeat(text.length) : `***${text.slice(-4)}`;
  }

  emitPayos(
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

  channel(): 'TELEGRAM_QR' | 'WEBSITE' {
    return this.options.channel ?? 'TELEGRAM_QR';
  }

  ownsWalletPayments() {
    return this.channel() === 'WEBSITE' && this.options.ownsWalletPayments === true;
  }

  allow(user: string) {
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

  async tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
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

  view(r: Row): PaymentView {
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
      ...(r.discount_snapshot
        ? {
            subtotalVnd: r.discount_snapshot.subtotalVnd,
            discountVnd: r.discount_snapshot.discountVnd,
            appliedCode: {
              code: r.discount_snapshot.code,
              type: r.discount_snapshot.type,
              value: r.discount_snapshot.value,
              subtotalVnd: r.discount_snapshot.subtotalVnd,
              discountVnd: r.discount_snapshot.discountVnd,
              totalVnd: r.discount_snapshot.totalVnd,
            },
          }
        : {}),
      expiresAt: new Date(r.payment_expires_at).toISOString(),
      status: paymentIntentStatus(r),
      cancellationState: r.cancellation_state,
      canceledAt: r.canceled_at ? new Date(r.canceled_at).toISOString() : null,
      cancellationReason: r.cancellation_reason ?? null,
      mode: r.mode,
      policy: r.sales_channel === 'TELEGRAM_QR' ? PLATFORM_POLICY : 'NONE',
      ...(r.payment_method
        ? { paymentMethod: String(r.payment_method) as 'PAYOS_QR' | 'WALLET' }
        : {}),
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

  async owned(token: string, user: string, c: Pick<Pool, 'query'> = this.pool, lock = false) {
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

  async audit(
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

  async notice(c: PoolClient, id: string, status: string) {
    await c.query(
      'INSERT INTO payment_notifications(intent_id,status) VALUES($1,$2) ON CONFLICT DO NOTHING',
      [id, status],
    );
  }

  async manualReview(c: PoolClient, r: Row, reason: string) {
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
}
