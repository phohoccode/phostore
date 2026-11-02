# P03 Telegram customer bot flow

P03 uses grammY and the local PostgreSQL P02 read model. Button clicks never call SumiStore. The bot is private-chat scoped; group chats receive only an instruction to open a private chat.

| Entry                     | Screen                                                  | Actions                              |
| ------------------------- | ------------------------------------------------------- | ------------------------------------ |
| `/start`                  | welcome + store menu                                    | Products, Orders, Support, Help      |
| `/products` or Products   | approved categories, or truthful empty state            | all products, category, page         |
| product list              | bounded page of approved products                       | detail, previous/next                |
| detail                    | shop-approved title/description, VND price, stock label | preview only when effective sellable |
| preview                   | quantity 1 and overflow-safe total                      | back; no order/payment write         |
| `/orders`                 | current Telegram `from.id` orders only                  | home/support                         |
| `/support`, `/paysupport` | configured support text; payment unavailable in P03     | home                                 |
| `/terms`, `/help`         | editable terms and usage guidance                       | home                                 |

Callback data is HMAC-derived opaque `p...`/`c...` tokens. It is validated, bounded to Telegram's 64-byte limit, and re-read from the database before rendering. A stale/deleted/tampered callback is acknowledged and gets a safe unavailable screen. Callback queries use edit-first and reply fallback; `message is not modified` is a no-op.

Only a record with explicit shop approval, positive configured sale price/cost, fresh supplier data, active source, known positive stock, and margin/cost-review checks passing can reach preview. Null price is unconfigured and null stock is unknown.

Runtime polling is disabled by default. Enabling it requires `BOT_TEST_MODE=true`, `BOT_TEST_USER_IDS`, a 32-character callback secret, a local database, and a PostgreSQL advisory lock. Webhook registration, payment, supplier purchase and delivery remain disabled.

## Route map and messages

| Callback                                   | Result                                                                    |
| ------------------------------------------ | ------------------------------------------------------------------------- |
| `home`                                     | welcome and main menu                                                     |
| `cats:<page>`                              | six categories per page, All Products and Home                            |
| `list:all:<page>` / `list:c<token>:<page>` | configured product page, Previous/Next, Categories, Home                  |
| `detail:p<token>`                          | refreshed DB product detail; Back to category and Home                    |
| `preview:p<token>:1`                       | refreshed availability plus quantity 1 and total; Back to detail and Home |
| `orders`                                   | authenticated Telegram user's latest orders                               |
| `support`, `help`, `terms`, `paysupport`   | corresponding informational screen                                        |

Empty catalog: “Cửa hàng đang chuẩn bị danh mục sản phẩm.” Unavailable/invalid callback: “Sản phẩm không còn sẵn sàng hoặc nút đã cũ.” Database/transport failure: “Cửa hàng tạm thời chưa tải được thông tin.” Preview: “Thanh toán chưa được kích hoạt. Chưa tạo đơn hàng, chưa thu tiền.” Exact copy and keyboards live in `apps/bot/src/presenters.ts`.

P03 quantity UI is fixed at 1. The pure preview function validates positive integer quantity against the current known stock/config maximum and uses bigint arithmetic before converting to a safe VND number. No quantity callback is trusted.

Published products that become stale/empty/unconfigured disappear from lists; an existing detail token can still show a neutral stock/unavailable screen with no preview button. Unpublished, deleted or unapproved-title products resolve to unavailable. All text is sent without Markdown/HTML parse mode, with length limits and stripped control/bidi characters; customer buttons cannot select fonts or colors.

Unlisted test users and all groups in test mode receive no messages or callback acknowledgements. For non-test synthetic handler verification, group chats receive only the private-chat instruction. Allowed private callbacks are acknowledged before dispatch, including malformed/stale/duplicate callbacks. Per-user rendering is bounded (default 12/minute); rate-limited callbacks are still acknowledged, with no extra chat spam. Only bounded 429 retries are applied to message operations; ambiguous send failures are not retried blindly.
