# Remaining gaps

- P0: run one approved production-like browser smoke with a real Owner account after deployment, including cookie/session and configured `ADMIN_API_ORIGIN`. It was intentionally not run here.
- P1: monitor catalog sync 503/stale state and reconciliation 409 rates; the UI now displays these as errors but operations still need alert thresholds.
- P1: apply and verify the already committed P16B migration/Worker prerequisites separately; P16C did not alter Worker recovery notifications.
- P2: add CI invocation for the P16C isolated browser harness so the redacted Network evidence is generated automatically.

The existing Admin edits from Gemini remain in the worktree and are included in this QA commit only where required for the fixes above; no payment, supplier purchase, refund, ZIP or Telegram LIVE behavior was changed.
