import { randomBytes } from 'node:crypto';
import type { Pool, QueryResultRow } from 'pg';
import type { CustomerProduct } from '@sumistore/contracts';

export const MAX_PURCHASE_QUANTITY = 100;
export type ShoppingDraft = {
  token: string;
  productToken: string;
  revision: number;
  stage: 'QUANTITY' | 'CUSTOM' | 'CONFIRM';
  quantity: number | null;
  unitPriceVnd: number | null;
  stock: number | null;
  version: number | null;
};
const view = (r: QueryResultRow): ShoppingDraft => ({
  token: r.token,
  productToken: r.product_token,
  revision: r.revision,
  stage: r.stage,
  quantity: r.quantity,
  unitPriceVnd: r.unit_price_vnd == null ? null : Number(r.unit_price_vnd),
  stock: r.stock_snapshot,
  version: r.version_snapshot,
});
export function parseQuantity(text: string): number | null {
  if (!/^[1-9][0-9]{0,2}$/.test(text.trim())) return null;
  const value = Number(text.trim());
  return value <= MAX_PURCHASE_QUANTITY ? value : null;
}
export class ShoppingDraftRepository {
  constructor(private readonly pool: Pick<Pool, 'query'>) {}
  async start(owner: string, chat: string, product: CustomerProduct): Promise<ShoppingDraft> {
    if (owner !== chat || !/^[0-9]{1,16}$/.test(owner) || !product.canPreview)
      throw new Error('INVALID_DRAFT');
    const result = await this.pool.query(
      `INSERT INTO bot_quantity_drafts(owner_telegram_id,chat_id,token,product_token,stage)
       VALUES($1,$2,$3,$4,'QUANTITY') ON CONFLICT(owner_telegram_id,chat_id) DO UPDATE SET
       token=EXCLUDED.token,product_token=EXCLUDED.product_token,stage='QUANTITY',revision=1,
       quantity=NULL,unit_price_vnd=NULL,stock_snapshot=NULL,version_snapshot=NULL,
       expires_at=now()+interval '10 minutes' RETURNING *`,
      [owner, chat, randomBytes(18).toString('base64url'), product.id],
    );
    return view(result.rows[0]!);
  }
  async current(owner: string, chat: string, token?: string): Promise<ShoppingDraft | null> {
    const result = await this.pool.query(
      `SELECT * FROM bot_quantity_drafts WHERE owner_telegram_id=$1 AND chat_id=$2
       AND expires_at>now()
       AND ($3::text IS NULL OR token=$3)`,
      [owner, chat, token ?? null],
    );
    return result.rows[0] ? view(result.rows[0]) : null;
  }
  async consumeExpiredCustom(owner: string, chat: string): Promise<boolean> {
    const result = await this.pool.query(
      `DELETE FROM bot_quantity_drafts WHERE owner_telegram_id=$1 AND chat_id=$2
       AND expires_at<=now() RETURNING stage`,
      [owner, chat],
    );
    return result.rows[0]?.stage === 'CUSTOM';
  }
  async clear(owner: string, chat: string): Promise<void> {
    await this.pool.query(
      'DELETE FROM bot_quantity_drafts WHERE owner_telegram_id=$1 AND chat_id=$2',
      [owner, chat],
    );
  }
  async change(
    owner: string,
    chat: string,
    draft: ShoppingDraft,
    stage: ShoppingDraft['stage'],
    product: CustomerProduct,
    quantity: number | null = null,
  ): Promise<ShoppingDraft | null> {
    if (
      product.id !== draft.productToken ||
      !product.canPreview ||
      (stage === 'CONFIRM' &&
        (quantity === null ||
          !Number.isInteger(quantity) ||
          quantity < 1 ||
          quantity > product.quantityMax))
    )
      return null;
    // Compare-and-swap rejects stale buttons and simultaneous text/preset selections.
    const result = await this.pool.query(
      `UPDATE bot_quantity_drafts SET stage=$5,quantity=$6,unit_price_vnd=$7,
       stock_snapshot=$8,version_snapshot=$9,revision=revision+1
       WHERE owner_telegram_id=$1 AND chat_id=$2 AND token=$3 AND revision=$4 AND expires_at>now() RETURNING *`,
      [
        owner,
        chat,
        draft.token,
        draft.revision,
        stage,
        quantity,
        product.priceVnd,
        product.availableStock ?? null,
        product.version ?? null,
      ],
    );
    return result.rows[0] ? view(result.rows[0]) : null;
  }
}
