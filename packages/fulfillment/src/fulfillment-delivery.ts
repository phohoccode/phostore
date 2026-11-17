import { plannedDeliveryChannel } from '@sumistore/contracts';
import { deliveryOrderState, deliveryJobState } from './delivery-state-machine.js';
import type { ClaimedJob } from '@sumistore/database';
import type { Claim } from './fulfillment-types.js';
import type { FulfillmentRepository } from './fulfillment-repository.js';
import { FulfillmentError } from './read.js';
import { randomUUID } from 'node:crypto';
import { decryptUtf8 } from '@sumistore/security';
import { formatDelivery, orderCopyPresentation, type DeliveryPart } from './delivery.js';

export async function claimDelivery(
  repo: FulfillmentRepository,
  job?: ClaimedJob,
): Promise<Claim | null> {
  await repo.context();
  return repo.tx(async (c) => {
    // As with purchase, an already leased job must not be skipped on contention.
    const j = (
      await c.query(
        `SELECT j.* FROM worker_jobs j ${repo.options.mode === 'TEST' ? 'JOIN synthetic_purchase_authorizations a ON a.order_id=j.aggregate_id' : ''} WHERE j.kind='DELIVERY' AND j.payload->>'phase'=$1 AND ${job ? "j.id=$2 AND j.state='RUNNING' AND j.lease_token=$3 AND j.lease_expires_at>now()" : "(j.state='QUEUED' OR (j.state='FAILED' AND j.last_error_code='USER_UNAVAILABLE' AND EXISTS(SELECT 1 FROM orders web_order WHERE web_order.id=j.aggregate_id AND web_order.sales_channel='WEBSITE'))) AND j.next_run_at<=now()"} ORDER BY j.created_at,j.id FOR UPDATE OF j ${job ? '' : 'SKIP LOCKED'} LIMIT 1`,
        job ? [repo.phase, job.id, job.leaseToken] : [repo.phase],
      )
    ).rows[0];
    if (!j) return null;
    const r = (
      await c.query(
        "SELECT o.*,f.id fulfillment_id,f.owner_telegram_snapshot fulfillment_owner,s.id purchase_id,s.partner_ref,s.supplier_product_id,s.unit_price_snapshot_vnd FROM orders o JOIN fulfillments f ON f.order_id=o.id JOIN supplier_purchases s ON s.order_id=o.id WHERE o.id=$1 AND s.state='PURCHASED' AND s.mode=$2 FOR UPDATE OF o,f,s",
        [j.aggregate_id, repo.options.mode],
      )
    ).rows[0];
    if (
      !r ||
      r.payment_state !== 'PAID' ||
      r.refund_state !== 'NONE' ||
      plannedDeliveryChannel(r.sales_channel) === 'UNKNOWN' ||
      !(
        repo.options.mode === 'LIVE'
          ? ['NOT_READY', 'DELIVERY_FAILED', 'DELIVERING']
          : ['NOT_READY', 'DELIVERY_FAILED']
      ).includes(r.fulfillment_state) ||
      r.owner_telegram_snapshot !== r.fulfillment_owner ||
      (repo.options.mode === 'TEST' && !repo.options.testOwnerIds.includes(r.fulfillment_owner))
    ) {
      await c.query(
        "UPDATE worker_jobs SET state='FAILED',last_error_code='DELIVERY_INELIGIBLE',locked_by=NULL,lease_token=NULL,lease_expires_at=NULL WHERE id=$1",
        [j.id],
      );
      await repo.review(c, j.aggregate_id, r?.purchase_id ?? null, 'DELIVERY_INELIGIBLE');
      return null;
    }
    const part =
      repo.options.mode === 'LIVE'
        ? (
            await c.query(
              "SELECT * FROM fulfillment_delivery_parts WHERE fulfillment_id=$1 AND state='PENDING' ORDER BY part_no FOR UPDATE LIMIT 1",
              [r.fulfillment_id],
            )
          ).rows[0]
        : null;
    if (repo.options.mode === 'LIVE' && !part)
      throw new FulfillmentError('NO_DELIVERY_PART_PENDING');
    const token = job?.leaseToken ?? randomUUID();
    const attempt = (
      await c.query(
        "INSERT INTO delivery_attempts(fulfillment_id,channel,attempt_no,outcome,delivery_part) VALUES($1,$2,$3,'STARTED',$4) RETURNING id",
        [
          r.fulfillment_id,
          repo.deliveryChannel(r.sales_channel),
          j.attempts + (job ? 0 : 1),
          part?.part_no ?? null,
        ],
      )
    ).rows[0]!;
    if (!job)
      await c.query(
        "UPDATE worker_jobs SET state='RUNNING',locked_by=$4,lease_token=$2,lease_expires_at=now()+make_interval(secs=>$3),attempts=attempts+1 WHERE id=$1",
        [j.id, token, repo.options.leaseSeconds ?? 60, 'P05_TEST_WORKER'],
      );
    await c.query("UPDATE orders SET fulfillment_state='DELIVERING' WHERE id=$1", [r.id]);
    await c.query("UPDATE fulfillments SET state='DELIVERING' WHERE id=$1", [r.fulfillment_id]);
    await repo.audit(
      c,
      r.id,
      r.purchase_id,
      'DELIVERY_STARTED',
      r.fulfillment_state,
      'DELIVERING',
      null,
      undefined,
      attempt.id,
    );
    return {
      supplierId: r.supplier_id,
      jobId: j.id,
      token,
      orderId: r.id,
      purchaseId: r.purchase_id,
      attemptId: attempt.id,
      fulfillmentId: r.fulfillment_id,
      ...(part ? { partNo: Number(part.part_no) } : {}),
      ownerId: r.fulfillment_owner,
      publicCode: r.public_code,
      title: r.product_title_snapshot,
      channel: repo.deliveryChannel(r.sales_channel),
      input: {
        productId: r.supplier_product_id,
        quantity: r.quantity,
        partnerRef: r.partner_ref,
        unitCostVnd: Number(r.unit_price_snapshot_vnd),
      },
    };
  });
}

