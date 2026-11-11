# payOS QR failure triage

Use the internal request ID/correlation ID first. The operator should identify the payment intent in the database by the owner-scoped internal UUID or masked order code, then read the event timeline. Do not use a guessed order code or the probe order `1000000001` as evidence for a live order.

## Safe VPS read-only workflow

```powershell
docker logs --since 30m --tail 400 sumistore-api-1 2>&1 | Select-String 'payos\.|requestId|orderCodeMasked|\*{3}[0-9]{4}'
docker logs --since 30m --tail 400 sumistore-bot-1 2>&1 | Select-String 'bot\.checkout|correlationId|payos\.'
docker logs --since 30m --tail 400 sumistore-worker-1 2>&1 | Select-String 'reconcile|payment|requestId'
```

Use `--since` and `--tail` to bound output. Never print `.env.production`, run `docker compose config` without an explicit redacted review, delete logs/DB data, restart the VPS, or issue a live POST create.

## Classification

1. Read `payos.create.failed` or `payos.create.outcome_unknown` and note `phase`, `failureCategory`, `httpStatus`, `providerCode`, `providerDescSafe`, `requestId`, `durationMs`, and `isOutcomeAmbiguous`.
2. For `PROVIDER_BUSINESS_REJECTED` with a validated provider envelope, the provider gave a definitive rejection. Keep the intent and support evidence. A transport-level HTTP 4xx/5xx is classified separately and does not by itself prove that payOS did not process a create request.
3. For HTTP transport errors, timeout, network, TLS, malformed response, or SDK error with `isOutcomeAmbiguous=true`, keep `CREATE_UNKNOWN`. Do not blind retry. Reconcile the same recorded order code using the reviewed read-only tool and the same merchant credentials.
4. A successful lookup with validated data is evidence for that exact order only. `PAID` still requires the signed webhook path in LIVE mode. A lookup `code=101` is a NOT_FOUND result for that lookup; it does not prove another create did not happen.
5. If lookup is unavailable, classify the state as `UNKNOWN`/`DEFERRED`; do not downgrade `PAID`, overwrite `DELIVERED`, or create a second payment.

## Read-only database evidence

Review only the intent/payment state, event kinds, `provider_event_id`, masked references, and timestamps. Confirm the owner boundary and that no second `payment_intents` row exists for the same idempotency key. Do not select or paste customer names, phone/email, account numbers, QR payloads, checkout URLs, raw webhook bodies, or secret columns.

When the reviewed image includes `psql`, the following bounded query is read-only and masks the provider order code. Replace only the already-authorized internal intent UUID; do not paste a customer identifier or a guessed order code:

```sh
docker exec sumistore-api-1 sh -lc 'psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -c "BEGIN TRANSACTION READ ONLY; SELECT i.id, i.status, CASE WHEN length(i.order_code::text)>4 THEN '\''***'\'' || right(i.order_code::text,4) ELSE '\''****'\'' END AS order_code_masked, count(*) OVER (PARTITION BY i.idempotency_key) AS same_idempotency_rows, (p.provider_event_id IS NOT NULL) AS provider_event_present, pe.kind, pe.next_status, pe.created_at FROM payment_intents i JOIN payments p ON p.id=i.payment_id LEFT JOIN payment_events pe ON pe.intent_id=i.id WHERE i.id='\''<internal-intent-uuid>'\'' ORDER BY pe.created_at ASC NULLS LAST LIMIT 100; ROLLBACK;"'
```

If `psql` is unavailable, use the approved database read client with an explicit read-only transaction and the same column allowlist. Never print `DATABASE_URL`, `.env.production`, or the full query output into a ticket.

Escalate with the request ID, internal intent UUID, masked order code, event category, safe provider code/description, HTTP status, and whether the result is known or ambiguous. Include the deployment environment and SDK version (`@payos/node` 2.0.5), never credentials.
