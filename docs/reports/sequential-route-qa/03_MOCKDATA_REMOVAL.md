# Mock data removal

Runtime admin imports of the old `mock-dashboard` provider and fixed `INITIAL_*` datasets are removed; the bundle regression test scans `apps/admin/src/**`. Test fixtures remain under test-only paths and isolated browser factories create temporary DB rows. Payment and fulfillment runtime no longer invent provider references, success flags, amounts or timelines.

Remaining provider test adapters and synthetic fixtures are intentionally test-only or policy boundaries. They are not live evidence and are called out in `05_PAYOS_TELEGRAM_WORKER_QA.md`.
