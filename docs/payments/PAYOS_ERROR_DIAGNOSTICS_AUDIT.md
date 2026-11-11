# payOS error diagnostics audit

## Scope and verified SDK contract

The repository is pinned to `@payos/node` **2.0.5** (`packages/payos/package.json`, lockfile). The SDK exposes `APIError.status`, `APIError.code`, `APIError.desc`, `APIError.headers`, and `APIError.error`; the implementation throws an `APIError` when the HTTP response is not successful or when the payOS envelope has `code !== '00'`. `data` is returned only after that check. `ConnectionTimeoutError`, `ConnectionError`, and `UserAbortError` represent transport failures. The adapter therefore treats `code` as provider data and never confuses it with an internal error code.

The probe response `code=101` is meaningful only for the exact lookup request that produced it. It is recorded as a lookup business result and does not prove anything about a different create request, merchant, or environment.

## Actual call graph

```text
Telegram callback
  -> apps/bot/src/bot.ts checkout branch
  -> PaymentEngine.checkout (packages/payments/src/index.ts)
  -> durable payment_intents/payment row and advisory lock
  -> QrPayosPort.create
  -> LiveQrPayosAdapter.create (packages/payos/src/p04.ts)
  -> @payos/node paymentRequests.create
  -> HTTPS payOS API
  -> safe link validation and transaction update
  -> Bot payment screen

Signed webhook / Bot “check payment”
  -> PaymentEngine.webhook or check
  -> LiveQrPayosAdapter.verify/get
  -> payment_event_inbox and drain()
  -> guarded PAID/review transition and deduplicated purchase job
```

## Root cause

Before this change, `LiveQrPayosAdapter.create` caught every SDK exception at the provider boundary and threw `new PayosCreateError('PROVIDER_REQUEST')` (`packages/payos/src/p04.ts`, former catch around the create call). The payment engine then emitted only `PAYMENT_CREATE_UNKNOWN` with an unmasked order code and a generic stage (`packages/payments/src/index.ts`, former checkout catch). HTTP status, provider `code`/`desc`, timeout, TLS, DNS, and SDK error name were lost. A lookup exception was also swallowed by `PaymentEngine.check`, which retried twice and returned only `PROVIDER_STATUS_UNAVAILABLE`.

## Implemented behavior

`p04.ts` now exports a typed `PayosDiagnostics` taxonomy and a type-guarded `classifyPayosError` mapper. It records only allowlisted fields:

- `PROVIDER_BUSINESS_REJECTED`: provider envelope code other than `00` with a known rejection outcome.
- `PROVIDER_HTTP_ERROR`: HTTP 4xx/5xx, retaining status and safe provider fields when present.
- `PROVIDER_TIMEOUT`, `PROVIDER_NETWORK_ERROR`, `PROVIDER_TLS_ERROR`: transport categories with a normalized cause code.
- `PROVIDER_MALFORMED_RESPONSE`, `PROVIDER_SDK_ERROR`, and `PROVIDER_CONFIG_ERROR` for shape, SDK, and validation failures.
- `PROVIDER_OUTCOME_UNKNOWN` is represented through `isOutcomeAmbiguous=true` and `reconciliationNeeded=true` for a create request whose remote result cannot be known.

`PayosCreateError` keeps the existing public stage (`PAYOS_CREATE_PROVIDER_REQUEST`, etc.) while carrying safe diagnostics. `PayosProviderError` carries the same safe shape for lookup/cancel. No raw SDK exception, `cause`, headers, request, response body, QR payload, URL, credential, or customer field is retained.

`PaymentEngine` emits `payos.create.*`, `payos.lookup.*`, and `payos.reconcile.*` events with monotonic duration and the current performance trace correlation ID. Order codes are masked as `***1234`. A definitive lookup provider rejection is not retried; provider code `101` returns the existing local payment view and is never interpreted as evidence about another order. Ambiguous create failures stay durable in `CREATE_UNKNOWN`, so a later click cannot issue another POST.

The Bot emits `bot.checkout.started`, `bot.checkout.completed`, and `bot.checkout.failed`; its user-facing copy remains provider-neutral. Existing webhook signature checks, inbox dedupe, state guards, fulfillment-once job keys, and owner isolation are unchanged.

## Limits

No live request or order `1000000001` was created or probed. Production merchant configuration, TLS chain, network path, and the remote state of any order remain unverified. The diagnostics prove classification and redaction using offline SDK transports only.
