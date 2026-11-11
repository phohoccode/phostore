# Persistent bottom reply keyboard QA

## Automated checks

Commands run for this change:

```text
pnpm --filter @sumistore/bot typecheck
pnpm --filter @sumistore/bot test
pnpm typecheck
pnpm lint
pnpm build
pnpm test
```

Results: bot tests **PASS** (61/61), workspace typecheck **PASS**, workspace lint **PASS**, workspace build **PASS**, and the full workspace test command **PASS**. The bot suite covers the reply markup flags and two-column shape, exact registry coverage, `/start` with a payload, all six route taps, no callback ACK for reply text, home keyboard restoration, ordinary text/custom quantity behavior, and existing payment/fulfillment and owner-bound callback regression cases.

## Manual Telegram checklist

1. In a private chat, send `/start` and verify the bottom keyboard has the six labels in three two-button rows, stays visible after a client restart, and has no fake wallet/API/referral route.
2. Tap every button once. Confirm Products and Orders open the existing screens, Support/Guide/Terms show their existing content, and Menu returns the welcome screen with the keyboard.
3. Send `/start demo_payload` and confirm the normal start/deep-link flow still renders.
4. While a custom quantity draft is active, send a number and confirm quantity validation/confirmation still works. Send an unrelated sentence and confirm it is not treated as a route.
5. Navigate with inline catalog, order, and payment buttons. Confirm callbacks are answered and existing messages are edited where possible; a home callback sends a keyboard-bearing message because Telegram cannot edit in a reply keyboard.
6. With an unpaid order and QR visible, navigate repeatedly. Confirm the QR/order ID remains available and no post-payment credentials, files, links, or history are deleted.
7. Repeat on Telegram Desktop and a current Android/iOS client. Hide/show the keyboard manually and use `/menu` to restore it.

Automated transport is isolated and synthetic; it does not send a real Telegram message, charge PayOS, or purchase supplier stock. Production Telegram, mobile layout, and live latency remain manual/deployment verification items.
