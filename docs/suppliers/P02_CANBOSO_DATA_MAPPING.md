# P02 — CanBoSo data mapping

The adapter is read-only and keeps supplier data separate from supplier_products, PhoStore store_products and customer orders. A CanBoSo offer is stored with enabled=false, no store_product_id and no legacy supplier product reference.

| Raw field | Normalized field | Rule |
|---|---|---|
| productId | supplier_offers.external_product_id | Unique only inside supplier_id=canboso |
| name, description | title, description | Validated length; no publish |
| productType | product_type / metadata | account, slot or upgrade_account |
| price.amount, price.currency | price_amount, price_currency | Decimal string preserved; no USD to VND conversion |
| availability.available | stock_count, stock_status | Missing/null becomes UNKNOWN |
| promotions, purchaseRequirements | safe metadata | Validated public catalog metadata only |
| balance, walletCurrency | supplier wallet/read state | Supplier-scoped, no aggregate wallet |
| orderCode, productName, status, quantity | supplier order metadata | Never creates a PhoStore customer order |
| payment amounts/timestamps | order metadata | Null preserved; unknown status becomes unknown |

Sensitive delivery.accounts is represented only as deliveryPresent in the pure purchase contract normalizer and then discarded. P02 stores no raw CanBoSo response.

## Category audit

The documented CanBoSo `GET /api/v2/telegram-buyer/products` response contains no `categoryId`, `categoryName`, or categories endpoint. It does provide a stable `emoji` grouping value (for example `grok`, `cursor`, and `microsoft_office_365`). The previous adapter discarded that grouping by setting both normalized category fields to `null`; the repository also returned an empty category list for `canboso` and did not join native offers to `categories`.

The read adapter now stores a deterministic `emoji:<slug>` category key and a display label in offer metadata. The catalog read path materializes those values under the `canboso:` namespace, joins them for Admin product rows, and exposes their counts through `/admin/catalog/categories?supplierId=canboso`. This is an inferred source grouping, not a category contract published by CanBoSo; products without a usable `emoji` remain `Chưa phân loại`.

## Redacted examples

    {"supplierId":"canboso","externalId":"slot_chatgpt_business","productType":"slot","price":{"amount":"18.259259","currency":"USD"},"stockStatus":"UNKNOWN"}

    {"supplierId":"canboso","supplierOrderId":"ORDER_REDACTED","status":"paid","amountVnd":"100000","amountUsd":null}
