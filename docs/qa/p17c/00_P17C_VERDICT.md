# P17C verdict

**Verdict: `PASS_ISOLATED`**
**Live release: `NO-GO`**

The Gemini Admin UI was exercised in a real browser against a locally started Next.js Admin and Fastify API, an isolated PostgreSQL database, and intercepted provider boundaries. The browser run passed login/session restore, the resolution queue at 1440px and 390px, and the resolution drawer with independent payment, purchase, delivery, and refund-request information. Evidence is in `.qa-artifacts/sequential-route-qa/p17-admin-order-resolution/evidence.json` and the three PNG screenshots in that directory.

A confirmed integration defect was fixed: the resolution DTO now carries immutable `productTitle` and `quantity`, and the Admin table/drawer use those values. Missing verified capture is rendered as `Chưa xác minh`; the UI no longer substitutes the order total for a captured payment. The regression assertion and browser harness were updated accordingly.

Validation completed:

- `pnpm test`: PASS in isolated mode (`NODE_ENV=test`, `APP_ENV=test`, payment and purchase runtime disabled). The run completed with exit code 0, including API, Admin, BFF, Admin Server, Bot, Worker, Fulfillment and database suites.
- Focused API P17 suite: 8/8 PASS.
- Admin suite: 32/32 PASS.
- `pnpm typecheck`: PASS after the production build completed.
- `pnpm lint`: PASS.
- `pnpm build`: PASS, including Next production build.
- Browser harness: 4/4 actions PASS, 1440px and 390px, zero console errors.

The live verdict remains NO-GO. The default runtime has no `TrustedRefundVerifier`, so `REFUNDED` cannot be truthfully recorded. Official supplier status lookup and real provider refund capability remain unverified. No production migration, payment, supplier purchase, refund, Telegram delivery, or deployment was performed.

Required direct answers:

- Gemini UI exercised in browser: **YES**.
- All covered buttons and filters call real endpoints: **YES**; the tested resolution list/detail/mutation paths use the Next BFF and authenticated Fastify API. Provider capabilities outside the local contract remain unverified.
- Customer can request a refund: **YES**, through the owner-bound customer/Bot path when signed payment capture and eligibility are present; a request is not a refund.
- Live system can mark `REFUNDED`: **NO** while the default trusted verifier is absent.
- Bot can check actual supplier order status: **NO / UNVERIFIED**; it reports local reconciliation state only.
- Real money movement, supplier purchases, or private Telegram delivery during QA: **NO**.
- P17 ready to sell live: **NO-GO**.
