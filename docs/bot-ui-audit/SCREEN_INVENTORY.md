# Chatbot UI inventory

Audit baseline: current worktree, 2026-11-08. One Codex agent. The pre-existing category grid changes in `presenters.ts` and `p03.test.ts` were preserved. The implementation does not redesign Admin, ENV, DB or business state.

All customer-facing Telegram send/edit call sites were searched across `apps/` and `packages/` (`evidence/presentation-call-sites.txt`). There are **39 active presentation families** below; variants are explicitly listed. Legacy, unreachable helpers and missing features are listed separately. The before/after issue mapping is below; exact removed/new source strings and callbacks are in `evidence/ui-before-after.patch`. Final production-renderer outputs are in `evidence/screens.json`, `evidence/worker-screens.json` and `SCREEN_COPY_AND_BUTTONS.md`. These are fixture-rendered outputs, not old/live Telegram screenshots.

Paths: P = `apps/bot/src/presenters.ts`; B = `apps/bot/src/bot.ts`; Q = `apps/bot/src/payments.ts`; D = `packages/fulfillment/src/delivery.ts`; Z = `packages/fulfillment/src/zip-delivery.ts`; R = `packages/fulfillment/src/recovery-notifications.ts`.

| ID | Entry / function / source | Data and access boundary | Before / issue / priority | Agreed after |
|---|---|---|---|---|
| 01 home | `/start`, `/menu`, `/cancel`, `home`; P/B | Private verified sender; configurable copy | Terms only discoverable by command; inconsistent buttons P2 | Compact welcome, catalogue/orders/support/help/terms; catalogue primary |
| 02 catalog_empty | `/products`, `catalog`, `empty`; P/B | Repository returns no sellable products, not an exception | Preparation copy ambiguous P1 | No currently open products; support/home exits |
| 03 categories | `cats:N`, `categories`; P/B | Signed category tokens, eligible catalogue | Grid already added; long labels cramped P2 | Preserve 4-column short-label grid; fewer columns for long labels; bounded paging |
| 04 products | `list:cTOKEN:N`, `list:all:N`, `products`; P/B | Server price and stock eligibility | Dense product labels P2 | One product/row; price from server; category/home and paging |
| 05 products_empty | Empty/stale page; P/B | Real empty page only | No previous-page recovery P1 | Previous-page CTA when page > 1, categories otherwise |
| 06 product_available | `detail:pTOKEN`, `detail`; P/B | Admin-approved title/description, current projection | Repeated boilerplate P2 | Title, quoted description, price/stock, useful buying note, primary buy |
| 07 product_unavailable | Same, OUT_OF_STOCK/UNKNOWN/not buyable; P/B | `canPreview` authoritative | Unavailable reason not sufficiently clear P1 | Distinguish stock zero, unverified stock, unavailable purchase; refresh/support |
| 08 quantity | `qty:pTOKEN`, `q:...:change`, `quantity`; P/B | Owner/chat-bound revisioned draft | Repeated disclaimers, pin on every number P2 | Short numeric presets, custom entry, quantity cap/expiry |
| 09 quantity_custom | `q:...:custom`, text; P/B | Persisted CUSTOM draft, strict positive integer | Verbose instruction P2 | Clear text-entry instruction and escape |
| 10 quantity_invalid | Invalid/out-of-range quantity; P/B | Server max and stock | Generic repeated warning P2 | One contextual warning and valid range |
| 11 confirmation | Selected quantity, `confirmation`; P/B | Server preview; no order yet | Plain CTA unclear consequence P1 | Success-style explicit confirmation creates QR, no paid claim |
| 12 confirmation_changed | Price/stock/version changed; P/B | Fresh quote, CAS revision | Important warning lost in dense copy P1 | Fresh server total and reconfirmation; gates unchanged |
| 13 checkout_unavailable | Disabled/failed checkout; P/B | PaymentError typed reason, no guessed fallback | Supplier cost jargon; generic fallback P1 | Useful stock/verification/maintenance message; orders/support recovery |
| 14 draft_expired | Stale/foreign draft or expired custom input; P/B | Owner/chat/token/revision gate | Same navigation as empty P2 | Choose product again; never replay checkout |
| 15 stale_button | Malformed/deleted/unknown callback; P/B | 64-byte whitelist and token gate | Product/expired conflated P1 | Clear unavailable button/product with catalogue escape |
| 16 help | `/help`, callback; P/B | Configurable plain text | QR step vague P2 | Actual browse → qty → confirm → in-chat QR → orders instructions |
| 17 support | `/support`, callback; P/B | Public support channel only | Placeholder contacts P1 | @phohoccode + phodev.test@gmail.com; native Telegram URL |
| 18 payment_support | `/paysupport`, callback; P/B | No payment assertion | Placeholder contacts P1 | Same contacts; order code; do not pay twice/share OTP |
| 19 terms | `/terms`, callback; P/B | Existing real policy, configurable | Long dense paragraph P2 | Read description/term/warranty; no automatic-refund promise |
| 20 orders_empty | `/orders`, `orders`; P/B | Query by `ctx.from.id` only | Back/home duplicated P2 | Catalogue CTA + home |
| 21 orders_page_empty | `orders:N`, empty page; P/B | Owned rows, page bounds | Generic back label P2 | Explicit previous page |
| 22 orders_list | Orders page + links; P/B | Owned immutable snapshots; 5 runtime rows | Separate copy/status rows create long keyboard P2 | Paired compact per-order actions; independent statuses preserved |
| 23 orders_link_fallback | Telegram confirmed URL rejection; P/B | Validated one-use links | Runtime text mentions localhost/config P1 | Copyable private link, neutral recovery copy |
| 24 order_open | `orderopen:SS...`, `openOrder`; P/B | Owner lookup before link issuance | Always says copy even when URL works P2 | Direct open or copy instructions as appropriate |
| 25 resolution | `ordercheck:SS...`, `orderResolution`; P/B | Owned order, captured evidence-derived amount | Missing delivery failure/uncertainty labels P1 | Independent payment/purchase/delivery/refund states; no invented supplier lookup |
| 26 refund_request | `refundrequest:SS...`; P/B | Backend eligibility, dedupe and captured amount | Can be mistaken for actual refund P0 | Explicit request/review/pending/refunded distinctions retained |
| 27 load_error | Exceptions; `errorScreen`; P/B | No fake empty catalogue | Only home escape P1 | Safe read retry or orders/support; no mutating retry |
| 28 private_only | Group updates; B | No personal data outside private chat | Bare text P2 | Short private-chat instruction; never expose orders |
| 29 payment_waiting | PENDING; `paymentCaption/Keyboard/showPayment`; Q/B | Engine-owned token, amount, expiry and QR | Every check resends photo P1 | Preserve QR; update caption/status; explicit resend only |
| 30 payment_creating | CREATE_PENDING/CREATE_UNKNOWN; Q/B | Unknown provider outcome stays unknown | No explicit wait guidance P1 | Check same order, no duplicate payment |
| 31 payment_paid | PAID + polling notification; Q/B | Verified engine result; not delivery proof | Paid and delivery can be conflated P0 | Payment acknowledged, delivery tracked separately |
| 32 payment_closed | EXPIRED/CANCELED/FAILED; Q/B | Real engine status | Expired QR missing clear warning P1 | Do not transfer; orders/support path |
| 33 payment_review | PAYMENT_REVIEW; Q/B | No inferred successful payment | Sparse recovery action P1 | Check/support; no second transfer |
| 34 qr_send_uncertain | sendPhoto failure; Q | Same intent, no second checkout | Timeout incorrectly says not sent P1 | Unknown send acknowledgement; look for QR first, same-order explicit resend |
| 35 delivery_text | `formatDelivery`, `formatDeliveryParts`; D | Confirmed paid owner/worker claim; credentials private | Inconsistent headings P2 | Clear order heading and privacy/support note; literal credentials unchanged |
| 36 delivery_file | `planDeliveryParts`; D | Exact entitlement file, no parsing/formatting changes | File guidance terse P2 | Clear attached JSON/TXT guidance and support |
| 37 delivery_zip | `planZipDelivery`; Z | Immutable product/amount/metadata; one ZIP acknowledgement | Loud caps/icons on every field P2 | Compact product info, metadata sections, private ZIP instructions |
| 38 recovery_notice | `recoveryNotificationText`, consumer; R | Verified payment + owner snapshot + eligibility/lease | Supplier-unknown claim too specific; placeholder support P1 | Known OOS vs unverified purchase; REQUESTED/REVIEW/PENDING/REJECTED; shared native actions |
| 39 cancel_confirmation | `paycancel:TOKEN` → `paycancelconfirm:TOKEN`; Q/B | Owner-bound pending payment intent; engine state gate | One click could look destructive and state text was easy to miss P1 | First callback only presents confirmation; second callback invokes the existing cancellation engine |

