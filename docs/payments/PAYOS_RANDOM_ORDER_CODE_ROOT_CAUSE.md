# payOS random order-code root cause

## Proven facts

`PaymentEngine.checkout()` is the only runtime allocator. Bot and website both call it, and the committed intent is created before the provider POST. Before migration 0034, `reserve_payos_order_code()` returned `nextval('payos_order_code_seq')`; that made new codes predictable and allowed a historical merchant code to collide with a later local reservation. A HTTP 200 response with business code 231 is a provider rejection, not a successful link.

The database sequence never showed a duplicate in the inspected rows. The incident does not prove whether the old code came from a reset/import, an earlier request with a lost response, or another merchant runtime. Local and VPS database identity must therefore be verified from the running processes with a read-only fingerprint; environment files alone are insufficient.

## Change

Migration `0034_payos_random_order_code.sql` replaces the allocator function with PostgreSQL `gen_random_bytes()` rejection sampling. It retains the old sequence and all historical values, but no new checkout reads it. A merchant-scoped transaction advisory lock plus the existing UNIQUE indexes protect concurrent allocators. Live 231 handling remains fail-closed unless a signed, owner-bound link and durable QR are already present.

Production status is **CONDITIONAL GO**: code and isolated QA can be reviewed, but VPS runtime, provider numeric bounds, migration application, and live QR smoke remain pending operator approval.
