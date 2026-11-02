# P03 customer data contract

The customer package is the only public read boundary used by the bot. It maps the P02 tables into these DTOs:

```ts
type CustomerCategory = { id: string; name: string; productCount: number };
type CustomerProduct = {
  id: string;
  title: string;
  description: string | null;
  categoryId: string | null;
  priceVnd: number | null;
  stockLabel: 'AVAILABLE' | 'LOW_STOCK' | 'OUT_OF_STOCK' | 'UNKNOWN';
  canPreview: boolean;
  quantityMax: number;
};
type CustomerPreview = {
  productId: string;
  title: string;
  quantity: number;
  unitPriceVnd: number;
  totalVnd: number;
  paymentEnabled: false;
};
```

IDs are opaque HMAC tokens, never supplier identifiers. Names/descriptions are customer-visible only after an explicit shop text audit update; an unreviewed source name is not rendered. `sale_price_vnd` is never converted from null to zero. Unknown/stale stock cannot preview. Order queries join the current Telegram ID and return public code, approved product title, quantity, amount and coarse state only.

The DTO and serialized screens contain no supplier cost, wallet/balance, external IDs, margin/audit/source payload, credentials, raw provider response or internal UUID. Preview has no persistence side effect. Future payment phases must revalidate price, stock and sellability and create immutable snapshots.

## Mapping and approval

- `store_products.display_name` requires `overrides_updated_at` and an existing `STORE_PRODUCT_UPDATED` audit whose `fields` includes `title`. This uses the existing P02 authenticated write boundary and adds no migration or public mutation endpoint.
- `display_description` is projected only after an audit with `description`; otherwise null. P02 sync never overwrites approved shop fields. No fallback reads source name/description into the DTO.
- Category name comes from the normalized P02 category, and category count includes only approved effective-sellable products. Category IDs are opaque too. Unclassified products are reachable through All Products.
- `sale_price_vnd` is range checked as a positive safe integer; `priceVnd=null` is retained on old detail tokens when unconfigured. Source cost is consulted internally only for the existing minimum margin/cost-review policy, and is never serialized.
- Stock labels derive from known local stock plus freshness. Preview requires active source, positive known stock, configured price/cost, freshness, merchant publish intent and margin/cost-review checks. This is stricter than the privileged P02 DTO, which is unchanged.
- Product page: `{items,page,pageSize,total,hasNext,categoryId}`; stable `sort_order,id` ordering with a 10,000 candidate ceiling and page validation. Products are filtered before pagination, so unsafe products cannot leave purchasable gaps in the DTO.
- Token format is `p`/`c` + 18 base64url HMAC characters, bound to the shop/category UUID and a server secret. Tokens contain no identity/price/stock. Changing the secret invalidates old buttons. Every detail/preview queries current DB state.

## Order/customer identity

`CustomerOrder` contains `publicCode`, approved `productTitle` (or generic “Sản phẩm”), `quantity`, safe `amountVnd`, `createdAt`, and state `PENDING_PAYMENT | PAID | PROCESSING | DELIVERED | EXPIRED | ATTENTION`. Expired payment is not silently treated as pending/paid; mismatch/reconciling/failure becomes ATTENTION. Price comes from the immutable unit-price snapshot times quantity. No supplier order metadata or fulfillment material is returned.

Identity is always Telegram `from.id`, scoped to a private chat. `/start` stores only the Telegram numeric ID using `ON CONFLICT DO NOTHING`; it does not persist names, handles or message content. Update dedupe stores `update_id`, timestamp and SHA-256 hash, with a unique DB key; no raw Telegram body is retained. The application is configured for one bot token per database.

## Deterministic test shape

Repository/bot tests insert local-only SQL data in isolated schemas, then approve via the actual P02 repository:

```json
{
  "title": "Gói đã duyệt",
  "description": "Mô tả đã duyệt",
  "priceVnd": 25000,
  "stockLabel": "AVAILABLE",
  "canPreview": true,
  "quantityMax": 1
}
```

The complete DTO also contains opaque product/category tokens. Tests use source sentinel text to prove it is absent from serialization. These test records are not loaded into runtime or the persistent catalog. The persistent real P02 catalog is read separately by `pnpm test:p03:local`.
