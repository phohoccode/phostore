# Custom emoji and native button setup

## Current state

`packages/contracts/src/bot-ui.ts` is the single registry. `BOT_EMOJI_CONFIG` is disabled and has no IDs because this repository contains no verified Custom Emoji ID or entitlement evidence. Every button therefore remains fully usable with Unicode fallback labels. The isolated tests exercise the enabled/disabled/invalid-ID branches without pretending that the fixture ID is real.

The installed lockfile resolves `grammy@1.46.0` and `@grammyjs/types@5.0.0`. Declarations expose `.icon()`, `.style()`, `.primary()`, `.success()`, and `.danger()`. Production uses valid raw fields through the registry (`style` and optional `icon_custom_emoji_id`) so the worker's raw Bot API transport shares the same contract.

## Adding a real asset safely

1. Use a safe owner-controlled Telegram account/bot and obtain the asset from a real message's `custom_emoji` entity or an authorized Telegram API response. For a received message, inspect `message.entities` for the `custom_emoji` type and read its `custom_emoji_id`; record the fallback character and intended semantic key. Never copy an ID from an untrusted screenshot or invent one.
2. Confirm the bot entitlement required by the Bot API: a bot with additional usernames purchased on Fragment, or messages sent to private/group/supergroup chats where the bot owner has Telegram Premium. Do not infer permission from a working token.
3. Call `bot.api.getCustomEmojiStickers(ids)` with 1–200 collected numeric IDs as strings. Check each returned sticker's `custom_emoji_id`, `type === 'custom_emoji'`, `is_animated` and `is_video`; both flags false means static. Asset metadata alone does not prove button entitlement or animation on a device. Animation is controlled by Telegram's asset/client, never by TypeScript, CSS or a GIF in a button.
4. Add only the numeric ID to the one `BOT_EMOJI_CONFIG.ids` map, set `enabled: true`, keep the Unicode label fallback, and run `pnpm --filter @sumistore/bot test` plus worker tests.
5. Test one harmless private-chat button on Telegram iOS, Android and Desktop. If Bot API returns a confirmed 400 naming icon/style, the code removes decoration once and repeats the same read/presentation request. It never retries a timeout, 403, 5xx, payment checkout, purchase, delivery or refund mutation.

Never put bot tokens, Premium account details or private sticker exports in this repository. The current report marks real-asset and real-client animation as **NOT VERIFIED**.

## Semantic fallback

`primary` is used for catalogue, buy and QR actions. `success` is used only for the explicit quote-to-QR confirmation. `danger` is only used for confirmed cancellation. Default navigation, copying, status, support, pagination and refund-request buttons omit color. Text remains sufficient when an old client ignores `style` and icons.

References: [InlineKeyboardButton](https://core.telegram.org/bots/api#inlinekeyboardbutton), [Bot API changelog](https://core.telegram.org/bots/api-changelog), [grammY InlineKeyboard](https://grammy.dev/ref/core/inlinekeyboard).

## Registry status by semantic key

| Key | Existing Unicode icon(s) | Desired asset concept | Actual ID | Current fallback |
|---|---|---|---|---|
| catalog | 🛍 | shopping bag | — | Unicode + label |
| category | none | category folder, optional | — | category name |
| product | none | product card, optional | — | title + price |
| buy | 🛒 | shopping cart | — | Unicode + label |
| quantity | none | quantity selector, optional | — | number or instruction |
| checkout | ✅ | explicit confirmation | — | Unicode + label |
| cancel | ✖️ | cancellation | — | Unicode + label |
| back | ⬅️ | back arrow | — | Unicode + label |
| home | 🏠 | home | — | Unicode + label |
| next | ➡️ | next arrow | — | Unicode + label |
| previous | ⬅️ | previous arrow | — | Unicode + label |
| order | 📦 / 🔎 | order/status | — | Unicode + label |
| support | 💬 / 📞 | customer support | — | Unicode + label |
| help | ℹ️ | information | — | Unicode + label |
| terms | 📋 | terms | — | Unicode + label |
| refresh | 🔄 | refresh/status check | — | Unicode + label |
| qr | 📷 | QR image | — | Unicode + label |
| copy | 📋 | clipboard | — | Unicode + label |
| open | 📄 | open order document | — | Unicode + label |
| refund | 💸 | refund request, not refunded | — | Unicode + label |

All custom-ID cells are intentionally unverified (`—`). The default config is one shared `BOT_EMOJI_CONFIG` object with `enabled: false` and an empty ID map.
