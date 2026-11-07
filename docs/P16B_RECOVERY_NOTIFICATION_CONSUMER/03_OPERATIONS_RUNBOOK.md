# Operations runbook

Apply migrations through the guarded database migration process, then restart the Worker. Startup must show `recoveryNotificationConsumerEnabled: true`; if the migration is missing, startup fails with `FULFILLMENT_SCHEMA_OUTDATED`.

The heartbeat log reports pending, oldest pending age, sent, failed, unknown and retry-scheduled counts. Per-result logs use `recovery_notification_result`. Do not reset `UNKNOWN` to `PENDING`; inspect Telegram and the audit trail first. `FAILED` known non-send can be reviewed and corrected only through the existing owner/admin process.

For 429, allow the bounded retry-after schedule. For 403, ask the owner to start/unblock the bot and create a new reviewed notification only through an audited operator action. For timeout or Worker crash after dispatch, leave `UNKNOWN` and reconcile manually. For stale delivered orders, leave the terminal audit record and do not notify.

The Bot and Worker use the same `TELEGRAM_BOT_TOKEN`; the owner must have opened a private chat with that bot. No historical backlog is mass-replayed unless its LIVE payment receipt, recipient snapshot and cutover/backlog authorization pass the consumer query.
