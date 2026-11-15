import {
  normalizeDeliveryChannel,
  normalizeSalesChannel,
  type DeliveryChannelFields,
  type FulfillmentEvent,
} from '@sumistore/contracts';
/** SQL-only projections. No secret material is selected into Admin DTOs. */
export function deliveryChannelSql(order = 'o'): string {
  return `COALESCE((SELECT da.channel FROM delivery_attempts da JOIN fulfillments f ON f.id=da.fulfillment_id
    WHERE f.order_id=${order}.id ORDER BY da.attempted_at DESC,da.attempt_no DESC,da.id DESC LIMIT 1),'UNKNOWN')`;
}

export function deliveryFields(row: Record<string, unknown>): DeliveryChannelFields {
  const verified = row.delivery_verified === true;
  return {
    salesChannel: normalizeSalesChannel(row.sales_channel ?? row.intent_channel),
    deliveryChannel: normalizeDeliveryChannel(row.delivery_channel),
    deliveryEvidence: verified
      ? 'VERIFIED'
      : row.fulfillment_state === 'DELIVERED'
        ? 'UNVERIFIED'
        : 'NOT_DELIVERED',
    readyToDownload:
      verified && row.delivery_channel === 'WEBSITE' && row.delivery_format === 'ZIP_V1',
  };
}

export function serializeDeliveryEvent(row: Record<string, unknown>): FulfillmentEvent {
  const text = (value: unknown) => (value == null ? null : String(value));
  return {
    id: String(row.id),
    kind: String(row.kind),
    previousState: text(row.previous_state),
    nextState: text(row.next_state),
    reasonCode: text(row.reason_code),
    referenceHash: text(row.reference_hash),
    createdAt: new Date(String(row.created_at)).toISOString(),
    deliveryChannel: normalizeDeliveryChannel(row.delivery_channel),
    attemptNo: row.attempt_no == null ? null : Number(row.attempt_no),
    partNo: row.part_no == null ? null : Number(row.part_no),
    source: row.source as NonNullable<FulfillmentEvent['source']>,
  };
}

/** Persisted delivery evidence; runtime key availability is checked by the download endpoint. */
export function verifiedDeliverySql(order = 'o'): string {
  return `(${order}.payment_state='PAID' AND ${order}.purchase_state='PURCHASED'
    AND ${order}.fulfillment_state='DELIVERED' AND ${order}.refund_state='NONE'
    AND EXISTS(SELECT 1 FROM fulfillments f
      JOIN LATERAL (SELECT da.* FROM delivery_attempts da WHERE da.fulfillment_id=f.id
        ORDER BY da.attempted_at DESC,da.attempt_no DESC,da.id DESC LIMIT 1) latest ON true
      WHERE f.order_id=${order}.id AND f.state='DELIVERED' AND latest.outcome='SENT'
      AND f.owner_telegram_snapshot IS NOT DISTINCT FROM ${order}.owner_telegram_snapshot
      AND octet_length(f.ciphertext)>0 AND octet_length(f.nonce)=12 AND octet_length(f.auth_tag)=16 AND f.key_version IS NOT NULL
      AND ((${order}.payment_mode='TEST' AND latest.channel='TELEGRAM'
          AND latest.outcome='SENT'
          AND latest.telegram_message_id ~ '^TEST_MESSAGE_[1-9][0-9]*$') OR
        (${order}.delivery_format='P08' AND latest.channel='TELEGRAM'
          AND (latest.telegram_message_id ~ '^[1-9][0-9]*$' OR
            (${order}.payment_mode='TEST' AND latest.telegram_message_id ~ '^TEST_MESSAGE_[1-9][0-9]*$'
              AND EXISTS(SELECT 1 FROM synthetic_purchase_authorizations a WHERE a.order_id=${order}.id)))) OR
        (${order}.delivery_format='ZIP_V1'
          AND EXISTS(SELECT 1 FROM fulfillment_delivery_parts p WHERE p.fulfillment_id=f.id AND p.part_kind='CREDENTIAL_ZIP_DOCUMENT')
          AND NOT EXISTS(SELECT 1 FROM fulfillment_delivery_parts p WHERE p.fulfillment_id=f.id AND
            (p.state<>'SENT' OR p.message_id IS NULL OR NOT (
              (latest.channel='WEBSITE' AND p.message_id='WEB:'||f.id::text||':'||p.part_no::text) OR
              (latest.channel='TELEGRAM' AND p.message_id ~ '^[1-9][0-9]*$')
            ) OR NOT EXISTS(SELECT 1 FROM delivery_attempts da WHERE da.fulfillment_id=f.id
              AND da.channel=latest.channel AND da.delivery_part=p.part_no AND da.outcome='SENT'
              AND da.telegram_message_id=p.message_id)))
        )
      )
    ))`;
}

/** Both Admin repositories serialize the same event union, without payload/recipient fields. */
export function deliveryTimelineSql(orderParam: string): string {
  return `SELECT pe.id::text,pe.kind,pe.previous_state,pe.next_state,pe.reason_code,pe.reference_hash,pe.created_at,
      da.channel AS delivery_channel,da.attempt_no,da.delivery_part AS part_no,'PURCHASE_EVENT'::text AS source
    FROM purchase_events pe LEFT JOIN delivery_attempts da ON da.id=pe.delivery_attempt_id
      AND da.fulfillment_id IN (SELECT f.id FROM fulfillments f WHERE f.order_id=pe.order_id)
    WHERE pe.order_id=${orderParam}
    UNION ALL
    SELECT da.id::text,'DELIVERY_'||da.outcome,NULL::text,
      CASE WHEN da.outcome='SENT' THEN 'SENT' WHEN da.outcome='FAILED' THEN 'DELIVERY_FAILED'
        WHEN da.outcome='UNCERTAIN' THEN 'DELIVERY_UNCERTAIN' ELSE 'DELIVERING' END,
      da.error_code,NULL::text,da.attempted_at,da.channel,da.attempt_no,da.delivery_part,'DELIVERY_ATTEMPT'::text
    FROM delivery_attempts da JOIN fulfillments f ON f.id=da.fulfillment_id WHERE f.order_id=${orderParam}`;
}
