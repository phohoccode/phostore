# QA matrix and evidence

All fixture tests use `isolatedTestDatabase()` and intercepted Telegram transport. No supplier POST, payOS POST or Telegram LIVE request was made.

| Case | Evidence | Result |
| --- | --- | --- |
| PAID + confirmed OOS | `recovery-notifications.test.ts` sends once, stores message id, leaves PAID/NOT_QUEUED/NOT_READY | PASS |
| PAID + ambiguous | neutral text assertion | PASS |
| non-PAID | no claim and zero transport calls | PASS |
| duplicate/concurrent workers | ten consumers, one dispatch | PASS |
| timeout/restart | `UNKNOWN`, second tick does not send | PASS |
| 429/403 | bounded retry then SENT; 403 terminal FAILED | PASS |
| Telegram invalid ACK | existing `TelegramPrivateTransport` tests reject wrong chat/message confirmation | PASS |
| P08/P09 regressions | Worker suite, 37 tests | PASS |
| Bot regression | Bot suite, 40 tests | PASS |

Commands and results:

- `pnpm --filter @sumistore/fulfillment test` — 26 tests passed, including 15 P16B recovery tests.
- `pnpm --filter @sumistore/worker test` — 40 tests passed, including production runner hook coverage.
- `pnpm --filter @sumistore/bot test` — 40 tests passed.
- `pnpm --filter @sumistore/fulfillment lint` — passed.
- `pnpm --filter @sumistore/worker typecheck` — passed.
- `pnpm typecheck` — fulfillment, Worker and Bot passed; Admin currently fails on Gemini's in-progress UI changes unrelated to P16B.
- `pnpm build` — not re-run to completion after the unrelated Admin type errors.
- LIVE Telegram private-chat smoke — NOT_RUN by design.
