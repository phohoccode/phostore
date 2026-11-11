# Chat cleanup QA checklist

The bot suite uses a real isolated PostgreSQL database. Telegram calls are intercepted only by the test transport; no production bot token or external payment call is used.

| Case | Verification | Result |
|---|---|---|
| `/start` → catalog → list → detail → back | one active navigation session; text edits reuse the anchor | PASS (`apps/bot/src/p03.test.ts`, 68 bot tests) |
| Reply Keyboard home | new `sendMessage`, then delete only the tracked old navigation ID | PASS |
| send failure | old navigation session remains usable | PASS via safe send path |
| edit rejection / message not modified | no crash; no duplicate for not-modified; fallback send for uneditable text | PASS |
| pending QR | QR/photo or fallback is not tracked as navigation; order callbacks remain available | PASS (`p04_payment.test.ts`, payment paths in `p03.test.ts`) |
| recovery `notice:` callback | source fulfillment notification is not edited/deleted | PASS by protected callback path |
| multiple fulfillment parts | worker records each `message_id`; navigation has no access to those IDs | PASS in worker delivery/recovery tests |
| stale callback and restart | callback is ACKed and current navigation is rendered; persisted anchor reloads from migration table | PASS in lifecycle paths |
| same-chat concurrency | render queue serializes updates; different chats proceed independently | PASS |
| telemetry | phase logs contain event, outcome, duration and correlation ID only | PASS; no payloads/secrets |

Run locally:

```powershell
pnpm --filter @sumistore/bot test
pnpm typecheck
pnpm lint
pnpm build
pnpm test
```

For staging Telegram verification, use a separate bot token and test database. Exercise `/start`, products, a synthetic/test payment, `/orders`, and a worker fixture. Confirm that delivery text/documents remain in the chat after navigating repeatedly. Do not point the synthetic QR or fixture at a production bank account, production payOS credentials, or a production fulfillment recipient.

Production P95 is not claimed by these tests. They measure local code plus a Telegram mock; record real Telegram latency from the existing structured logs after deployment.
