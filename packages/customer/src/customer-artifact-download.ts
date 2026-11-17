import type { Pool, PoolClient } from 'pg';
import type { AccessRow } from './customer-access-types.js';
import { withAccessTransaction } from './customer-access-types.js';
import { CustomerAccessAudit } from './customer-access-audit.js';
import { CustomerOrderEligibility } from './customer-order-eligibility.js';
import {
  CustomerAccessError,
  accessHash,
  CustomerAccessRateLimit,
  validAccessToken,
} from './customer-access-session.js';

export class CustomerArtifactDownload {
  constructor(
    private readonly pool: Pool,
    private readonly eligibility: CustomerOrderEligibility,
    private readonly rate: CustomerAccessRateLimit,
    private readonly audit: CustomerAccessAudit,
  ) {}

  async download<T>(
    session: string | undefined,
    code: string,
    build: (order: AccessRow, fulfillment: AccessRow) => T,
  ): Promise<T> {
    if (
      !session ||
      !validAccessToken(session) ||
      !(
        await this.pool.query(
          'SELECT 1 FROM customer_web_sessions WHERE session_hash=$1 AND expires_at>now() AND revoked_at IS NULL',
          [accessHash(session)],
        )
      ).rowCount
    )
      throw new CustomerAccessError('UNAUTHORIZED', 401);
    await this.rate.check(`download:${accessHash(session)}`, 10);
    return withAccessTransaction(this.pool, async (client) =>
      this.build(client, await this.eligibility.authorized(client, session, code), build),
    );
  }

  async downloadForCustomer<T>(
    customerId: string,
    code: string,
    build: (order: AccessRow, fulfillment: AccessRow) => T,
  ): Promise<T> {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(customerId)
    )
      throw new CustomerAccessError('UNAUTHORIZED', 401);
    await this.rate.check(`download:customer:${customerId}`, 10);
    return withAccessTransaction(this.pool, async (client) =>
      this.build(client, await this.eligibility.forCustomer(client, customerId, code), build),
    );
  }

  private async build<T>(
    client: PoolClient,
    order: AccessRow,
    build: (order: AccessRow, fulfillment: AccessRow) => T,
  ): Promise<T> {
    if (order.fulfillment_state === 'DELIVERY_UNCERTAIN')
      throw new CustomerAccessError('DELIVERY_UNCERTAIN', 409);
    if (order.fulfillment_state !== 'DELIVERED')
      throw new CustomerAccessError('NOT_DELIVERED', 409);
    if (!order.artifact_available) throw new CustomerAccessError('ZIP_UNAVAILABLE', 409);
    const fulfillment = (
      await client.query(
        'SELECT * FROM fulfillments WHERE order_id=$1 AND owner_telegram_snapshot IS NOT DISTINCT FROM $2 FOR SHARE',
        [order.id, order.owner_telegram_snapshot],
      )
    ).rows[0];
    if (!fulfillment) throw new CustomerAccessError('ZIP_UNAVAILABLE', 409);
    let result: T;
    try {
      result = build(order, fulfillment);
    } catch {
      throw new CustomerAccessError('ZIP_UNAVAILABLE', 409);
    }
    await this.audit.zipGenerated(client, order.id);
    return result;
  }
}