`38` includes recovery variants: OUT_OF_STOCK, SUPPLIER_CONFIRMED_OUT_OF_STOCK, INSUFFICIENT_QTY, unknown, REFUND_REQUESTED, REFUND_REVIEW, REFUND_PENDING_CONFIRMATION, REFUND_REJECTED. Notification claims/leases, payment evidence and worker retry rules are outside presentation edits. The legacy `PaymentEngine.recoveryNotifications()` text helper is retained for compatibility and has no active runtime caller; the outbox consumer is the active path.

## Not present / inactive

Search, favorites, cart, ReplyKeyboard, scenes/conversations, animations/assets and custom emoji IDs: **NOT PRESENT** in active customer runtime. No new business features will be invented. `wallet()` and `preview()` are legacy presenter exports without a handler; retain compatibility and cover them separately. Registered commands: start/menu/products/orders/support/paysupport/help/terms; supported aliases include danhmuc/donhang/cancel. API bot-content routes edit copy and synchronize commands; they do not send customer chat messages.

## Safety review before broader refactor

Only presentation factories, button decorators, safe confirmed-rejection fallback and contextual rendering will change. Preserve signed callback tokens, owner/revision checks, literal entity rendering, payOS QR bytes, payment/worker side-effect boundaries, real DB projections, refund verifier and supplier gates. Existing callbacks remain valid; added confirmation callbacks are reviewed with tests. All live I/O stays off during QA.
