import type { PurchaseResult } from '@sumistore/sumistore';
import type { FulfillmentRepository } from './fulfillment-repository.js';
import type { Claim } from './fulfillment-types.js';
import { FulfillmentError } from './read.js';
import { persistPurchaseEvidence } from './fulfillment-purchase-evidence.js';
import { settlePurchase } from './fulfillment-purchase-settlement.js';

export async function processPurchase(repo: FulfillmentRepository, claim: Claim) {
  await repo.context();
  // Check lease before the external boundary; durable STARTED means any crash is ambiguous.
  const { policy, provider } = await repo.tx(async (c) => {
    await repo.locked(c, claim);
    // Resolve capabilities only after the durable claim binding is fenced.
    const policy = repo.purchasePolicyFor(claim.supplierId);
    if (!policy.purchaseEnabled) throw new FulfillmentError('SUPPLIER_PURCHASE_POLICY_UNDECLARED');
    const provider = repo.providerFor(claim.supplierId);
    repo.purchaseAdapterFor(claim.supplierId);
    const supplier = (await c.query('SELECT status FROM suppliers WHERE id=$1', [claim.supplierId]))
      .rows[0];
    if (supplier?.status !== 'ENABLED') throw new FulfillmentError('SUPPLIER_DISABLED');
    if (
      (
        await c.query(
          "UPDATE purchase_attempts SET dispatch_started_at=now() WHERE id=$1 AND outcome='STARTED' AND dispatch_started_at IS NULL",
          [claim.attemptId],
        )
      ).rowCount !== 1
    )
      throw new FulfillmentError('PURCHASE_ALREADY_DISPATCHED');
    return { policy, provider };
  });
  let response: PurchaseResult;
  try {
    response = await provider.purchase(claim.input);
  } catch {
    response = { kind: 'AMBIGUOUS' as const, httpStatus: null, reason: 'TRANSPORT_UNKNOWN' };
  }
  // A supplier payment/pending order is never a customer delivery confirmation.
  let result =
    response.kind === 'PENDING'
      ? { ...response, kind: 'AMBIGUOUS' as const, reason: 'SUPPLIER_PENDING' }
      : response;
  console.info(
    JSON.stringify({
      service: 'fulfillment',
      event: 'supplier.purchase.result',
      supplier_id: claim.supplierId,
      order_id: claim.orderId,
      purchase_intent_id: claim.purchaseId,
      correlation_id: claim.attemptId,
      outcome: response.kind,
    }),
  );
  await persistPurchaseEvidence(repo, claim, policy, provider, response, result);
  // No SQL transaction is open during purchase(). A failed commit is recovered as ambiguous.
  if (repo.options.mode === 'LIVE' && result.kind === 'CONFIRMED') {
    const order = (await repo.pool.query('SELECT * FROM orders WHERE id=$1', [claim.orderId]))
      .rows[0]!;
    try {
      repo.liveParts(order, result.items, false);
    } catch {
      result = {
        kind: 'AMBIGUOUS',
        httpStatus: result.httpStatus,
        reason: 'DELIVERY_PACKAGING_INVALID',
      };
    }
  }
  await settlePurchase(repo, claim, policy, provider, response, result);
}
