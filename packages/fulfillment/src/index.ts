import type { Pool } from 'pg';
import type { ClaimedJob } from '@sumistore/database';
import type { PartnerPurchaseProvider, SupplierRegistry } from '@sumistore/sumistore';
import type { PrivateDeliveryTransport } from './delivery.js';
import type { Claim, FulfillmentOptions, TestFulfillmentOptions } from './fulfillment-types.js';
import { FulfillmentRepository } from './fulfillment-repository.js';
import { claimPurchase } from './fulfillment-purchase.js';
import { processPurchase } from './fulfillment-purchase-process.js';
import { claimDelivery, processDelivery } from './fulfillment-delivery.js';
import {
  reconcilePurchaseHistory,
  reconcilePurchaseEvidence,
  recover,
} from './fulfillment-recovery.js';
import { FulfillmentError } from './read.js';
import { pollPendingSupplierOrders } from './supplier-poll.js';
export type { FulfillmentOptions, TestFulfillmentOptions } from './fulfillment-types.js';
export * from './zip-delivery.js';
export * from './delivery.js';
export * from './read.js';
export * from './channel-projection.js';
export * from './recovery-notifications.js';

/** Public facade; domain modules share a single repository and runtime configuration. */
export class FulfillmentEngine {
  private readonly repository: FulfillmentRepository;
  constructor(
    pool: Pool,
    provider: PartnerPurchaseProvider | SupplierRegistry,
    telegram: PrivateDeliveryTransport,
    options: FulfillmentOptions,
  ) {
    this.repository = new FulfillmentRepository(pool, provider, telegram, options);
  }
  claimPurchase(job?: ClaimedJob) {
    return claimPurchase(this.repository, job);
  }
  processPurchase(claim: Claim) {
    return processPurchase(this.repository, claim);
  }
  claimDelivery(job?: ClaimedJob) {
    return claimDelivery(this.repository, job);
  }
  processDelivery(claim: Claim) {
    return processDelivery(this.repository, claim);
  }
  reconcilePurchaseHistory(orderId: string, actor: string, dryRun = true) {
    return reconcilePurchaseHistory(this.repository, orderId, actor, dryRun);
  }
  reconcilePurchaseEvidence(orderId: string, actor: string, dryRun = true) {
    return reconcilePurchaseEvidence(this.repository, orderId, actor, dryRun);
  }
  recover() {
    return recover(this.repository);
  }
  pollPendingSupplierOrders() {
    return pollPendingSupplierOrders(this.repository);
  }
  heartbeat(claim: Claim) {
    return this.repository.heartbeat(claim);
  }
  async purchaseTick() {
    await this.recover();
    const c = await this.claimPurchase();
    if (!c) return false;
    await this.repository.withHeartbeat(c, () => this.processPurchase(c));
    return true;
  }
  async deliveryTick() {
    await this.recover();
    const c = await this.claimDelivery();
    if (!c) return false;
    await this.repository.withHeartbeat(c, () => this.processDelivery(c));
    return true;
  }
}

/** Legacy TEST facade cannot be used to activate the production orchestrator. */
export class TestFulfillmentEngine extends FulfillmentEngine {
  constructor(
    pool: Pool,
    provider: PartnerPurchaseProvider,
    telegram: PrivateDeliveryTransport,
    options: TestFulfillmentOptions,
  ) {
    if (options.mode !== 'TEST') throw new FulfillmentError('P05_TEST_REQUIRED');
    super(pool, provider, telegram, options);
  }
}

export * from './purchase-adapters.js';
export { createDefaultPurchaseAdapters } from './purchase-adapter-defaults.js';
