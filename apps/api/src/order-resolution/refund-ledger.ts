import type { PoolClient } from 'pg';
import type { RefundAdminActionInput } from '@sumistore/contracts';
import type { refundActionOutcome } from './policy.js';
import {
  OrderResolutionError,
  type RefundRow,
  type RefundEvidence,
  type RecordedRefundAction,
  type TrustedRefundVerification,
} from './types.js';

/** Persistence only. The caller owns the transaction and has validated the locked row. */
export async function persistReconciliation(
  client: PoolClient,
  row: RefundRow,
  subject: string,
  metadata: Record<string, unknown>,
) {
  const updated = await client.query(
    'UPDATE refund_requests SET revision=revision+1 WHERE id=$1 AND revision=$2',
    [row.id, row.revision],
  );
  if (updated.rowCount !== 1) throw new OrderResolutionError('REVISION_CONFLICT');
  await client.query(
    "INSERT INTO refund_request_events(refund_request_id,order_id,action,actor_subject,metadata) VALUES($1,$2,'RECONCILE',$3,$4::jsonb)",
    [row.id, row.order_id, subject, JSON.stringify(metadata)],
  );
  await client.query(
    "INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata) VALUES('P17_REFUND_RECONCILE','refund_request',$1,$2,$3::jsonb)",
    [row.id, subject, JSON.stringify(metadata)],
  );
  await client.query(
    `INSERT INTO recovery_notifications(order_id,event,reason_code)
    VALUES($1,'P17_REFUND_RECONCILE','REFUND_RECONCILE') ON CONFLICT(order_id,event) DO NOTHING`,
    [row.order_id],
  );
}

export async function persistRefundAction(
  client: PoolClient,
  row: RefundRow,
  action: Exclude<RecordedRefundAction, 'RECONCILE'>,
  subject: string,
  evidence: RefundEvidence | undefined,
  input: Partial<RefundAdminActionInput>,
  outcome: ReturnType<typeof refundActionOutcome>,
) {
  const { manual, transition, state } = outcome;
  const updated = await client.query(
    `UPDATE refund_requests SET revision=revision+1,status=$2,evidence_reference=COALESCE($3,evidence_reference),evidence_hash=COALESCE($4,evidence_hash),
    rejection_reason=CASE WHEN $2='REJECTED' THEN $5 ELSE rejection_reason END,
    manual_refund_amount_vnd=COALESCE($6,manual_refund_amount_vnd),manual_refund_method=COALESCE($7,manual_refund_method),manual_refund_transferred_at=COALESCE($8,manual_refund_transferred_at),manual_refund_notes=COALESCE($9,manual_refund_notes),manual_refund_confirmed=CASE WHEN $6 IS NOT NULL THEN true ELSE manual_refund_confirmed END
    WHERE id=$1 AND revision=$10`,
    [
      row.id,
      transition,
      evidence?.reference ?? null,
      evidence?.hash ?? null,
      input.reason?.trim() ?? null,
      manual ? input.amountVnd : null,
      manual ? input.method : null,
      manual ? new Date(input.transferredAt!) : null,
      manual ? input.reason!.trim() : null,
      row.revision,
    ],
  );
  if (updated.rowCount !== 1) throw new OrderResolutionError('REVISION_CONFLICT');
  await client.query('UPDATE orders SET order_resolution_state=$2 WHERE id=$1', [
    row.order_id,
    state,
  ]);
  await client.query(
    'INSERT INTO refund_request_events(refund_request_id,order_id,action,actor_subject,metadata) VALUES($1,$2,$3,$4,$5::jsonb)',
    [
      row.id,
      row.order_id,
      action,
      subject,
      JSON.stringify({
        ...evidence,
        reason: input.reason?.trim(),
        amountVnd: manual ? input.amountVnd : undefined,
        method: manual ? input.method : undefined,
        transferredAt: manual ? input.transferredAt : undefined,
      }),
    ],
  );
  await client.query(
    "INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata) VALUES('P17_REFUND_ACTION','refund_request',$1,$2,$3::jsonb)",
    [row.id, subject, JSON.stringify({ action, orderId: row.order_id })],
  );
  await client.query(
    `INSERT INTO recovery_notifications(order_id,event,reason_code)
    VALUES($1,$2,$3) ON CONFLICT(order_id,event) DO NOTHING`,
    [row.order_id, `P17_REFUND_${transition}`, `REFUND_${transition}`],
  );
}

export async function persistVerifiedRefund(
  client: PoolClient,
  row: RefundRow,
  subject: string,
  verified: TrustedRefundVerification,
  verifiedAt: Date,
  hash: string,
) {
  const updated = await client.query(
    `UPDATE refund_requests
    SET revision=revision+1,status='REFUNDED',verified_by=$2,verified_at=$3
    WHERE id=$1 AND revision=$4 AND status='PENDING_CONFIRMATION'`,
    [row.id, verified.verifiedBy, verifiedAt, row.revision],
  );
  if (updated.rowCount !== 1) throw new OrderResolutionError('REVISION_CONFLICT');
  const order = await client.query(
    "UPDATE orders SET refund_state='REFUNDED',order_resolution_state='REFUNDED' WHERE id=$1 AND refund_state='REFUND_PENDING'",
    [row.order_id],
  );
  if (order.rowCount !== 1) throw new OrderResolutionError('REFUND_OUTCOME_UNCERTAIN');
  await client.query(
    `INSERT INTO refund_request_events(refund_request_id,order_id,action,actor_subject,metadata)
    VALUES($1,$2,'REFUNDED',$3,$4::jsonb)`,
    [
      row.id,
      row.order_id,
      subject,
      JSON.stringify({ verifiedBy: verified.verifiedBy, evidenceHash: hash }),
    ],
  );
  await client.query(
    `INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata)
    VALUES('P17_REFUND_VERIFIED','refund_request',$1,$2,$3::jsonb)`,
    [
      row.id,
      subject,
      JSON.stringify({
        orderId: row.order_id,
        verifiedBy: verified.verifiedBy,
        evidenceHash: hash,
      }),
    ],
  );
  await client.query(
    `INSERT INTO recovery_notifications(order_id,event,reason_code)
    VALUES($1,'P17_REFUND_REFUNDED','REFUND_REFUNDED') ON CONFLICT(order_id,event) DO NOTHING`,
    [row.order_id],
  );
}
