# Telegram navigation lifecycle audit — 2026-11-18

## Root cause and audited paths

The old `apps/bot/src/bot-render.ts` allowed editing an active anchor when
`!ctx.callbackQuery && active.messageId`. A reply-keyboard Products action followed
`bot-routes.ts` → `bot-catalog-handlers.ts` → `render()` →
`ctx.api.editMessageText(chat, oldAnchor, ...)`. Payments/delivery could already be
below that anchor. The new screen therefore appeared above the newest messages.
The renderer also edited unknown callback sources, and registered order links,
order results and important instructions as transient anchors.

Audited presentation paths:

| Path | Role and behavior after this change |
| --- | --- |
| Commands and persistent reply keyboard → routes → catalog/order/support handlers → renderer | Always `sendMessage`; send first, persist next, clean previous eligible navigation last. |
| Inline keyboard and callback query → middleware → routes | ACK before DB/lock; reject retired navigation and out-of-order updates before handlers/draft mutations. |
| Categories, product lists, details, quantity, pre-payment confirmation, temporary errors | Navigation; explicit screen kind; only tracked navigation IDs qualify for cleanup. |
| Orders, order links/status/cancellation results, support/help/terms, account-link confirmation | Persistent; never registered as navigation, edited or deleted by renderer. |
| `payments.ts` (`sendPhoto`, `editMessageText`, `editMessageCaption`, cancellation presentation) | Existing persistent payment presentation retained. Navigation is protected before a possible conversion to payment text. |
| `bot-polling.ts` payment notification `sendMessage` | Persistent; unchanged. |
| `packages/fulfillment/src/delivery.ts` Telegram delivery `sendMessage`/`sendDocument` | Persistent; unchanged. |
| `deleteMessage` | Only navigation lifecycle, only IDs previously registered by the bot; no user-message cleanup. |
| `editMessageReplyMarkup` | No existing runtime call path found. Old failed-delete keyboards remain inert through the callback gate. |

Navigation always sends at the bottom, including pagination. The bot cannot
reliably determine whether external fulfillment/notification writers have placed
new messages below an anchor, so internal edits would not establish the requested
ordering guarantee. The inline keyboard accompanies its new message. The existing
reply keyboard is installed once and its installed flag survives restart.

## Coordination and persistence

Migration `0059_telegram_navigation_lifecycle.sql` extends the existing PostgreSQL
session with user/chat/thread scope, screen kind, active flag and reply-keyboard
metadata. A metadata-only message ledger identifies retired navigation callbacks;
a per-conversation update watermark rejects updates arriving out of order.
Telegram may randomize update IDs after a week of inactivity, so the watermark
expires after six days without updates. No message bodies, customer inputs,
credentials, order payloads or payment payloads are stored in these tables.

The complete handler runs under a reentrant conversation queue and PostgreSQL
advisory lock on a dedicated connection. The lock also coordinates instances;
state is reloaded while holding it. Lock polling is bounded and some pool
capacity is reserved for business queries. The existing exclusive polling
consumer lock is unchanged. A repository used by the production bot needs a
real Pool with at least three connections.

Legacy rows are marked inactive rather than deleted from Telegram: the old
renderer did not record enough role information to establish deletion safety.
Persistent callback handlers retain their ownership checks and functionality.
Payment, fulfillment, payOS provider code and HTTP APIs have not been changed.

## Validation

Changed files:

- `apps/bot/src/bot-render.ts`, `navigation.ts`, `bot.ts`, `bot-routes.ts`,
  `presenters.ts`: rendering, lifecycle, callback/handler coordination and roles.
- `packages/customer/src/customer-identity.ts`, `customer-types.ts`, `index.ts`:
  persistence, provenance queries and database conversation locking.
- `supabase/migrations/0059_telegram_navigation_lifecycle.sql`: schema changes.
- `apps/bot/src/navigation.test.ts`, `navigation-migration.test.ts`, `p03.test.ts`,
  `polling-runtime.test.ts`: regressions and updated transport expectations.
- This audit report.

- Bot dependency build / TypeScript: pass.
- Complete bot suite: 86/86 pass; two subsequent additions passed separately
  (legacy migration upgrade and unknown send timeout), bringing coverage to 88 tests.
- Customer package tests: 16/16 pass.
- ESLint on changed TypeScript files and `git diff --check`: pass.
- Real PostgreSQL isolated schemas tested send-before-cleanup, Products after
  synthetic payment/status, Products → Orders → Products, retained instructions,
  stale callbacks after restart/delete failure, three fast actions, concurrent
  callbacks, two bot instances, independent users/chats/threads, keyboard state
  after restart, and migration from 0058 with a pre-existing anchor.
- Telegram transport is intercepted in tests; only the existing test QR provider
  is used. No Telegram test messages or actual payments were sent.
- Real Telegram test skipped: local config has `BOT_TEST_MODE=false`, no test
  user allowlist, and live payment mode. No dedicated safe test bot was verified.

## Deployment and limits

Apply migration 0059 before running the new bot build. It has only been exercised
in isolated local test schemas; production deployment/migration was not performed.

Telegram generally restricts deletion to messages less than 48 hours old, subject
to chat type and permissions. Not-found/non-deletable failures are logged and
ignored after the new screen is usable. Confirmed 429 responses use the existing
bounded retry (at most two retries, each retry-after at most five seconds).
Unknown send timeouts are not retried, avoiding an intentional duplicate send.
Navigation no longer calls edit APIs, eliminating navigation-specific
message-not-modified/edit-not-found failures; payment edit handling is unchanged.

A failed delete can leave an inert historical navigation message visible.
Telegram and PostgreSQL do not share a transaction: a process crash or ambiguous
network result between send and persistence can leave an untracked visible
message. This change does not promise exactly-once external delivery through
that failure window. It never scans/deletes arbitrary chat history to compensate.
Existing order-link expiration and one-time access rules remain unchanged.
