export const telegramDeliveryStateSql = `CASE
  WHEN bool_or(t.state='UNKNOWN') THEN 'DELIVERY_UNCERTAIN'
  WHEN bool_or(t.state='FAILED') THEN 'DELIVERY_FAILED'
  WHEN bool_and(t.state='SENT') AND bool_or(t.part_kind='CREDENTIAL_ZIP_DOCUMENT') THEN 'DELIVERED'
  WHEN bool_or(t.state='SENDING' OR t.attempts>0) THEN 'DELIVERING'
  WHEN count(*)>0 THEN 'QUEUED'
  END`;
