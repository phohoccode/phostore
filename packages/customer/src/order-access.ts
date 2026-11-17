import type { Pool } from 'pg';
import type { CustomerOrderWebView } from '@sumistore/contracts';
import { CustomerAccessAudit } from './customer-access-audit.js';
import { CustomerArtifactDownload } from './customer-artifact-download.js';
import { CustomerOrderEligibility } from './customer-order-eligibility.js';
import {
  CustomerAccessError,
  CustomerAccessRateLimit,
  CustomerSessionLinkAccess,
  customerFrontendOrigin,
} from './customer-access-session.js';
import type { AccessRow } from './customer-access-types.js';

export {
  CustomerAccessError,
  CustomerAccessRateLimit,
  CustomerSessionLinkAccess,
  accessHash,
  customerFrontendOrigin,
  customerWebOrigin,
  validAccessToken,
} from './customer-access-session.js';
export { eligibleArtifactSql, CustomerOrderEligibility } from './customer-order-eligibility.js';
export { CustomerArtifactDownload } from './customer-artifact-download.js';
export { CustomerAccessAudit } from './customer-access-audit.js';

/** Shared façade for the Bot and customer web BFF. */
export class CustomerOrderAccess {
  private readonly rate: CustomerAccessRateLimit;
  private readonly audit: CustomerAccessAudit;
  private readonly eligibility: CustomerOrderEligibility;
  private readonly links: CustomerSessionLinkAccess;
  private readonly artifacts: CustomerArtifactDownload;

  constructor(
    private readonly pool: Pool,
    private readonly origin: string,
    private readonly supportText = 'Quay lại Telegram và dùng /support để được hỗ trợ.',
  ) {
    if (customerFrontendOrigin(origin) !== origin)
      throw new CustomerAccessError('CUSTOMER_WEB_ORIGIN_INVALID', 503);
    this.rate = new CustomerAccessRateLimit(pool);
    this.audit = new CustomerAccessAudit();
    this.eligibility = new CustomerOrderEligibility();
    this.links = new CustomerSessionLinkAccess(pool, origin, this.rate, this.audit);
    this.artifacts = new CustomerArtifactDownload(pool, this.eligibility, this.rate, this.audit);
  }

  issueLinks(owner: string, publicCodes: string[]): Promise<Record<string, string>> {
    return this.links.issueLinks(owner, publicCodes);
  }

  redeem(raw: string, existingSession: string | undefined, clientBucket: string) {
    return this.links.redeem(raw, existingSession, clientBucket);
  }

  async detail(session: string | undefined, code: string): Promise<CustomerOrderWebView> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await this.eligibility.detail(client, session, code, this.supportText);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  download<T>(
    session: string | undefined,
    code: string,
    build: (order: AccessRow, fulfillment: AccessRow) => T,
  ): Promise<T> {
    return this.artifacts.download(session, code, build);
  }

  downloadForCustomer<T>(
    customerId: string,
    code: string,
    build: (order: AccessRow, fulfillment: AccessRow) => T,
  ): Promise<T> {
    return this.artifacts.downloadForCustomer(customerId, code, build);
  }
}
