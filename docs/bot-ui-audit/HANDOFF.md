# Handoff and rollback

## Implemented

- Shared semantic button registry and native style/fallback decoration in `packages/contracts/src/bot-ui.ts`.
- Bot presenters migrated to semantic callback/copy/URL helpers; home, support, catalogue, product, quantity, order, refund and error screens have consistent mobile-first rows.
- Categories preserve the requested 4-column grid and use 2 columns for long labels; category page bounds and callback safety remain server-owned.
- Support now shows `@phohoccode`, `https://t.me/phohoccode` and `phodev.test@gmail.com`.
- Content defaults now use SumiStore/support/help/empty-state copy; `STORE_SUPPORT_TEXT` empty falls back to the verified support text.
- Payment captions preserve real amount/order/expiry/QR semantics; status checks edit the existing payment message, explicit QR resend reuses the same intent, and cancellation requires a confirmation callback.
- Worker delivery/recovery/ZIP copy uses the shared registry, grounded unknown-state language and safe support CTA. Decoration fallback only runs after a confirmed 400 naming the decoration.
- Evidence tests and generated artifacts are under this directory.

## Verification

Final root commands passed: `pnpm test` (361 tests; bot 53, fulfillment 42, worker 42), `pnpm typecheck`, `pnpm lint`, `pnpm build`, and `git diff --check`. Direct renderer QA passed 8 bot tests and 2 worker tests. See `QA_REPORT.md` and execution logs for exact limits. No actual Telegram client animation/color or live provider/delivery result is certified.

## Rollback

The UI changes require no migration, DB state change, provider setting or secret edit. Preserve a copy of unrelated work before reverting only the scoped UI hunks below; do not reset whole files containing someone else's changes. `BOT_EMOJI_CONFIG.enabled=false` disables custom icons only (already the default); native colors remain. To suppress colors too, remove the optional registry `style` entries while keeping actions and handlers unchanged. Neutral fallback keeps readable labels and the same callbacks/URLs. Retain the new `paycancelconfirm` handler during rollback so messages already in chats still work; otherwise an already-sent confirmation button becomes stale. Do not change payment/order/refund state manually.

## Follow-ups that require external access

1. Supply verified Custom Emoji IDs and entitlement evidence, then test iOS/Android/Desktop; current registry intentionally has none.
2. Run a Telegram-client smoke test with an authorized test user and isolated environment. Capture redacted screenshots; no live provider money or supplier purchase. This remains **NOT_RUN** for the current session.
3. Existing P17D live gates remain: trusted refund verifier, official supplier status lookup and real private delivery proof. This UI task does not certify production readiness.

## Changed files

- Bot: `apps/bot/src/{presenters,bot,payments,reliability,index}.ts` and `{bot-ui,ui-catalogue,p03,p04_payment,order-links}.test.ts`.
- Shared: `packages/contracts/src/{bot-ui,bot-content,index}.ts`, `packages/config/src/index.ts` (defaults only), `packages/payments/src/index.ts` (legacy notice copy only).
- Worker presentation: `packages/fulfillment/src/{delivery,recovery-notifications,zip-delivery}.ts` and `{bot-presentation,recovery-notifications,zip-delivery}.test.ts`.
- Seven documents and generated/log evidence under `docs/bot-ui-audit/`.

Existing unrelated `apps/admin/src/app/login/page.tsx`, `apps/admin/src/components/LoginForm.tsx` and `apps/admin/__tests__/login-ui.test.ts` were preserved. They are not part of this chatbot change.
