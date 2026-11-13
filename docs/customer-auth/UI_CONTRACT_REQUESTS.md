# Customer Auth UI Contract Requests (Gemini -> Codex)

This document records requested API contract enhancements from the Gemini Customer UI/UX implementation.

---

### Request 1: Include Linked Identities in Session Projection

**Status: implemented.** `GET /api/customer/auth/session` now returns `linkedProviders` from the authoritative `customer_identities` table.
- **Endpoint**: `GET /api/customer/auth/session`
- **Current Response**:
  ```json
  {
    "data": {
      "authenticated": true,
      "customerId": "00000000-0000-0000-0000-000000000000",
      "email": "customer@example.com",
      "csrfToken": "..."
    }
  }
  ```
- **Requested Enhancement**: Add `identities` or `linkedProviders` projection:
  ```json
  {
    "data": {
      "authenticated": true,
      "customerId": "00000000-0000-0000-0000-000000000000",
      "email": "customer@example.com",
      "csrfToken": "...",
      "linkedProviders": ["SUPABASE", "TELEGRAM_BOT"]
    }
  }
  ```
- **Rationale**: Currently, `/account` and `/account/telegram` can only inspect the primary `email` and `customerId`. Having `linkedProviders` allows the UI to authoritatively display "Telegram đã liên kết" vs "Chưa liên kết" without needing manual guessing or initiating a link challenge.

---

### Request 2: Return Bot Username in Telegram Bot Link Challenge
- **Endpoint**: `POST /api/customer/auth/telegram/link`
- **Current Response**:
  ```json
  {
    "data": {
      "botStartPayload": "link_...",
      "expiresAt": "2026-11-13T16:00:00.000Z",
      "botUsername": "phostore_bot"
    }
  }
  ```
- **Requested Enhancement**: Return server-verified `botUsername`:
  ```json
  {
    "data": {
      "botStartPayload": "link_...",
      "expiresAt": "2026-11-13T16:00:00.000Z",
      "botUsername": "phostore_bot"
    }
  }
  ```
- **Rationale**: Eliminates client-side fallback configuration for `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME` and ensures the deep-link URL points to the exact active Bot configured in the runtime environment.

The UI must also show the returned payload as a copyable `/start link_<token>` fallback. Telegram clients sometimes open the bot chat without forwarding the deep-link query; in that case the user sends the copied command manually. While a challenge is active, the UI polls the session endpoint and renders the linked state only after `TELEGRAM_BOT` appears in `linkedProviders`.

---

### Request 3: Unlink Telegram Identity Endpoint (Optional Future Phase)
- **Endpoint**: `POST /api/customer/auth/telegram/unlink`
- **Request Payload**: CSRF token + session cookie.
- **Rationale**: Allows customers who linked the wrong Telegram account to safely disconnect it without requiring manual operator intervention.

