import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import type {
  CustomerCategory,
  CustomerOrder,
  CustomerProduct,
  CustomerProductPage,
} from '@sumistore/contracts';
import { ShoppingDraftRepository, MAX_PURCHASE_QUANTITY } from './shopping.js';
import { CustomerCatalog } from './customer-catalog.js';
import { CustomerPricingPolicy } from './customer-pricing.js';
import { CustomerIdentity } from './customer-identity.js';
import { CustomerOrderActions } from './customer-order-actions.js';
import type {
  CheckoutSnapshot,
  CustomerReadRepository,
  CustomerRepositoryOptions,
  TelegramCustomerProfile,
} from './customer-types.js';

export { customerCancellationColumns, customerCancellationRiskSql } from './cancellation-policy.js';
export {
  requestOrderRefund,
  RefundRequestError,
  verifiedCapturedPaymentSql,
} from './refund-request.js';
export * from './order-access.js';
export { customerOrderStatusLabels } from '@sumistore/contracts';
export {
  ShoppingDraftRepository,
  MAX_PURCHASE_QUANTITY,
  parseQuantity,
  type ShoppingDraft,
} from './shopping.js';
export { BotContentStore, BotContentCache } from './bot-content.js';
export type {
  CustomerCategory,
  CustomerProduct,
  CustomerProductPage,
  CustomerOrder,
  CustomerPreview,
} from '@sumistore/contracts';
export type {
  TelegramCustomerProfile,
  CustomerReadRepository,
  CustomerRepositoryOptions,
  CheckoutSnapshot,
} from './customer-types.js';
export { CustomerCatalog } from './customer-catalog.js';
export { CustomerPricingPolicy, createPreview } from './customer-pricing.js';
export { CustomerIdentity } from './customer-identity.js';
export { CustomerOrderActions } from './customer-order-actions.js';

export class CustomerRepository implements CustomerReadRepository {
  readonly drafts: ShoppingDraftRepository;
  private readonly catalog: CustomerCatalog;
  private readonly identity: CustomerIdentity;
  private readonly ordersApi: CustomerOrderActions;

  constructor(
    pool: Pick<Pool, 'query'>,
    private readonly options: CustomerRepositoryOptions,
  ) {
    if (!options.callbackSecret || options.callbackSecret.length < 32)
      throw new Error('BOT_CALLBACK_SECRET is required');
    const pageSize = options.pageSize ?? 6;
    const quantityMax = options.quantityMax ?? MAX_PURCHASE_QUANTITY;
    if (
      !Number.isInteger(pageSize) ||
      pageSize < 1 ||
      pageSize > 20 ||
      !Number.isInteger(quantityMax) ||
      quantityMax < 1 ||
      quantityMax > 100
    )
      throw new Error('Invalid customer catalog limits');
    this.options = { ...options, pageSize, quantityMax };
    const pricing = new CustomerPricingPolicy(this.options);
    this.catalog = new CustomerCatalog(pool, this.options, pricing);
    this.identity = new CustomerIdentity(pool);
    this.ordersApi = new CustomerOrderActions(pool);
    this.drafts = new ShoppingDraftRepository(pool);
  }

  ensureCustomer(id: string, profile?: TelegramCustomerProfile) {
    return this.identity.ensureCustomer(id, profile);
  }
  claimUpdate(updateId: number, hash: string) {
    return this.identity.claimUpdate(updateId, hash);
  }
  categories(): Promise<CustomerCategory[]> {
    return this.catalog.categories();
  }
  products(category: string | null, page: number): Promise<CustomerProductPage> {
    return this.catalog.products(category, page);
  }
  product(token: string): Promise<CustomerProduct | null> {
    return this.catalog.product(token);
  }
  checkoutProductId(token: string): Promise<string | null> {
    return this.catalog.checkoutProductId(token);
  }
  checkoutSnapshot(token: string, lock = true): Promise<CheckoutSnapshot | null> {
    return this.catalog.checkoutSnapshot(token, lock);
  }
  orders(id: string, page = 1, pageSize = 10): Promise<CustomerOrder[]> {
    return this.ordersApi.orders(id, page, pageSize);
  }
  ordersWindow(id: string, offset: number, limit: number): Promise<CustomerOrder[]> {
    return this.ordersApi.ordersWindow(id, offset, limit);
  }
  orderResolution(id: string, code: string) {
    return this.ordersApi.orderResolution(id, code);
  }
  requestRefund(id: string, code: string) {
    return this.ordersApi.requestRefund(id, code);
  }
  navigationSession(id: string, chat: string) {
    return this.identity.navigationSession(id, chat);
  }
  saveNavigationSession(id: string, chat: string, messageId: number, kind: 'TEXT' | 'REPLY_HOME') {
    return this.identity.saveNavigationSession(id, chat, messageId, kind);
  }
  clearNavigationSession(id: string, chat: string, messageId?: number) {
    return this.identity.clearNavigationSession(id, chat, messageId);
  }
}

export function updateHash(update: unknown): string {
  return createHash('sha256').update(JSON.stringify(update)).digest('hex');
}
