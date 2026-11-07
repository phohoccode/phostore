# P12 commands audit (before implementation)

Source inspected on 2026-11-07. P11 worktree changes are retained. No Admin UI changes are planned.

| Command | Current menu description | Handler / source | Data / callbacks | Status | Required work |
| --- | --- | --- | --- | --- | --- |
| start | Trang chu | apps/bot/src/bot.ts:255 | ensureCustomer, home; no start payload routing | EXISTS | Configurable welcome |
| menu | Menu cua hang | same start/menu handler | home -> cats/orders/support/help | EXISTS | Configurable copy |
| danhmuc | Danh muc san pham | bot.ts:259 | CustomerRepository categories/products | EXISTS | Central menu registry |
| products | hidden alias | bot.ts:259 | same as danhmuc | EXISTS | Preserve hidden alias |
| nap | (retired) | no final handler | no wallet/top-up flow exists | DEPRECATED | Removed by user decision; sync stale Telegram menus |
| sodu | (retired) | no final handler | no wallet/balance flow exists | DEPRECATED | Removed by user decision; sync stale Telegram menus |
| donhang | Don hang cua toi | bot.ts:260 | same as orders | EXISTS | Shared pagination |
| orders | Tra cuu don hang | bot.ts:170,260 | CustomerRepository.orders -> CustomerOrderAccess.issueLinks -> ui.orders | INCOMPLETE | Owner-filtered pagination and explicit lifecycle labels |
| support | Ho tro khach hang | bot.ts:263 | ENV STORE_SUPPORT_TEXT | EXISTS | DB override |
| paysupport | Ho tro thanh toan | bot.ts:265 | support + fixed payment safety instructions | EXISTS | DB override without changing safety instructions |
| help | Huong dan su dung | bot.ts:262 | presenters.help | EXISTS | DB override |
| terms | Dieu khoan cua hang | bot.ts:264 | ENV STORE_TERMS_TEXT | EXISTS | DB override |
| cancel | hidden alias | bot.ts:266 | clears draft and shows home | EXISTS | Preserve hidden alias |

Line numbers above refer to the pre-P12 working source; final source may shift. All 11 menu commands have handlers. No new command is needed. Registry currently lives in bot.ts:37 and registerMenu:50 calls default-scope setMyCommands and setChatMenuButton. Telegram remote scopes/language overrides are not yet observed; source registration is not proof of remote state. Telegram 429 retry is bounded to two retries and retry_after <=5 seconds in reliability.ts.

## Handlers and navigation

bot.ts callbacks allowlist: home/orders/support/help/terms/paysupport, cats, list, detail, qty, q draft revision operations, paycheck/paycancel/payqr. Middleware acknowledges callbacks before rate limit and database update dedupe. Private chat is required; draft revision prevents stale purchase callbacks. Unknown callbacks show an unavailable screen. Message text only handles an active custom quantity draft; edited messages are not polled. /start payload is ignored (home), so no public-code authentication path is introduced.

## Orders and secure website

packages/customer/src/index.ts:263 filters customers.telegram_user_id from ctx.from.id and matching owner snapshot (legacy null allowed), orders newest first, LIMIT 10 without pagination. DTO has a coarse state; presenter includes ICT date, quantity, amount but no separate payment/purchase/delivery labels. P10 packages/customer/src/order-access.ts issueLinks additionally requires both customer and snapshot owner; short-lived random single-use token is hashed in DB, URL fragment is redeemed into HttpOnly session and explicit order grant. Download checks real ZIP delivery parts, receipt IDs, owner, refund state and authorization. The bot exposes no credentials or direct download URL. P10 tests cover cross-user access and ZIP gates. Legacy null-owner rows cannot receive access links.

## Content and admin

Static copy is in presenters.ts, bot.ts and payments.ts. Store name/support/terms come from ENV. There is no canonical editable bot-content registry. Product descriptions/warranty/instructions belong to catalog/delivery snapshots and will stay there. Security/payment warnings and monetary/status values remain code/DB controlled.

Existing settings JSONB and audit_logs tables (0001, actor_subject added 0004) can hold content revision and sync metadata. Existing OWNER checks in admin-settings.ts and Fastify admin auth in server.ts will be reused. Next BFF uses server session, rejects browser Authorization and protects mutation with Origin/CSRF. Only backend BFF mapping will change; Gemini owns the UI. Planned forward migration seeds only a new namespaced settings key, without overwriting existing operational settings.

## Final command decision and remote evidence

User explicitly chose to remove `/nap` and `/sodu`. Both are DEPRECATED and removed from the final registry and handlers; no wallet/top-up capability exists. Final menu has 9 commands. `/products` and `/cancel` remain hidden aliases. Tests assert retired commands have no handler and no menu entry. Run the explicit owner command-sync operation after deployment to remove stale remote entries; code changes alone do not alter Telegram's remote menu.

Read-only `getMyCommands` inspection on 2026-11-07 observed the original 11 commands in default/default-language scope. default, all_private_chats, all_group_chats and all_chat_administrators were inspected for default/vi/en languages (12 reads); the other 11 combinations were empty. Telegram has no API to enumerate arbitrary per-chat/per-member scopes or every language, so those are not claimed audited. No live setMyCommands or user message was sent. The implemented sync manages default and all_private_chats, default language; it does not erase unrelated customized scopes.
