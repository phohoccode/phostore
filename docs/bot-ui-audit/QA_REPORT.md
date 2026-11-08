# Chatbot UI/UX QA report

Date: 2026-11-08. Runtime tests use isolated PostgreSQL fixtures, intercepted provider transports and no live payment/supplier/Telegram side effects. `BOT_UI_EVIDENCE=1` generated the actual presenter outputs in `evidence/screens.json` and `evidence/worker-screens.json`; those files are synthetic safe fixtures and are not client screenshots.

## Evidence counts

- Renderer catalogue: **70 screens**, **69 keyboards**, **385 buttons**; all rows non-empty, callback data validated against the actual bot whitelist, URLs and copy actions bounded.
- Worker catalogue: **15 screens/variants**, **15 keyboards**, **43 buttons** covering text, split delivery, JSON/TXT files, ZIP info and eight recovery reasons. Combined catalogues contain 85 rendered variants, 84 non-empty keyboards and 428 buttons across variants, not 428 unique production controls.
- Category boundary: 48 items gives 4-column short-label rows; long labels use 2 columns; page bounds clamp safely. Callback payloads remain <=64 UTF-8 bytes.
- Custom emoji: disabled fallback PASS; enabled/invalid-ID and production pagination-label behavior PASS in isolation; actual ID, entitlement and client animation **NOT VERIFIED**.

## Commands executed

| Command | Result |
|---|---|
| `pnpm --filter @sumistore/contracts typecheck` | PASS |
| `pnpm --filter @sumistore/bot typecheck` | PASS |
| `pnpm --filter @sumistore/payments typecheck` | PASS |
| `pnpm --filter @sumistore/fulfillment typecheck` | PASS |
| `pnpm --filter @sumistore/bot lint` | PASS |
| `pnpm --filter @sumistore/contracts lint` | PASS |
| `pnpm --filter @sumistore/payments lint` | PASS |
| `pnpm --filter @sumistore/fulfillment lint` | PASS |
| `pnpm test` | PASS: 361/361 across 14 test-bearing workspaces; package counts are recorded in `evidence/pnpm-test.txt` |
| `pnpm typecheck` | PASS: all workspace projects |
| `pnpm lint` | PASS |
| `pnpm build` | PASS: all workspace builds, including Admin static generation |
| `pnpm --filter @sumistore/bot test` (included in latest root run) | PASS: 53/53 |
| `pnpm --filter @sumistore/fulfillment test` | PASS: 42/42 |
| `pnpm --filter @sumistore/bot exec tsx --test src/ui-catalogue.test.ts src/bot-ui.test.ts` | PASS: 8/8 |
| `pnpm --filter @sumistore/fulfillment exec tsx --test src/bot-presentation.test.ts` | PASS: 2/2 |
| `git diff --check` | PASS |

The full root regression, typecheck, lint and build were executed in this turn with test modes disabling payment and purchase runtime. Browser-driven Telegram client QA was **NOT_RUN**: no authorized Telegram client session was available. Telegram iOS/Android/Desktop screenshots, `getCustomEmojiStickers`, real payOS, real supplier purchase/status, private customer delivery and live refund are **NOT_RUN/NOT VERIFIED**. No live side effect was attempted.

Execution logs: `evidence/pnpm-{test,typecheck,lint,build}.txt`, `evidence/bot-renderers.txt` and `evidence/worker-renderers.txt`. The first root regression attempt found two obsolete recovery-copy assertions; the final copy and expectations were reconciled without weakening payment/refund state assertions. The latest root run passed all 361 tests. Node emits the existing `punycode` deprecation warning; it did not fail any check.

The P09 ten-worker test passed in the current isolated run, including the existing P17D row-lock and ZIP unknown-outcome checks. This does not independently verify real Telegram ZIP delivery or remove the prior production acceptance gate.

## Matrix

| Area | Status | Evidence |
|---|---|---|
| Home/catalogue/product/quantity/quote | PASS | `ui-catalogue.test.ts`, existing bot suite |
| 4-column category grid, paging, stale callbacks | PASS | `p03.test.ts`, catalogue |
| Support contacts and Telegram URL | PASS | `bot-ui.test.ts`, generated JSON |
| Payment caption, VND/time/entity safety | PASS | bot suite, QR suite, catalogue |
| Existing QR status edit and explicit same-intent resend | PASS isolated | catalogue test; no real client |
| Cancel confirmation | PASS isolated | catalogue test and P03 LIVE fixture |
| Owner/order/refund copy and independent states | PASS isolated | order-links, P17 bot tests |
| Worker recovery/delivery/ZIP actions | PASS | fulfillment suite + worker catalogue |
| Semantic styles and neutral fallback | PASS | `bot-ui.test.ts`, `bot-presentation.test.ts` |
| Custom emoji real asset/animation | NOT VERIFIED | no IDs/entitlement/device |
| Browser/manual Telegram client QA | NOT_RUN | no authorized Telegram client session; renderer and transport tests are source-level evidence only |

Evidence contains no actual raw credentials, supplier secrets, customer PII, private entitlements or live QR payload. Worker fixtures include explicit synthetic strings such as `test-value` solely to verify that delivery packaging does not expose file bytes in the info message.

## Requirement audit

| Requirement | Result | Evidence / limit |
|---|---|---|
| All active bot screens and worker notifications audited | PASS | 39 families, 70 renderer variants, 15 worker variants; call-site inventory in `evidence/presentation-call-sites.txt` |
| Category grid is compact and responsive | PASS (source/renderer) | Four columns for short labels, two for long labels, 45/page; no browser/client screenshot |
| Semantic native styles and safe fallback | PASS (isolated) | Registry, raw worker transport and confirmed-400-only neutral retry tests |
| Real custom emoji animation and entitlement | NOT VERIFIED | No real numeric IDs, entitlement or device session supplied |
| Payment/QR/order/fulfillment semantics preserved | PASS (isolated) | Root tests, P03 fixture and renderer catalogue; no live money or supplier call |
| Live provider/supplier/Telegram delivery proof | NOT_RUN | Explicitly prohibited for this QA run |
