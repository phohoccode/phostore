/** V1 persisted-evidence policy, isolated from its runtime imports. SQL parity is tested. */
export const verifiedDeliverySql = `(o.payment_state='PAID' AND o.purchase_state='PURCHASED'
  AND o.fulfillment_state='DELIVERED' AND o.refund_state='NONE'
  AND EXISTS(SELECT 1 FROM fulfillments f
    JOIN LATERAL (SELECT da.outcome,da.channel,da.telegram_message_id FROM delivery_attempts da WHERE da.fulfillment_id=f.id
      ORDER BY da.attempted_at DESC,da.attempt_no DESC,da.id DESC LIMIT 1) latest ON true
    WHERE f.order_id=o.id AND f.state='DELIVERED' AND latest.outcome='SENT'
    AND f.owner_telegram_snapshot IS NOT DISTINCT FROM o.owner_telegram_snapshot
    AND octet_length(f.ciphertext)>0 AND octet_length(f.nonce)=12 AND octet_length(f.auth_tag)=16 AND f.key_version IS NOT NULL
    AND ((o.payment_mode='TEST' AND latest.channel='TELEGRAM'
        AND latest.outcome='SENT' AND latest.telegram_message_id ~ '^TEST_MESSAGE_[1-9][0-9]*$') OR
      (o.delivery_format='P08' AND latest.channel='TELEGRAM'
        AND (latest.telegram_message_id ~ '^[1-9][0-9]*$' OR
          (o.payment_mode='TEST' AND latest.telegram_message_id ~ '^TEST_MESSAGE_[1-9][0-9]*$'
            AND EXISTS(SELECT 1 FROM synthetic_purchase_authorizations a WHERE a.order_id=o.id)))) OR
      (o.delivery_format='ZIP_V1'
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

export const historicalArtifactPartsSql = `EXISTS (
    SELECT 1 FROM fulfillment_delivery_parts p WHERE p.fulfillment_id=f.id AND p.state='SENT'
  ) AND NOT EXISTS (
    SELECT 1 FROM fulfillment_delivery_parts p WHERE p.fulfillment_id=f.id
      AND (p.state='SENT' AND CASE WHEN o.sales_channel='WEBSITE'
        THEN p.message_id='WEB:'||f.id::text||':'||p.part_no::text
        ELSE p.message_id ~ '^[1-9][0-9]*$' END) IS NOT TRUE
  )`;

export const historicalArtifactSql = `(o.payment_state='PAID' AND o.purchase_state='PURCHASED'
  AND o.fulfillment_state='DELIVERED' AND o.refund_state='NONE'
  AND EXISTS (SELECT 1 FROM fulfillments f WHERE f.order_id=o.id AND f.state='DELIVERED'
    AND f.owner_telegram_snapshot IS NOT DISTINCT FROM o.owner_telegram_snapshot
    AND ${historicalArtifactPartsSql}))`;
