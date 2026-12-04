import { encryptUtf8 } from '@sumistore/security';
import type {
  PartnerPurchaseProvider,
  PurchaseResult,
  SupplierPurchasePolicy,
} from '@sumistore/sumistore';
import type { FulfillmentRepository } from './fulfillment-repository.js';
import type { Claim } from './fulfillment-types.js';

export async function persistPurchaseEvidence(
  repo: FulfillmentRepository,
  claim: Claim,
  policy: SupplierPurchasePolicy,
  provider: PartnerPurchaseProvider,
  response: PurchaseResult,
  result: Exclude<PurchaseResult, { kind: 'PENDING' }>,
) {
  // Persist evidence before presentation/dedupe can fail. This is not PURCHASED.
  // A database outage at this point remains uncertain and is never re-POSTed.
  if (repo.options.mode === 'LIVE') {
    const evidence = result.kind === 'CONFIRMED' ? result : result.evidence;
    if (evidence !== undefined)
      await repo.tx(async (c) => {
        await repo.locked(c, claim);
        const sealed = encryptUtf8(
          JSON.stringify(evidence),
          repo.options.keyring[repo.options.currentKeyVersion]!,
          repo.options.currentKeyVersion,
          `${claim.orderId}:${claim.ownerId}`,
        );
        await c.query(
          `UPDATE purchase_attempts SET evidence_ciphertext=$2,evidence_nonce=$3,evidence_auth_tag=$4,evidence_key_version=$5,
              http_status=$6,response_metadata=response_metadata || jsonb_build_object('evidenceFormat',$7::text) WHERE id=$1`,
          [
            claim.attemptId,
            Buffer.from(sealed.ciphertext, 'base64'),
            Buffer.from(sealed.nonce, 'base64'),
            Buffer.from(sealed.authTag, 'base64'),
            sealed.keyVersion,
            result.httpStatus,
            result.kind === 'CONFIRMED' ? 'CANONICAL_V1' : 'PROVIDER_RESPONSE',
          ],
        );
        if (
          policy.requiresReconciliation &&
          provider.lookupOrder &&
          'supplierOrderCode' in response &&
          response.supplierOrderCode
        )
          await c.query(
            `UPDATE supplier_purchases SET supplier_order_code=$2,
            supplier_poll_enabled=$3,supplier_next_poll_at=CASE WHEN $3 THEN clock_timestamp()+CASE WHEN supplier_id='lehai' THEN interval '5 seconds' ELSE interval '30 seconds' END ELSE NULL END
            WHERE id=$1`,
            [claim.purchaseId, response.supplierOrderCode, response.kind === 'PENDING'],
          );
      });
  }
}
