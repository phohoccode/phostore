# P01–P06 fix changelog

| Change | Reason | Regression |
|---|---|---|
| Added constant-time `isCustomerSessionCsrfValid` | Close bearer BFF CSRF gap | New unit test covers exact, mismatch and missing token |
| Enforced CSRF on checkout quote/create BFF routes | Both POST routes were stateful and previously forwarded bearer requests without CSRF | Admin client test asserts `x-csrf-token`; admin suite passes |
| Enforced CSRF on authenticated ZIP BFF download | Prevent cross-site download/action through bearer session | Existing download client CSRF test plus helper test pass |
| Added CSRF propagation to cart/checkout quote and create calls | Keep browser behavior compatible with server enforcement | Admin typecheck/test pass |
| Refactored order polling dependency to scalar status | Remove build Hook warning and stale object dependency | Admin typecheck and production build pass |
| Renamed Next tracing exclusion option | Remove deprecation warning | Production build passes without that warning |
| Reused one customer session read for CSRF and bearer forwarding | Avoid duplicate customer session DB lookup/decryption in checkout and ZIP BFF mutations | Admin suite remains green; refreshed helper is used by both paths |
| Extracted Admin BFF policy and authenticated GET dispatch modules | Keep route policy/allowlist checks centralized and reduce catch-all handler size | New policy tests plus admin badge route regression pass |

No database schema, API Fastify contract, payment provider, supplier adapter, Worker state machine, Telegram handler, CSS token, layout, typography, color, animation or navigation was changed by this audit batch.

