import type {
  AdminPaymentDetail,
  PaymentHealth,
  PaymentMetrics,
  PaymentPage,
  PaymentStatus,
  PaymentView,
  WebsiteCartLineInput,
  WebsiteCartQuote,
} from '@sumistore/contracts';
import { type PurchaseInputs } from '@sumistore/contracts';
import { type PayosFact, type QrPayosPort } from '@sumistore/payos';
import type { Pool } from 'pg';
import {
  cancel,
  recoverCancellations,
  requestCustomerOrderCancellation,
} from './payment-cancellation.js';
import { checkout } from './payment-intent.js';
import { notifications, recoveryNotifications } from './payment-notifications.js';
import { websiteCheckout, websiteQuote } from './payment-quote.js';
import { detail, health, list, metrics } from './payment-read-model.js';
import { check, recoverPending, websiteStatusForCustomer } from './payment-reconciliation.js';
import { PaymentRepository } from './payment-repository.js';
import { PaymentOptions } from './payment-shared.js';
import {
  expireDue,
  qr,
  status,
  websiteStatus,
  websiteStatusForCustomerOrder,
} from './payment-status.js';
import { drain, ingest, webhook } from './payment-webhook.js';
import {
  createWalletTopup,
  walletBalance,
  walletPayments,
  walletTopupStatus,
  walletTopups,
  walletTransactions,
  walletReconciliation,
  expireWalletTopups,
  refundWalletOrder,
} from './wallet.js';

