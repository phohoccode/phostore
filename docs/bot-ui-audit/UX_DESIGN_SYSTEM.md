# Native Telegram design decisions

Use one title, a blank line, then information needed for the next decision. Vietnamese uses “bạn” and “cửa hàng”; no fabricated service hours/warranty/refund promises. Product descriptions and credentials remain literal plain text, with explicit UTF-16 entities where useful. Money uses vi-VN VND; dates use dd/MM/yyyy HH:mm in Asia/Ho_Chi_Minh; UTC storage is untouched.

One shared registry: `packages/contracts/src/bot-ui.ts`. Its small presentation-only export is needed by grammY bot and worker's raw Bot API transport; no new package or dependency. Existing P12 content overrides remain authoritative. Fixed verified support contacts are available even when no override is configured.

| Role | Native style | Use |
|---|---|---|
| Main CTA | primary | Catalogue, buy, show QR |
| Explicit confirmation | success | Confirm quoted quantity/amount and create payment QR; never claims payment received |
| Destructive action | danger | Cancel unpaid order, with confirmation and engine ownership/state checks |
| Secondary | omitted | Back/home/paging/status/support/copy/refund request |

Most rows have 1–2 buttons. Numeric quantity presets can use 2 per row. Preserve requested category grid of 4 short labels; use 2 for long category names. Prices/product titles are one per row. Per-order copy/status share a row. Meaning remains in text when clients ignore styles/icons. No hex colors, CSS, GIF buttons or theme assumptions.

Default emoji mode has no IDs and no entitlement assumption. Use one Unicode icon per utility action, none on every numeric/category button. Verified optional icons replace a leading Unicode icon, never add a second one. Global configuration is disabled until a real ID and owner entitlement are verified. Both raw worker buttons and grammY use the same registry.

Empty catalogue, empty page, known out-of-stock, unverified stock, unavailable product, expired draft and failed load are separate states. Retry buttons reissue safe reads; checkout failure goes to existing order status/support before another attempt. Do not claim remote send failure on an unacknowledged timeout.

Navigation edits text menus. QR information is retained: status checks edit its caption; home/catalogue opens a separate message. No edit/delete of delivered credentials. Explicit resend reuses the existing intent. A decoration fallback retries once only after a confirmed Bot API 400 identifying icon/style; no blind resend on timeout/5xx. Worker UNKNOWN semantics remain unchanged.

Official references checked 2026-11-08: [Bot API button fields](https://core.telegram.org/bots/api#inlinekeyboardbutton), [9.4 changelog](https://core.telegram.org/bots/api-changelog), [MTProto buttons](https://core.telegram.org/api/bots/buttons), [features](https://core.telegram.org/bots/features), [grammY InlineKeyboard](https://grammy.dev/ref/core/inlinekeyboard), [Keyboard](https://grammy.dev/ref/core/keyboard). Lockfile resolves grammY 1.46.0 and @grammyjs/types 5.0.0; installed declarations include `.icon`, `.style`, `.primary`, `.success`, `.danger`. Raw valid button objects are used for one worker/bot contract. No upgrade is needed. Client color/animation remains device/theme dependent and is NOT VERIFIED without real client tests.
