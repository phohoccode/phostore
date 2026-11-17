import { createHash, randomBytes } from 'node:crypto';
import { isIP } from 'node:net';
import { verifiedCapturedPaymentSql } from './refund-request.js';
import { customerCancellationColumns } from './cancellation-policy.js';
import type { Pool, PoolClient, QueryResultRow } from 'pg';
import {
  customerOrderState,
  customerOrderPaymentState,
  canCustomerCancelOrder,
  customerOrderStatusLabels,
  type CustomerOrderWebView,
} from '@sumistore/contracts';

export class CustomerAccessError extends Error {
  constructor(
    readonly code: string,
    readonly status = 403,
  ) {
    super(code);
  }
}
export const accessHash = (value: string) => createHash('sha256').update(value).digest('hex');
const validToken = (value: string) => /^[A-Za-z0-9_-]{43}$/.test(value);
const token = () => randomBytes(32).toString('base64url');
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
  const local = env.NODE_ENV !== 'production' && env.APP_ENV !== 'production';
  return customerWebOrigin(url || (local ? 'http://localhost:3000' : undefined), local);
}
type Row = QueryResultRow;
const acknowledgedDeliveryPartSql = `(o.sales_channel='WEBSITE' AND p.message_id ~ '^WEB:[a-f0-9-]+:[1-9][0-9]*$') OR (o.sales_channel<>'WEBSITE' AND p.message_id ~ '^[1-9][0-9]*$')`;
const eligibleArtifactSql = `o.payment_state='PAID' AND o.purchase_state='PURCHASED' AND o.fulfillment_state='DELIVERED' AND o.refund_state='NONE'
 AND EXISTS(SELECT 1 FROM fulfillments f WHERE f.order_id=o.id AND f.owner_telegram_snapshot IS NOT DISTINCT FROM o.owner_telegram_snapshot AND f.state='DELIVERED'
 AND EXISTS(SELECT 1 FROM fulfillment_delivery_parts p WHERE p.fulfillment_id=f.id AND p.state='SENT' AND (${acknowledgedDeliveryPartSql}))
 AND NOT EXISTS(SELECT 1 FROM fulfillment_delivery_parts p WHERE p.fulfillment_id=f.id AND (p.state<>'SENT' OR p.message_id IS NULL OR NOT (${acknowledgedDeliveryPartSql}))))`;