/** Stable public facade over the payment domain modules. */
export class PaymentEngine {
  private readonly repository: PaymentRepository;
  constructor(pool: Pool, provider: QrPayosPort, options: PaymentOptions) {
    // Resolve the public method at dispatch time so overrides retain their behavior.
    this.repository = new PaymentRepository(pool, provider, options, () => this.drain());
  }
  get enabled() {
    return this.repository.enabled;
  }
  get paymentMode() {
    return this.repository.paymentMode;
  }
  get publicWebsiteCheckoutEnabled() {
    return this.repository.publicWebsiteCheckoutEnabled;
  }
  get publicWebsitePaymentEnabled() {
    return this.repository.publicWebsitePaymentEnabled;
  }
  checkout(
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
    discountCode?: string,
    paymentMethod: 'PAYOS_QR' | 'WALLET' = 'PAYOS_QR',
    admitNewAttempt?: () => Promise<void>,
  ): Promise<PaymentView> {
    return checkout(
      this.repository,
      productToken,
      user,
      checkoutKey,
      quantity,
      expected,
      customerId,
      quoted,
      rawPurchaseInputs,
      discountCode,
      paymentMethod,
      admitNewAttempt,
    );
  }
  websiteQuote(
    customerId: string,
    lines: WebsiteCartLineInput[],
    discountCode?: string,
  ): Promise<WebsiteCartQuote> {
    return websiteQuote(this.repository, customerId, lines, discountCode);
  }
  websiteCheckout(
    customerId: string,
    productId: string,
    idempotencyKey: string,
    quantity: number,
    quoteToken?: string,
    purchaseInputs?: PurchaseInputs,
    discountCode?: string,
    paymentMethod: 'PAYOS_QR' | 'WALLET' = 'PAYOS_QR',
    admitNewAttempt?: () => Promise<void>,
  ) {
    return websiteCheckout(
      this.repository,
      customerId,
      productId,
      idempotencyKey,
      quantity,
      quoteToken,
      purchaseInputs,
      discountCode,
      paymentMethod,
      admitNewAttempt,
    );
  }
  status(token: string, user: string): Promise<PaymentView> {
    return status(this.repository, token, user);
  }
  websiteStatus(token: string): Promise<PaymentView> {
    return websiteStatus(this.repository, token);
  }
  websiteStatusForCustomer(token: string, customerId: string): Promise<PaymentView> {
    return websiteStatusForCustomer(this.repository, token, customerId);
  }
  walletBalance(customerId: string) {
    return walletBalance(this.repository, customerId);
  }
  walletTransactions(customerId: string, limit?: number, cursor?: string) {
    return walletTransactions(this.repository, customerId, limit, cursor);
  }
  walletTopups(customerId: string, limit?: number) {
    return walletTopups(this.repository, customerId, limit);
  }
  walletPayments(customerId: string, limit?: number) {
    return walletPayments(this.repository, customerId, limit);
  }
  walletReconciliation() {
    return walletReconciliation(this.repository);
  }
  createWalletTopup(customerId: string, amountVnd: number, idempotencyKey: string, admitNewAttempt?: () => Promise<void>) {
    return createWalletTopup(this.repository, customerId, amountVnd, idempotencyKey, admitNewAttempt);
  }
  walletTopupStatus(customerId: string, id: string) {
    return walletTopupStatus(this.repository, customerId, id);
  }
  refundWalletOrder(orderId: string, actorSubject: string, reason: string) {
    return refundWalletOrder(this.repository, orderId, actorSubject, reason);
  }
  async reconcileWalletTopups(limit = 20) {
    if (!this.enabled || !this.repository.ownsWalletPayments()) return 0;
    const rows = (
      await this.repository.pool.query(
        `WITH due AS (
           SELECT id FROM wallet_topups
           WHERE mode=$2 AND merchant_fingerprint=$3 AND reconcile_after<=clock_timestamp()
             AND status IN ('PENDING','EXPIRED','RECONCILIATION_REQUIRED')
           ORDER BY reconcile_after,id LIMIT $1 FOR UPDATE SKIP LOCKED
         )
         UPDATE wallet_topups t SET reconcile_after=clock_timestamp() +
           CASE WHEN t.status='PENDING' THEN interval '1 minute' ELSE interval '1 hour' END
         FROM due WHERE t.id=due.id RETURNING t.id,t.payos_order_code`,
        [Math.min(Math.max(limit, 1), 100), this.repository.mode(), this.repository.merchantFingerprint()],
      )
    ).rows;
    let processed = 0;
    for (const row of rows) {
      try {
        const fact = await this.repository.provider.get(Number(row.payos_order_code));
        if (fact.orderCode !== Number(row.payos_order_code)) {
          await this.repository.pool.query(
            `UPDATE wallet_topups SET status='RECONCILIATION_REQUIRED',reconciliation_reason='ORDER_CODE_MISMATCH'
             WHERE id=$1 AND status<>'PAID_CREDITED'`,
            [row.id],
          );
          continue;
        }
        await this.ingest(fact, 'RECONCILE');
        processed += 1;
      } catch {
        await this.repository.pool.query(
          `UPDATE wallet_topups SET status='RECONCILIATION_REQUIRED',reconciliation_reason='PAYOS_CREATE_UNKNOWN'
           WHERE id=$1 AND status='PENDING' AND payos_payment_link_id IS NULL
             AND reconciliation_reason='PAYOS_CREATE_IN_PROGRESS'`,
          [row.id],
        );
      }
    }
    return processed;
  }
  recoverPending(limit = 20) {
    return recoverPending(this.repository, limit);
  }
  websiteStatusForCustomerOrder(publicCode: string, customerId: string): Promise<PaymentView> {
    return websiteStatusForCustomerOrder(this.repository, publicCode, customerId);
  }
  qr(token: string, user: string): Promise<string | null> {
    return qr(this.repository, token, user);
  }
  expireDue() {
    return expireDue(this.repository).then(async (count) => count + (await expireWalletTopups(this.repository)));
  }
  check(token: string, user: string): Promise<PaymentView> {
    return check(this.repository, token, user);
  }
  cancel(token: string, user: string): Promise<PaymentView> {
    return cancel(this.repository, token, user);
  }
  requestCustomerOrderCancellation(
    user: string,
    publicCode: string,
  ): Promise<{
    outcome: 'CANCELED' | 'PAID' | 'EXPIRED' | 'DENIED' | 'RECONCILE';
  }> {
    return requestCustomerOrderCancellation(this.repository, user, publicCode);
  }
  recoverCancellations(limit = 10): Promise<number> {
    return recoverCancellations(this.repository, limit);
  }
  webhook(body: unknown) {
    return webhook(this.repository, body);
  }
  ingest(fact: PayosFact, source: 'WEBHOOK' | 'RECONCILE') {
    return ingest(this.repository, fact, source);
  }
  drain(limit = 100) {
    return drain(this.repository, limit);
  }
  recoveryNotifications(send: (userId: string, text: string) => Promise<void>) {
    return recoveryNotifications(this.repository, send);
  }
  notifications(send: (userId: string, view: PaymentView) => Promise<void>) {
    return notifications(this.repository, send);
  }
  list(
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
    return list(this.repository, query, role);
  }
  detail(id: string, role: 'admin' | 'owner' = 'admin'): Promise<AdminPaymentDetail> {
    return detail(this.repository, id, role);
  }
  health(): Promise<PaymentHealth> {
    return health(this.repository);
  }
  metrics(): Promise<PaymentMetrics> {
    return metrics(this.repository);
  }
}
