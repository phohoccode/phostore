import type { Pool } from 'pg';
import type {
  AdminCustomerDetail,
  AdminCustomerPage,
  AdminOrderDetail,
  AdminOrderPage,
  AdminOverviewDto,
  CatalogWalletDto,
  OverviewTimelineRange,
} from '@sumistore/contracts';
import { readRevenueTimeline, type RevenueChannel } from './revenue-timeline.js';
import type {
  AdminCustomerQuery,
  AdminCustomerRole,
  AdminOrderQuery,
  AdminOverviewQuery,
} from './admin-read-shared.js';
import { getAdminOrder, listAdminOrders } from './admin-read-orders.js';
import {
  auditCustomerIdentityAccess,
  getAdminCustomer,
  listAdminCustomers,
} from './admin-read-customers.js';
import { readAdminOverview, readAdminWallet } from './admin-read-overview.js';

export type {
  AdminCustomerQuery,
  AdminCustomerRole,
  AdminOrderQuery,
  AdminOverviewQuery,
} from './admin-read-shared.js';

/** Admin read facade delegating orders, customers, and overview queries to focused domain modules. */
export class AdminReadRepository {
  constructor(
    private readonly pool: Pool,
    private readonly maxAgeSeconds = 60,
    private readonly purchaseInputKeyring?: Readonly<Record<string, string>>,
  ) {}

  revenueTimeline(range: OverviewTimelineRange, channel?: RevenueChannel) {
    return readRevenueTimeline(this.pool, range, new Date(), channel);
  }

  listOrders(
    query: AdminOrderQuery,
    role: AdminCustomerRole = 'admin',
  ): Promise<AdminOrderPage> {
    return listAdminOrders(this.pool, query, role);
  }

  getOrder(id: string, role: AdminCustomerRole = 'admin'): Promise<AdminOrderDetail | null> {
    return getAdminOrder(this.pool, this.purchaseInputKeyring, id, role);
  }

  listCustomers(
    query: AdminCustomerQuery,
    role: AdminCustomerRole = 'admin',
  ): Promise<AdminCustomerPage> {
    return listAdminCustomers(this.pool, query, role);
  }

  getCustomer(
    id: string,
    role: AdminCustomerRole = 'admin',
  ): Promise<AdminCustomerDetail | null> {
    return getAdminCustomer(this.pool, id, role);
  }

  auditCustomerIdentityAccess(
    subject: string,
    scope: 'LIST' | 'DETAIL',
    count: number,
  ): Promise<void> {
    return auditCustomerIdentityAccess(this.pool, subject, scope, count);
  }

  overview(query: AdminOverviewQuery): Promise<AdminOverviewDto> {
    return readAdminOverview(this.pool, this.maxAgeSeconds, query);
  }

  wallet(): Promise<CatalogWalletDto> {
    return readAdminWallet(this.pool, this.maxAgeSeconds);
  }
}
