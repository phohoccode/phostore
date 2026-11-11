# payOS random order-code design

The allocator uses seven CSPRNG bytes (`gen_random_bytes(7)`) and rejection sampling. Codes are uniformly selected from `[1,000,000,000,000, 9,000,000,000,000,000)`, all positive PostgreSQL `bigint` values and below `Number.MAX_SAFE_INTEGER`. The old `payos_order_code_seq` remains dormant for compatibility and historical auditability.

For a space of about 8e15, the birthday approximation `p ~= n(n-1)/(2N)` gives collision risk about `6.25e-09` for 10,000 transactions and `6.25e-05` for 1,000,000 transactions; one transaction has no pair collision. These are probabilities of any pair inside the generated set; the UNIQUE index and allocator lock make a database collision recoverable rather than a duplicate.

The function binds one merchant fingerprint per mode, locks the authority, rejects candidates already present in `payment_intents` or `payments`, and retries at most five times. Existing global UNIQUE constraints remain the final authority; an unexpected database conflict is surfaced as a bounded allocator failure and never sent to payOS. No client, Telegram callback, website browser, sequence, timestamp, `Math.random()`, or UUID truncation supplies a code.

The public payOS documentation confirms an integer order code but does not publish a maximum. The selected range is JavaScript-safe and PostgreSQL-safe, yet provider acceptance of the upper range is still a production preflight item; do not claim that boundary until payOS confirms it.
