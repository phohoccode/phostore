# Telegram Bot handler and flow audit

## Scope and baseline

- Audit target: `apps/bot`, with the smallest required read interface change in `packages/customer`.
- Baseline was the clean `main` tree at `4980fda` (`perf(worker): batch lease recovery and fence shutdown`); no pre-existing local edits were overwritten.
- Entrypoint: `apps/bot/src/index.ts`. Bot composition and update routing live in `apps/bot/src/bot.ts`; presentation and callback builders are in `presenters.ts`; payment/QR presentation is in `payments.ts`; navigation serialization is in `navigation.ts`.
- The bot uses the canonical repository and payment interfaces. Handlers do not issue SQL, call suppliers, or create payment links directly.

## Update lifecycle

```text
Telegram update
  -> grammY middleware (trace/correlation)
  -> test allowlist, private-chat guard, callback ACK, rate limit
  -> repository.claimUpdate(update_id, hash) for idempotency
  -> profile refresh (bounded in-process hash cache)
  -> command / exact reply-keyboard route / callback router
  -> CustomerReadRepository or PaymentEngine
  -> NavigationLifecycle serialization and safe edit/reply
  -> Telegram response and structured phase trace
```

Same-chat renders are serialized by `NavigationLifecycle`; different chats can proceed independently. Stale callback message IDs are detected before an edit. A protected `notice:` callback cannot edit or delete the worker notification. Unknown or malformed callback data receives the unavailable screen without dispatching business work.

## Command and callback map

| Entry | Handler responsibility |
| --- | --- |
| `/start`, `/menu` | Render the home menu and content context |
| `/products`, `/danhmuc` | Read categories, or the first product page when no categories exist |
| `/orders`, `/donhang`, `orders[:page]` | Read owner-scoped order window, resolve safe links, render pagination |
| `/help`, `/support`, `/terms`, `/paysupport`, `/cancel` | Render informational/support screens |
| `cats:page`, `list:category:page` | Category and product pagination |
| `detail:token`, `qty:token`, `q:draft:revision:action` | Product detail, quantity and server-side draft transitions |
| `pay:*`, `paycheck:*`, `payqr:*`, `paycancel*:*` | Read or mutate the existing payment intent through `PaymentEngine`; QR bytes are sent only for checkout or explicit resend |
| `ordercheck:*`, `orderopen:*`, `ordercancel*:*`, `refundrequest:*` | Owner-scoped order resolution, link opening, cancellation and refund request |
| `home`, `support`, `help`, `terms`, `paysupport` | Safe navigation callbacks |

Callback data is grammar-validated, UTF-8 bounded to Telegram's 64-byte limit, and carries opaque signed/expiring tokens where applicable. The router never trusts a user-supplied price, quantity total, recipient, or owner identifier.

## Safety and reliability invariants observed

- `claimUpdate` makes duplicate updates no-ops across bot instances; callback ACK is attempted before slow reads.
- `/orders`, order detail, order links, cancellation/refund actions and payment retry/view paths use `ctx.from.id` and repository-side ownership checks.
- Navigation has one active anchor per private chat and controlled fallback from edit to reply. `message is not modified` is a no-op.
- Payment status callbacks update the existing payment message without fetching or sending QR bytes. Checkout and explicit `payqr` call the payment engine's QR path and use `sendPhoto`; a photo-send failure is represented as uncertain and does not create a second payment.
- Logs contain correlation IDs, phase timings and safe outcome labels; they exclude QR payloads, tokens, SQL, credentials and customer data.
- `orderopen` performs one owner-scoped link lookup; it does not first load the full order-resolution view and then repeat the ownership query in link issuance.
