# SumiStore bottom reply keyboard route inventory

The keyboard is deliberately limited to customer routes that already exist in the bot. Labels are taken from the existing editable `menu.*Label` content fields where available; the fallback text keeps old keyboards usable after a content deployment.

| Button label | Verified destination | Source and handler | Eligibility | Dispatch |
| --- | --- | --- | --- | --- |
| `🛍 Sản phẩm` | Product categories and catalog | `apps/bot/src/bot.ts` → `catalog(ctx)`; `/products` and `/danhmuc` use the same handler | Private customer chat after the existing middleware checks | Exact `message:text` match → `catalog(ctx)` |
| `📦 Đơn hàng` | Owner-bound order list | `apps/bot/src/bot.ts` → `myOrders(ctx)`; `/orders` and `/donhang` use the same handler | Private customer chat; repository reads use `ctx.from.id` | Exact `message:text` match → `myOrders(ctx)` |
| `💬 Hỗ trợ` | Customer support instructions and support link | `apps/bot/src/presenters.ts` → `support(content)`; `/support` uses it | Private customer chat | Exact `message:text` match → `ui.support(content)` |
| `ℹ️ Hướng dẫn` | Existing purchase and payment guidance | `apps/bot/src/presenters.ts` → `help()`; `/help` uses it | Private customer chat | Exact `message:text` match → `ui.help()` |
| `📋 Điều khoản` | Store terms | `apps/bot/src/presenters.ts` → `terms(content)`; `/terms` and inline `terms` use it | Private customer chat | Exact `message:text` match → `ui.terms(content)` |
| `🏠 Menu chính` | Welcome/home screen and keyboard refresh | `apps/bot/src/presenters.ts` → `home(content)`; `/start`, `/menu`, `/cancel` use it | Private customer chat; `/start` command parsing remains grammY's deep-link-aware parser | Exact `message:text` match → `ui.home(content)` |

The registry lives in `apps/bot/src/presenters.ts` (`replyKeyboardRoutes`, `replyKeyboardRoute`, and `replyKeyboard`). It intentionally does not expose admin routes, wallet/API/language/referral placeholders, or payment-only callbacks. Payment support remains available through `/paysupport` and existing inline order/payment flows.
