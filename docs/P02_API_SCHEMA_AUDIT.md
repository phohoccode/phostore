# P02 — Partner API schema audit

Date: 2026-11-02. Base origin: `https://sumistore.me`. Auth: `X-Partner-API-Key` from server environment. Only GET was used. No raw live responses were persisted as fixtures or printed. All fixture values in `packages/sumistore/src/fixtures.ts` are synthetic substitutions of the observed shape.

## Sources and evidence

`https://sumistore.me/api/tele-guide` returned HTTP 200 during P02. Its Partner section documents products/detail/categories/balance/orders, product filters `page`, `limit`, `search`, `category_id`, `in_stock_only=1`, VND wallet and Partner header. Other sections still describe **Tele API** with `X-Tele-API-ID` and HMAC. Those sections do not define Partner behavior. Partner has no HMAC in this implementation.

- Live list page=1/limit=2 and page=2/limit=2 returned HTTP 200 JSON. Echoed page/limit matched requests.
- A repeated page=1 request preserved the first product ID and its category ID. This is short-term stability evidence, not a permanent ID guarantee.
- Categories returned a root array under `data` (112 at initial probe); list products can refer to an additional category. Sync unions list category links and category endpoint rows. Category titles on products take precedence for a linked ID.
- Detail returned HTTP 200 with a product object under `data`, adding `description`.
- Balance returned HTTP 200; `currency` was VND, `balance` an integer. Account identifiers are discarded before persistence.
- Full live sync completed with 6 pages and 504 product rows. A second full smoke completed with the same 504 distinct source IDs and no duplicate local rows. Local DB also retains the synthetic P01 seed product, so local row totals may be 505. Catalog totals changed from 505 at the initial probe to 504 later; total is required to remain stable **within** a full scan.
- Product detail sync and wallet snapshot sync passed against live GET endpoints. Node had transient connect timeouts on two exploratory runs; later real client runs succeeded. HTTP success alone is not schema validation; successful P02 syncs also ran the parsers.

## Redacted sample shape

```text
products: {success:boolean, code:string, message:string,
  data:[{product_id:string, name:string, category:{id:number,name:string},
    currency:string, price:number, stock:number, is_available:boolean,
    price_original:number, price_formatted:string, delivery_format:string,
    max_purchase_quantity:number, warranty_hours:number, wholesale_pricing:array}],
  page:number, limit:number, total:number, count:number}
detail: {success:boolean,code:string,message:string,data:{...product,description:string}}
categories: {success:boolean,code:string,message:string,count:number,
  data:[{id:number,name:string,product_count:number}]}
balance: {success:boolean,code:string,message:string,
  data:{balance:number,currency:string,balance_formatted:string,
    telegram_id:number,username:string}}
```

## Mapping and validation

| Source | Internal field | Evidence / rule |
|---|---|---|
| `product_id` | `externalId`, `supplier_product_id` | Observed opaque string; no name-derived identity; safe path characters required |
| `category.id` | `external_category_id` | Observed integer; normalize integer/string IDs to text; FK uses existing `categories` UUID |
| `name` | supplier `name` | Required nonempty; does not replace existing shop title |
| detail `description` | supplier `description` | Observed string; optional/null tolerated. List does not contain description. PRODUCT refresh fills supplier detail; full list refresh preserves it |
| `price` + `currency=VND` | `cost_price_vnd` | Observed integer VND, supplier quote for quantity one. Integer safe range, >=0. No exchange-rate or float conversion |
| `price_original`, wholesale prices | discarded | Not the current single-unit acquisition quote; tier semantics not verified |
| `stock` | `stock_qty`, `stock_status` | Observed integer. 0 -> OUT_OF_STOCK; positive -> IN_STOCK; missing/null -> UNKNOWN. Boolean/string/negative/fraction rejected |
| `is_available` | `supplier_active` | Required boolean; separate from stock count |
| `data.balance`, currency | balance snapshot | Require VND, safe nonnegative integer; ignore formatted text and account fields |
| `page/limit/total/count` | scan cursor/counters | Require count==array length, limit<=100, stable total and echoed page/limit. Duplicate identity or incomplete page aborts full scan |
| extra source fields | discarded | Zod strips unmodeled fields; no raw supplier JSON or order data enters catalog |

`success` must be true; missing mandatory fields and unexpected money/currency fail closed with a safe code. Nullable stock/category are defensive compatibility cases, not claims that live nulls were observed. Product descriptions are plain data; the future UI must render text safely and must not execute supplier HTML.

## Remaining uncertainties

- No intentional bad-key, rate-limit or 5xx request was sent to the real service. 401/403/429/5xx/error schemas are tested through redacted synthetic transport fixtures; source error body is never trusted or persisted.
- Search/category/in-stock query keys are documented and encoded/tested; provider semantics for every filter combination are not guaranteed. Pagination has no documented snapshot token or stable sort. Same-size replacements/reordering during scanning cannot be disproved; duplicate/total/shrink guards are conservative protections.
- Long-term ID stability, quantity-tier pricing, upstream inventory reservation, rate-limit quota, resale rights and guarantees of white-label sanitation remain UNVERIFIED.
- GET orders remains a technical read-only boundary. It is never called by catalog sync, and no historical supplier accounts or credentials were imported.
- Partner purchase idempotency, reconciliation and payment behavior are outside P02 and remain unverified. Tele durable-purchase guidance must not be applied to Partner without evidence.
