import type { QueryResultRow, Pool } from 'pg';
import type {
  CustomerCategory,
  CustomerOrder,
  CustomerProduct,
  CustomerProductPage,
} from '@sumistore/contracts';
import type { ShoppingDraftRepository } from './shopping.js';

export type TelegramCustomerProfile = {
  username?: string | null;
  first_name?: string | null;
  last_name?: string | null;
};

export type CustomerRepositoryOptions = {
  callbackSecret: string;
  maxAgeSeconds: number;
  pageSize?: number;
  lowStockThreshold?: number;
  quantityMax?: number;
  minMarginBps?: number;
  costIncreaseHaltBps?: number;
};

export type CustomerReadRepository = {
  ensureCustomer(telegramUserId: string, profile?: TelegramCustomerProfile): Promise<void>;
  claimUpdate(updateId: number, payloadHash: string): Promise<boolean>;
  categories(): Promise<CustomerCategory[]>;
  products(categoryToken: string | null, page: number): Promise<CustomerProductPage>;
  product(token: string): Promise<CustomerProduct | null>;
  orders(telegramUserId: string, page?: number, pageSize?: number): Promise<CustomerOrder[]>;
  ordersWindow?(telegramUserId: string, offset: number, limit: number): Promise<CustomerOrder[]>;
  navigationSession?(
    ownerTelegramId: string,
    chatId: string,
    threadId?: number,
  ): Promise<{
    messageId: number;
    messageKind: 'TEXT' | 'REPLY_HOME';
    version: number;
    screenKind?: string;
    active?: boolean;
    keyboardInstalled?: boolean;
  } | null>;
  saveNavigationSession?(
    ownerTelegramId: string,
    chatId: string,
    messageId: number,
    messageKind: 'TEXT' | 'REPLY_HOME',
    metadata?: { screenKind: string; threadId: number; keyboardInstalled: boolean },
  ): Promise<void>;
  clearNavigationSession?(
    ownerTelegramId: string,
    chatId: string,
    messageId?: number,
    threadId?: number,
    promoted?: boolean,
  ): Promise<void>;
  withNavigationLock?<T>(
    owner: string,
    chat: string,
    thread: number,
    task: () => Promise<T>,
  ): Promise<T>;
  isNavigationMessage?(
    owner: string,
    chat: string,
    thread: number,
    message: number,
  ): Promise<boolean>;
  claimNavigationUpdate?(
    owner: string,
    chat: string,
    thread: number,
    update: number,
  ): Promise<boolean>;
  retireNavigationMessage?(
    owner: string,
    chat: string,
    thread: number,
    message: number,
  ): Promise<void>;
  orderResolution?(
    telegramUserId: string,
    publicCode: string,
  ): Promise<{
    publicCode: string;
    title?: string;
    amountVnd?: number;
    paymentState: string;
    purchaseState: string;
    fulfillmentState: string;
    resolutionState: string;
    refundStatus: string | null;
    canRequestRefund: boolean;
    canCancel?: boolean;
    canceledAt?: string | null;
    refundConsiderationAmountVnd?: number | null;
  }>;
  requestRefund?(
    telegramUserId: string,
    publicCode: string,
  ): Promise<{ publicCode: string; resolutionState: string; refundStatus: string }>;
  drafts?: ShoppingDraftRepository;
};

export type Row = QueryResultRow;
export type CustomerPool = Pick<Pool, 'query'> | Pool;

export type CheckoutSnapshot = {
  shopId: string;
  supplierProductId: string;
  title: string;
  version: number;
  unitPriceVnd: number;
  costVnd: number;
  stockQty: number;
  supplierId?: string;
  supplierOfferId?: string;
  productType?: string;
  purchaseRequirements?: import('@sumistore/contracts').PurchaseRequirements;
};
