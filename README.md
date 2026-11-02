# SumiStore Telegram Bot - P00

This workspace contains the P00 discovery, PRD, architecture and delivery plan for an independent VND payOS website plus a Telegram bot for menu, support, account linking, order lookup and notifications. P00 contains no runtime payment, purchase, checkout or dashboard business logic. Live read-only provider access is the intended integration mode after .env is supplied; no live transaction has been made.

Read [PRD](docs/PRD.md), [Architecture](docs/ARCHITECTURE.md), [API integration](docs/API_INTEGRATION.md), [API uncertainties](docs/API_UNCERTAINTIES.md), [Payment flow](docs/PAYMENT_FLOW.md), [Database](docs/DATABASE.md), [State machine](docs/ORDER_STATE_MACHINE.md), [Security](docs/SECURITY.md), [Plan](docs/PLAN.md), [Tasks](docs/TASKS.md), [Test plan](docs/TEST_PLAN.md) and [Risks](docs/RISKS.md).

The in-bot payOS QR for digital goods is `COMPLIANCE_BLOCKED` under the Telegram Stars policy. The VND channel is an independent website; direct in-bot digital-goods checkout needs a separate Stars decision. Sources were fetched over HTTPS on 2026-11-02. Integration mode is `live`; details without evidence remain `UNVERIFIED`.
