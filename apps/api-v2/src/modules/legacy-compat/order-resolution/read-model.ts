import type { Pool } from 'pg';
import type { AdminOrderResolutionDto } from '@sumistore/contracts';
import { resolutionDto } from './projection.js';
import { select, resolution, resolutionAttentionSql, salesChannelSql } from './queries.js';

export class OrderResolutionReadModel {
  constructor(
    private readonly pool: Pool,
    private readonly verifierAvailable: boolean,
  ) {}
  async get(orderId: string, owner?: string): Promise<AdminOrderResolutionDto | null> {
    const row = (
      await this.pool.query(
        `${select} WHERE o.id=$1 ${owner ? 'AND o.owner_telegram_snapshot=$2' : ''}`,
        owner ? [orderId, owner] : [orderId],
      )
    ).rows[0];
    if (!row) return null;
    const events = (
      await this.pool.query(
        "SELECT action,actor_subject,created_at,metadata->>'reason' AS reason,metadata->>'hash' AS evidence_hash FROM refund_request_events WHERE order_id=$1 ORDER BY created_at,id",
        [orderId],
      )
    ).rows;
    return resolutionDto(
      {
        ...row,
        timeline: events.map((event) => ({
          action: String(event.action),
          actor: event.actor_subject ? String(event.actor_subject) : null,
          note: event.reason == null ? null : String(event.reason),
          referenceHash: event.evidence_hash == null ? null : String(event.evidence_hash),
          createdAt: new Date(event.created_at).toISOString(),
        })),
      },
      this.verifierAvailable,
    );
  }
  async list(
    status?: string,
    page = 1,
    limit = 25,
    overdue = false,
    channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN',
  ) {
    const values: unknown[] = [];
    const where: string[] = ["o.payment_state='PAID'"];
    // The default queue contains unresolved work; terminal history remains available by status.
    if (!status) where.push(resolutionAttentionSql);
    if (status) {
      values.push(status);
      where.push(`${resolution}=$${values.length}`);
    }
    if (overdue)
      where.push(
        "o.fulfillment_state<>'DELIVERED' AND o.refund_state<>'REFUNDED' AND o.created_at + interval '24 hours' < now()",
      );
    if (channel === 'UNKNOWN') where.push(`${salesChannelSql} IS NULL`);
    else if (channel) {
      values.push(channel);
      where.push(`${salesChannelSql}=$${values.length}`);
    }
    values.push(limit, (page - 1) * limit);
    const rowsQuery = this.pool.query(
      `${select} WHERE ${where.join(' AND ')} ORDER BY o.updated_at DESC,o.id DESC LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    );
    const countQuery = this.pool.query(
      `SELECT count(*)::int n FROM orders o LEFT JOIN refund_requests r ON r.order_id=o.id WHERE ${where.join(' AND ')}`,
      values.slice(0, -2),
    );
    const [rowsResult, countResult] = await Promise.all([rowsQuery, countQuery]);
    const rows = rowsResult.rows;
    const count = countResult.rows[0]?.n ?? 0;
    return {
      items: rows.map((row) => resolutionDto(row, this.verifierAvailable)),
      page,
      limit,
      total: Number(count),
    };
  }
}