/** Shared by Bot and Next customer BFF. Never imported into a browser bundle. */
export class CustomerOrderAccess {
  constructor(
    private readonly pool: Pool,
    private readonly origin: string,
    private readonly supportText = 'Quay lại Telegram và dùng /support để được hỗ trợ.',
  ) {
    if (customerFrontendOrigin(origin) !== origin)
      throw new CustomerAccessError('CUSTOMER_WEB_ORIGIN_INVALID', 503);
  }
  private async tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
    const c = await this.pool.connect();
    try {
      await c.query('BEGIN');
      const result = await fn(c);
      await c.query('COMMIT');
      return result;
    } catch (e) {
      await c.query('ROLLBACK');
      throw e;
    } finally {
      c.release();
    }
  }
  private async rate(bucket: string, max: number) {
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
  async issueLinks(owner: string, publicCodes: string[]): Promise<Record<string, string>> {
    if (
      !/^[1-9][0-9]{0,15}$/.test(owner) ||
      publicCodes.length > 10 ||
      new Set(publicCodes).size !== publicCodes.length
    )
      throw new CustomerAccessError('FORBIDDEN');
    await this.rate(`issue:${owner}`, 10);
    return this.tx(async (c) => {
      await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        `customer-link:${owner}`,
      ]);
      const rows = (
        await c.query(
          `SELECT o.id,o.public_code,o.customer_id,o.owner_telegram_snapshot FROM orders o JOIN customers c ON c.id=o.customer_id
        WHERE o.public_code=ANY($2::text[]) AND o.owner_telegram_snapshot=$1 AND c.telegram_user_id=$1 ORDER BY o.created_at DESC,o.id DESC LIMIT 10`,
          [owner, publicCodes],
        )
      ).rows;
      const links: Record<string, string> = {};
      if (rows.length) {
        const orderIds = rows.map((row) => row.id as string);
        await c.query(
          'UPDATE customer_order_links SET revoked_at=now() WHERE order_id=ANY($1::uuid[]) AND consumed_at IS NULL AND revoked_at IS NULL',
          [orderIds],
        );
        const rawTokens = rows.map(() => token());
        await c.query(
          `INSERT INTO customer_order_links(token_hash,order_id,customer_id,owner_telegram,expires_at)
           SELECT x.token_hash,x.order_id,x.customer_id,$4,now()+interval '10 minutes'
           FROM unnest($1::text[],$2::uuid[],$3::uuid[]) AS x(token_hash,order_id,customer_id)`,
          [
            rawTokens.map((raw) => accessHash(raw)),
            orderIds,
            rows.map((row) => row.customer_id as string),
            owner,
          ],
        );
        rows.forEach((row, index) => {
          const raw = rawTokens[index]!;
          links[row.public_code] = `${this.origin}/customer/orders/open#token=${raw}`;
        });
      }
      await c.query(
        "INSERT INTO audit_logs(action,aggregate_type,metadata) VALUES('CUSTOMER_LINKS_ISSUED','customer_access',jsonb_build_object('count',$1::int))",
        [rows.length],
      );
      return links;
    });
  }
  async redeem(raw: string, existingSession: string | undefined, clientBucket: string) {
    await this.rate(`redeem:${clientBucket}`, 20);
    if (!validToken(raw)) throw new CustomerAccessError('LINK_EXPIRED', 410);
    return this.tx(async (c) => {
      const link = (
        await c.query(
          `SELECT l.*,o.public_code FROM customer_order_links l JOIN orders o ON o.id=l.order_id JOIN customers u ON u.id=o.customer_id
        WHERE l.token_hash=$1 AND l.expires_at>now() AND l.revoked_at IS NULL
        AND l.customer_id=o.customer_id AND l.owner_telegram=o.owner_telegram_snapshot AND l.owner_telegram=u.telegram_user_id FOR UPDATE OF l`,
          [accessHash(raw)],
        )
      ).rows[0];
      if (!link) throw new CustomerAccessError('LINK_EXPIRED', 410);
      let sessionRaw = existingSession && validToken(existingSession) ? existingSession : token();
      // Serialize additions to the same browser session (including its initial binding).
      await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        `customer-session:${accessHash(sessionRaw)}`,
      ]);
      let session = (
        await c.query(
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
            await c.query(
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
        // A pre-session cookie may be bound once; never revive an expired/revoked session.
        if (
          (
            await c.query('SELECT 1 FROM customer_web_sessions WHERE session_hash=$1', [
              accessHash(sessionRaw),
            ])
          ).rowCount
        )
          sessionRaw = token();
        session = (
          await c.query(
            "INSERT INTO customer_web_sessions(session_hash,customer_id,owner_telegram,expires_at) VALUES($1,$2,$3,now()+interval '30 minutes') RETURNING *",
            [accessHash(sessionRaw), link.customer_id, link.owner_telegram],
          )
        ).rows[0]!;
      }
      await c.query(
        'INSERT INTO customer_order_grants(session_hash,order_id) VALUES($1,$2) ON CONFLICT DO NOTHING',
        [session.session_hash, link.order_id],
      );
      await c.query('UPDATE customer_order_links SET consumed_at=now() WHERE token_hash=$1', [
        accessHash(raw),
      ]);
      await c.query(
        "INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata) VALUES('CUSTOMER_LINK_REDEEMED','order',$1,'{}')",
        [link.order_id],
      );
      return {
        sessionToken: sessionRaw,
        expiresAt: new Date(session.expires_at),
        publicCode: String(link.public_code),
        redirectPath: `/customer/orders/${encodeURIComponent(link.public_code)}`,
      };
    });
  }
  private async authorized(
    c: PoolClient,
    sessionRaw: string | undefined,
    code: string,
  ): Promise<Row> {
    if (!sessionRaw || !validToken(sessionRaw)) throw new CustomerAccessError('UNAUTHORIZED', 401);
    const session = (
      await c.query(
        'SELECT * FROM customer_web_sessions WHERE session_hash=$1 AND expires_at>now() AND revoked_at IS NULL FOR SHARE',
        [accessHash(sessionRaw)],
      )
    ).rows[0];
    if (!session) throw new CustomerAccessError('UNAUTHORIZED', 401);
    const row = (
      await c.query(
        `SELECT o.*,(${eligibleArtifactSql}) AS artifact_available FROM orders o JOIN customers u ON u.id=o.customer_id JOIN customer_order_grants g ON g.order_id=o.id
      WHERE o.public_code=$1 AND g.session_hash=$2 AND o.customer_id=$3 AND o.owner_telegram_snapshot=$4 AND u.telegram_user_id=$4 FOR SHARE OF o`,
        [code, session.session_hash, session.customer_id, session.owner_telegram],
      )
    ).rows[0];
    if (!row) throw new CustomerAccessError('NOT_FOUND', 404);
    return row;
  }
  async detail(session: string | undefined, code: string): Promise<CustomerOrderWebView> {
    return this.tx(async (c) => {
      const r = await this.authorized(c, session, code);
      const resolution = (
        await c.query(
          `SELECT
        p17_resolution_state(o.payment_state,o.purchase_state,o.fulfillment_state,o.refund_state,r.status) AS state,
        r.status AS refund_status,pay.amount_vnd AS captured_amount_vnd,${customerCancellationColumns}
        FROM orders o LEFT JOIN refund_requests r ON r.order_id=o.id
        LEFT JOIN payment_intents i ON i.order_id=o.id AND i.superseded_by IS NULL LEFT JOIN payments p ON p.id=i.payment_id
        LEFT JOIN LATERAL (${verifiedCapturedPaymentSql}) pay ON true
        WHERE o.id=$1`,
          [r.id],
        )
      ).rows[0]!;
      const status = customerOrderState({
        payment_state: r.payment_state,
        purchase_state: r.purchase_state,
        fulfillment_state: r.fulfillment_state,
        intent_status: resolution.intent_status,
      });
      const metadata = r.delivery_metadata_snapshot ?? {};
      const text = (key: string) =>
        typeof metadata[key] === 'string' ? (metadata[key] as string) : null;
      return {
        publicCode: r.public_code,
        title: r.product_title_snapshot ?? 'Sản phẩm',
        quantity: r.quantity,
        unitPriceVnd: Number(r.sale_price_snapshot_vnd),
        totalVnd: Number(r.total_snapshot_vnd ?? Number(r.sale_price_snapshot_vnd) * r.quantity),
        createdAt: new Date(r.created_at).toISOString(),
        paymentState: customerOrderPaymentState(r.payment_state, resolution.intent_status),
        purchaseState: r.purchase_state,
        fulfillmentState: r.fulfillment_state,
        status,
        statusLabel: customerOrderStatusLabels[status],
        canCancel: canCustomerCancelOrder({ ...r, ...resolution }),
        canceledAt: r.canceled_at ? new Date(r.canceled_at).toISOString() : null,
        cancellationReason: r.cancellation_reason ?? null,
        expiresAt: r.payment_expires_at ? new Date(r.payment_expires_at).toISOString() : null,
        description: text('description'),
        usageGuide: text('instructions'),
        warranty: text('warranty'),
        deliveryFormat: r.delivery_format,
        artifactAvailable: Boolean(r.artifact_available),
        zipAvailable: Boolean(r.artifact_available),
        supportText: this.supportText,
        resolutionState: resolution.state,
        refundStatus: resolution.refund_status ?? null,
        refundConsiderationAmountVnd:
          resolution.captured_amount_vnd == null ? null : Number(resolution.captured_amount_vnd),
        canRequestRefund:
          r.payment_state === 'PAID' &&
          r.fulfillment_state !== 'DELIVERED' &&
          r.refund_state === 'NONE' &&
          !resolution.refund_status &&
          resolution.captured_amount_vnd != null,
        payment: null,
      };
    });
  }
  async download<T>(
    session: string | undefined,
    code: string,
    build: (order: Row, fulfillment: Row) => T,
  ): Promise<T> {
    if (
      !session ||
      !validToken(session) ||
      !(
        await this.pool.query(
          'SELECT 1 FROM customer_web_sessions WHERE session_hash=$1 AND expires_at>now() AND revoked_at IS NULL',
          [accessHash(session)],
        )
      ).rowCount
    )
      throw new CustomerAccessError('UNAUTHORIZED', 401);
    await this.rate(`download:${accessHash(session ?? '')}`, 10);
    return this.tx(async (c) => {
      const r = await this.authorized(c, session, code);
      return this.buildDownload(c, r, build);
    });
  }

  /**
   * Download path for an authenticated Customer identity. This intentionally
   * bypasses the legacy Telegram one-time-link grant, but keeps the same
   * escrow, fulfillment and audit checks as the legacy path.
   */
  async downloadForCustomer<T>(
    customerId: string,
    code: string,
    build: (order: Row, fulfillment: Row) => T,
  ): Promise<T> {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(customerId)
    )
      throw new CustomerAccessError('UNAUTHORIZED', 401);
    await this.rate(`download:customer:${customerId}`, 10);
    return this.tx(async (c) => {
      const r = (
        await c.query(
          `SELECT o.*,(${eligibleArtifactSql}) AS artifact_available
           FROM orders o
           WHERE o.public_code=$1 AND o.customer_id=$2::uuid
           FOR SHARE OF o`,
          [code, customerId],
        )
      ).rows[0];
      if (!r) throw new CustomerAccessError('NOT_FOUND', 404);
      return this.buildDownload(c, r, build);
    });
  }

  private async buildDownload<T>(
    c: PoolClient,
    r: Row,
    build: (order: Row, fulfillment: Row) => T,
  ): Promise<T> {
    if (r.fulfillment_state === 'DELIVERY_UNCERTAIN')
      throw new CustomerAccessError('DELIVERY_UNCERTAIN', 409);
    if (r.fulfillment_state !== 'DELIVERED') throw new CustomerAccessError('NOT_DELIVERED', 409);
    if (!r.artifact_available) throw new CustomerAccessError('ZIP_UNAVAILABLE', 409);
    const f = (
      await c.query(
        'SELECT * FROM fulfillments WHERE order_id=$1 AND owner_telegram_snapshot IS NOT DISTINCT FROM $2 FOR SHARE',
        [r.id, r.owner_telegram_snapshot],
      )
    ).rows[0];
    if (!f) throw new CustomerAccessError('ZIP_UNAVAILABLE', 409);
    let result: T;
    try {
      result = build(r, f);
    } catch {
      throw new CustomerAccessError('ZIP_UNAVAILABLE', 409);
    }
    await c.query(
      "INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata) VALUES('CUSTOMER_ZIP_GENERATED','order',$1,'{}')",
      [r.id],
    );
    return result;
  }
}
