import { createHash } from 'node:crypto';
import type { ApiV2Config } from '../../common/config/config.js';
import type { ReadExecutor } from '../../common/database/database.service.js';
import { FulfillmentV2Error } from '../../common/filters/http-errors.js';

export function liveSupplierFingerprint(config: ApiV2Config, supplier: string) {
  const credentials: Record<string, string | undefined> = {
    sumistore: config.API_V2_SUMISTORE_PARTNER_API_KEY,
    canboso: config.API_V2_CANBOSO_BUYER_API_KEY,
    vuavia: config.API_V2_VUAVIA_API_KEY,
  };
  const credential = Object.hasOwn(credentials, supplier) ? credentials[supplier] : undefined;
  return credential
    ? createHash('sha256').update(`api-v2:supplier:v1:${supplier}:${credential}`).digest('hex')
    : null;
}

export async function requireLiveSupplier(
  db: ReadExecutor, config: ApiV2Config, supplier: string, paymentCreatedAt?: Date,
) {
  const fingerprint = liveSupplierFingerprint(config, supplier);
  if (!config.API_V2_FULFILLMENT_LIVE_ENABLED || !fingerprint)
    throw new FulfillmentV2Error('SUPPLIER_CAPABILITY_UNAVAILABLE');
  const approved = (await db.query(
    `SELECT 1 FROM api_v2_fulfillment_supplier_control c
     JOIN api_v2_fulfillment_runtime_control rt ON rt.singleton
     JOIN suppliers s ON s.id=c.supplier_id
     WHERE rt.owner='API_V2' AND rt.enabled AND rt.approval_reference IS NOT NULL
       AND s.status='ENABLED' AND c.supplier_id=$1 AND c.enabled AND c.approval_reference IS NOT NULL
       AND c.live_approval_reference IS NOT NULL AND c.live_credential_fingerprint=$2
       AND c.live_cutover_at<=clock_timestamp() AND ($3::timestamptz IS NULL OR c.live_cutover_at<=$3)
       AND (c.supplier_id<>'canboso' OR EXISTS(
         SELECT 1 FROM canboso_purchase_control k WHERE k.singleton AND k.enabled
       ))
       AND (c.supplier_id<>'vuavia' OR EXISTS(
         SELECT 1 FROM vuavia_purchase_control v WHERE v.singleton AND v.enabled AND v.currency_verified
       ))`,
    [supplier, fingerprint, paymentCreatedAt ?? null],
  )).rows[0];
  if (!approved) throw new FulfillmentV2Error('SUPPLIER_CAPABILITY_UNAVAILABLE');
  return fingerprint;
}
