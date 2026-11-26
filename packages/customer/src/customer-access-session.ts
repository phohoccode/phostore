import { createHash, randomBytes } from 'node:crypto';
import { isIP } from 'node:net';
import type { Pool } from 'pg';
import { CustomerAccessAudit } from './customer-access-audit.js';
import { withAccessTransaction } from './customer-access-types.js';

export class CustomerAccessError extends Error {
  constructor(
    readonly code: string,
    readonly status = 403,
  ) {
    super(code);
  }
}

export const accessHash = (value: string) => createHash('sha256').update(value).digest('hex');
export const validAccessToken = (value: string) => /^[A-Za-z0-9_-]{43}$/.test(value);
const createToken = () => randomBytes(32).toString('base64url');

export function customerWebOrigin(returnUrl: string | undefined, allowLocal = false): string {
  try {
    const url = new URL(returnUrl ?? '');
    const host = url.hostname.toLowerCase();
    if (
      allowLocal &&
      url.protocol === 'http:' &&
      ['localhost', '127.0.0.1'].includes(host) &&
      url.port === '3000' &&
      !url.username &&
      !url.password
    )
      return url.origin;
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      (url.port && url.port !== '443') ||
      isIP(host.replace(/^\[|\]$/g, '')) ||
      !host.includes('.') ||
      /(^|\.)(localhost|local|internal|test|invalid)$/.test(host) ||
      host === 'sumistore.me' ||
      host.endsWith('.sumistore.me')
    )
      throw new Error();
    return url.origin;
  } catch {
    throw new CustomerAccessError('CUSTOMER_WEB_ORIGIN_INVALID', 503);
  }
}

export function customerFrontendOrigin(
  url: string | undefined,
  env: Readonly<Record<string, string | undefined>> = process.env,
): string {
  const local =
    env.APP_ENV !== 'production' && (env.NODE_ENV !== 'production' || env.APP_ENV === 'development');
  return customerWebOrigin(url || (local ? 'http://localhost:3000' : undefined), local);
}

export class CustomerAccessRateLimit {
  constructor(private readonly pool: Pool) {}

  async check(bucket: string, max: number): Promise<void> {
    const row = (
      await this.pool.query(
        `INSERT INTO customer_access_rates(bucket,hits) VALUES($1,1)
      ON CONFLICT(bucket) DO UPDATE SET hits=CASE WHEN customer_access_rates.window_start<now()-interval '1 minute' THEN 1 ELSE customer_access_rates.hits+1 END,
      window_start=CASE WHEN customer_access_rates.window_start<now()-interval '1 minute' THEN now() ELSE customer_access_rates.window_start END RETURNING hits`,
        [accessHash(bucket)],
      )
    ).rows[0]!;
    if (row.hits > max) throw new CustomerAccessError('RATE_LIMITED', 429);
  }
}

export class CustomerSessionLinkAccess {
  constructor(
    private readonly pool: Pool,
    private readonly origin: string,
    private readonly rate: CustomerAccessRateLimit,
    private readonly audit: CustomerAccessAudit,
  ) {}