export async function processDelivery(repo: FulfillmentRepository, claim: Claim) {
  await repo.context();
  const delivery = await repo.tx(async (c) => {
    await repo.locked(c, claim);
    const r = (
      await c.query(
        'SELECT * FROM fulfillments WHERE id=$1 AND order_id=$2 AND owner_telegram_snapshot=$3',
        [claim.fulfillmentId, claim.orderId, claim.ownerId],
      )
    ).rows[0];
    if (!r) throw new FulfillmentError('ENTITLEMENT_NOT_FOUND');
    const key = repo.options.keyring[r.key_version];
    if (!key) throw new FulfillmentError('ENCRYPTION_KEY_UNAVAILABLE');
    const items = JSON.parse(
      decryptUtf8(
        {
          ciphertext: r.ciphertext.toString('base64'),
          nonce: r.nonce.toString('base64'),
          authTag: r.auth_tag.toString('base64'),
          keyVersion: r.key_version,
        },
        key,
        `${claim.orderId}:${claim.ownerId}`,
      ),
    ) as unknown;
    const storedPart =
      repo.options.mode === 'LIVE'
        ? (
            await c.query(
              'SELECT part_kind FROM fulfillment_delivery_parts WHERE fulfillment_id=$1 AND part_no=$2',
              [claim.fulfillmentId, claim.partNo],
            )
          ).rows[0]
        : null;
    const part: DeliveryPart | undefined =
      repo.options.mode === 'LIVE'
        ? repo.liveParts(
            (await c.query('SELECT * FROM orders WHERE id=$1', [claim.orderId])).rows[0]!,
            items,
            storedPart?.part_kind === 'CREDENTIAL_ZIP_DOCUMENT',
          )[claim.partNo! - 1]
        : { text: formatDelivery(claim.publicCode, claim.title, items) };
    if (!part) throw new FulfillmentError('DELIVERY_PART_MISMATCH');
    if (repo.options.mode === 'LIVE' && storedPart?.part_kind !== (part.kind ?? 'LEGACY'))
      throw new FulfillmentError('DELIVERY_PART_MISMATCH');
    if (
      repo.options.mode === 'LIVE' &&
      (
        await c.query(
          "UPDATE fulfillment_delivery_parts SET state='SENDING',dispatch_started_at=now(),attempts=attempts+1 WHERE fulfillment_id=$1 AND part_no=$2 AND state='PENDING' RETURNING part_no",
          [claim.fulfillmentId, claim.partNo],
        )
      ).rowCount !== 1
    )
      throw new FulfillmentError('DELIVERY_ALREADY_DISPATCHED');
    if (
      (
        await c.query(
          "UPDATE delivery_attempts SET dispatch_started_at=now() WHERE id=$1 AND outcome='STARTED' AND dispatch_started_at IS NULL",
          [claim.attemptId],
        )
      ).rowCount !== 1
    )
      throw new FulfillmentError('DELIVERY_ALREADY_DISPATCHED');
    return part;
  });
  let response;
  if (claim.channel === 'WEBSITE') {
    // Website customers receive the encrypted artifact through the
    // authenticated download endpoint. There is no Telegram recipient or
    // external transport acknowledgement to wait for in this channel.
    response = {
      kind: 'SENT' as const,
      messageId: `WEB:${claim.fulfillmentId}:${claim.partNo ?? 1}`,
    };
  } else {
    try {
      response = await repo.telegram.sendPrivate({
        ownerId: claim.ownerId,
        ...delivery,
        ...orderCopyPresentation(delivery.text, claim.publicCode, delivery.entities),
        dedupeMarker: `delivery:${claim.orderId}`,
        disableLinkPreviews: true,
      });
    } catch {
      response = { kind: 'UNCERTAIN' as const, reason: 'TRANSPORT_UNKNOWN' as const };
    }
  }
  const result = response;
  await repo.tx(async (c) => {
    const j = await repo.locked(c, claim);
    if (repo.options.mode === 'LIVE')
      await c.query(
        "UPDATE fulfillment_delivery_parts SET state=$3,message_id=$4,last_error_code=$5 WHERE fulfillment_id=$1 AND part_no=$2 AND state='SENDING'",
        [
          claim.fulfillmentId,
          claim.partNo,
          result.kind === 'SENT'
            ? 'SENT'
            : result.kind === 'UNCERTAIN'
              ? 'SEND_UNKNOWN'
              : 'PENDING',
          result.kind === 'SENT' ? result.messageId : null,
          result.kind === 'SENT' ? null : result.reason,
        ],
      );
    const remaining =
      repo.options.mode === 'LIVE' && result.kind === 'SENT'
        ? Number(
            (
              await c.query(
                "SELECT count(*)::int n FROM fulfillment_delivery_parts WHERE fulfillment_id=$1 AND state<>'SENT'",
                [claim.fulfillmentId],
              )
            ).rows[0]!.n,
          )
        : 0;
    const next = deliveryOrderState(result, remaining);
    const reason = result.kind === 'SENT' ? null : result.reason;
    const retry =
      result.kind === 'NOT_SENT' &&
      result.reason === 'RATE_LIMITED' &&
      (repo.options.mode === 'LIVE'
        ? Number(
            (
              await c.query(
                'SELECT attempts FROM fulfillment_delivery_parts WHERE fulfillment_id=$1 AND part_no=$2',
                [claim.fulfillmentId, claim.partNo],
              )
            ).rows[0]!.attempts,
          )
        : j.attempts) < (repo.options.maxDeliveryAttempts ?? 3) &&
      Number.isInteger(result.retryAfterSeconds) &&
      result.retryAfterSeconds! >= 1 &&
      result.retryAfterSeconds! <= 300;
    await c.query('UPDATE orders SET fulfillment_state=$2 WHERE id=$1', [claim.orderId, next]);
    await c.query('UPDATE fulfillments SET state=$2 WHERE id=$1', [
      claim.fulfillmentId,
      next === 'DELIVERY_UNCERTAIN' ? 'DELIVERY_FAILED' : next,
    ]);
    await c.query(
      'UPDATE delivery_attempts SET outcome=$2,error_code=$3,telegram_message_id=$4,delivery_part=$5 WHERE id=$1',
      [
        claim.attemptId,
        result.kind === 'SENT' ? 'SENT' : result.kind === 'UNCERTAIN' ? 'UNCERTAIN' : 'FAILED',
        reason,
        result.kind === 'SENT' ? result.messageId : null,
        claim.partNo ?? 1,
      ],
    );
    if (!retry && reason) await repo.review(c, claim.orderId, claim.purchaseId, reason);
    await repo.audit(
      c,
      claim.orderId,
      claim.purchaseId,
      'DELIVERY_RESULT',
      'DELIVERING',
      next,
      reason,
      result.kind === 'SENT' ? result.messageId : undefined,
      claim.attemptId,
    );
    await repo.finishJob(
      c,
      claim,
      deliveryJobState(result, remaining, retry),
      reason,
      retry && result.kind === 'NOT_SENT'
        ? result.retryAfterSeconds! + Math.floor(Math.random() * 3)
        : undefined,
    );
  });
}
