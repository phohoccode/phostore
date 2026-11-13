# P05 Handoff to Gemini

Đọc theo thứ tự:

1. `docs/P05_FULFILLMENT_AUDIT.md` — phạm vi, dependency và blocker production.
2. `docs/P05_WEBSITE_FULFILLMENT_API_CONTRACT.md` — route/DTO/state/error chính thức.
3. `docs/P10_CUSTOMER_ORDER_WEB_CONTRACT.md` — cookie/legacy Telegram flow còn dùng cho BFF.
4. `apps/api/src/customer-dashboard.ts` và `apps/api/src/customer-dashboard.test.ts` — implementation/evidence.

Nối UI vào `GET /customer/orders`, detail, delivery và `POST /customer/orders/:id/download` qua BFF với bearer session. Chỉ hiện nút tải khi `access === 'AVAILABLE'`; `PROCESSING` chờ worker, `REVIEW` hướng support, `UNAVAILABLE` không hứa thời gian. Download là POST bodyless, nhận ZIP blob, không lưu token/blob vào storage và không đưa secret vào SSR/metadata.

Gemini chỉ chỉnh `apps/admin/**` presentation, client, loading/error/empty states. Không chỉnh payment, payOS webhook, crypto/keyring, database/migrations, supplier adapter, worker/purchase engine hoặc ownership SQL. Browser E2E chỉ dùng DB cô lập và intercepted providers; không tạo QR/payOS live, không mua supplier và không gửi credential thật.