  async issueLinks(owner: string, publicCodes: string[]): Promise<Record<string, string>> {
    if (
      !/^[1-9][0-9]{0,15}$/.test(owner) ||
      publicCodes.length > 10 ||
      new Set(publicCodes).size !== publicCodes.length
    )
      throw new CustomerAccessError('FORBIDDEN');
    await this.rate.check(`issue:${owner}`, 10);
    return withAccessTransaction(this.pool, async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        `customer-link:${owner}`,
      ]);
      const rows = (
        await client.query(
          `SELECT o.id,o.public_code,o.customer_id,o.owner_telegram_snapshot FROM orders o JOIN customers c ON c.id=o.customer_id
        WHERE o.public_code=ANY($2::text[]) AND o.owner_telegram_snapshot=$1 AND c.telegram_user_id=$1 ORDER BY o.created_at DESC,o.id DESC LIMIT 10`,
          [owner, publicCodes],
        )
      ).rows;
      const links: Record<string, string> = {};
      if (rows.length) {
        const orderIds = rows.map((row) => row.id as string);
        await client.query(
          'UPDATE customer_order_links SET revoked_at=now() WHERE order_id=ANY($1::uuid[]) AND consumed_at IS NULL AND revoked_at IS NULL',
          [orderIds],
        );
        const rawTokens = rows.map(() => createToken());
        await client.query(
          `INSERT INTO customer_order_links(token_hash,order_id,customer_id,owner_telegram,expires_at)
           SELECT x.token_hash,x.order_id,x.customer_id,$4,now()+interval '10 minutes'
           FROM unnest($1::text[],$2::uuid[],$3::uuid[]) AS x(token_hash,order_id,customer_id)`,
          [
            rawTokens.map(accessHash),
            orderIds,
            rows.map((row) => row.customer_id as string),
            owner,
          ],
        );
        rows.forEach((row, index) => {
          links[row.public_code] = `${this.origin}/customer/orders/open#token=${rawTokens[index]!}`;
        });
      }
      await this.audit.linksIssued(client, rows.length);
      return links;
    });
  }

  async redeem(raw: string, existingSession: string | undefined, clientBucket: string) {
    await this.rate.check(`redeem:${clientBucket}`, 20);
    if (!validAccessToken(raw)) throw new CustomerAccessError('LINK_EXPIRED', 410);
    return withAccessTransaction(this.pool, async (client) => {
      const link = (
        await client.query(
          `SELECT l.*,o.public_code FROM customer_order_links l JOIN orders o ON o.id=l.order_id JOIN customers u ON u.id=o.customer_id
        WHERE l.token_hash=$1 AND l.expires_at>now() AND l.revoked_at IS NULL
        AND l.customer_id=o.customer_id AND l.owner_telegram=o.owner_telegram_snapshot AND l.owner_telegram=u.telegram_user_id FOR UPDATE OF l`,
          [accessHash(raw)],
        )
      ).rows[0];
      if (!link) throw new CustomerAccessError('LINK_EXPIRED', 410);
      let sessionRaw =
        existingSession && validAccessToken(existingSession) ? existingSession : createToken();
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        `customer-session:${accessHash(sessionRaw)}`,
      ]);
      let session = (
        await client.query(
          'SELECT * FROM customer_web_sessions WHERE session_hash=$1 AND expires_at>now() AND revoked_at IS NULL FOR UPDATE',
          [accessHash(sessionRaw)],
        )
      ).rows[0];
      if (link.consumed_at) {
        const granted =
          session &&
          session.customer_id === link.customer_id &&
          session.owner_telegram === link.owner_telegram &&
          (
            await client.query(
              'SELECT 1 FROM customer_order_grants WHERE session_hash=$1 AND order_id=$2',
              [session.session_hash, link.order_id],
            )
          ).rowCount;
        if (!granted) throw new CustomerAccessError('LINK_EXPIRED', 410);
        return {
          sessionToken: sessionRaw,
          expiresAt: new Date(session.expires_at),
          publicCode: String(link.public_code),
          redirectPath: `/customer/orders/${encodeURIComponent(link.public_code)}`,
        };
      }
      if (
        session &&
        (session.customer_id !== link.customer_id || session.owner_telegram !== link.owner_telegram)
      )
        throw new CustomerAccessError('FORBIDDEN');
      if (!session) {
        if (
          (
            await client.query('SELECT 1 FROM customer_web_sessions WHERE session_hash=$1', [
              accessHash(sessionRaw),
            ])
          ).rowCount
        )
          sessionRaw = createToken();
        session = (
          await client.query(
            "INSERT INTO customer_web_sessions(session_hash,customer_id,owner_telegram,expires_at) VALUES($1,$2,$3,now()+interval '30 minutes') RETURNING *",
            [accessHash(sessionRaw), link.customer_id, link.owner_telegram],
          )
        ).rows[0]!;
      }
      await client.query(
        'INSERT INTO customer_order_grants(session_hash,order_id) VALUES($1,$2) ON CONFLICT DO NOTHING',
        [session.session_hash, link.order_id],
      );
      await client.query('UPDATE customer_order_links SET consumed_at=now() WHERE token_hash=$1', [
        accessHash(raw),
      ]);
      await this.audit.linkRedeemed(client, link.order_id);
      return {
        sessionToken: sessionRaw,
        expiresAt: new Date(session.expires_at),
        publicCode: String(link.public_code),
        redirectPath: `/customer/orders/${encodeURIComponent(link.public_code)}`,
      };
    });
  }
}
