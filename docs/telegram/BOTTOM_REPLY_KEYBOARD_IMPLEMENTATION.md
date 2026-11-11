# Persistent bottom reply keyboard implementation

## Telegram markup and routing

`apps/bot/src/presenters.ts` builds a grammY `Keyboard` with six exact-text buttons in a compact two-column grid. It sets `persistent`, `resized`, `oneTime(false)`, and a short input placeholder. The home `Screen` carries this keyboard as `replyKeyboard`.

`apps/bot/src/bot.ts` dispatches `message:text` through `ui.replyKeyboardRoute` before the custom-quantity state machine. Matching is exact, with the current editable label plus the shipped fallback label as an explicit alias. Unknown text remains ordinary user text; numeric input still reaches the `CUSTOM` quantity flow. Reply text never calls `answerCallbackQuery`; callback ACK behavior is unchanged.

## Reply vs inline vs command behavior

- Reply keyboard buttons send ordinary `message:text` updates and invoke the existing `catalog`, `myOrders`, `support`, `help`, `terms`, and `home` handlers.
- Inline keyboards remain on catalog, quantity, order, and payment screens. Their callbacks continue to be ACKed early and may edit the current bot message.
- Slash commands remain registered by `BOT_COMMANDS`. `/start <payload>` is still parsed by grammY and the existing handler renders home without changing the payload/referral contract.

Telegram does not allow a `ReplyKeyboardMarkup` on `editMessageText`. `render()` therefore uses the reply keyboard only for a newly sent home message. An inline callback that reaches home sends one keyboard-bearing home message instead of trying to edit with reply markup. Other callback screens continue to edit in place. The test reply hook now receives the same message options as the Telegram send path.

## Clean chat and safety

Reply navigation clears only the existing quantity draft for that owner/chat before entering a top-level route. No message deletion was added. Existing payment QR photos, order codes, links, ZIP/JSON/account fulfillment messages, and protected history are never targeted by this feature. Ownership, rate limiting, update claims, private-chat checks, stock checks, payment invariants, and fulfillment code remain in their existing handlers.

Keyboard construction is static and does not query the database. Catalog and order taps reuse the existing optimized repository reads. Home refreshes use a single Telegram send; no loading animation or additional network request is introduced.
