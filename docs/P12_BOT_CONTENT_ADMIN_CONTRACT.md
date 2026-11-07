# P12 Bot content Admin contract

This contract is for the Gemini Admin UI. The UI must call the existing same-origin Next BFF; it must not call Fastify directly or handle Telegram tokens.

## Routes and auth

All routes, including GET, require the existing authenticated OWNER session. PATCH/POST additionally require same-origin `Origin`, session cookie and CSRF token. The BFF returns the existing `{ data, requestId }` envelope and `cache-control: no-store`.

| BFF route | Method | Upstream | Purpose |
| --- | --- | --- | --- |
| `/api/admin/bot-content` | GET | `GET /admin/bot-content` | Current registry, values, defaults and revision |
| `/api/admin/bot-content` | PATCH | `PATCH /admin/bot-content` | Save a partial override with optimistic revision |
| `/api/admin/bot-content/reset` | POST | `POST /admin/bot-content/reset` | Reset selected keys; body requires `confirm: true` |
| `/api/admin/bot-content/preview` | POST | `POST /admin/bot-content/preview` | Plain-text admin-only example, explicitly labeled preview |
| `/api/admin/bot-commands` | GET | `GET /admin/bot-commands` | Effective command descriptions and sync state |
| `/api/admin/bot-commands/sync` | POST | `POST /admin/bot-commands/sync` | Owner-only Telegram `setMyCommands` + `getMyCommands` verification |

Illustrative GET response:

```json
{
  "data": {
    "revision": 3,
    "updatedAt": "2026-11-07T04:00:00.000Z",
    "fields": [{
      "key": "orders.openLabel", "description": "Nhãn liên kết mở đơn", "type": "text",
      "default": "Mở đơn", "value": "Xem đơn", "overridden": true,
      "variables": [], "maxLength": 24, "editable": true
    }]
  }, "requestId": "example-request-id"
}
```

PATCH body is `{ "revision": 3, "values": { "orders.openLabel": "Xem đơn" } }`. A stale revision returns `409 BOT_CONTENT_REVISION_CONFLICT`; malformed, unknown, unsafe or over-limit values return `400`. An owner sync Telegram failure returns `503` and persists `sync.status = FAILED`; it never claims success. A successful save does not implicitly sync Telegram.

## Registry rules

The canonical registry is exported from `packages/contracts/src/bot-content.ts`. It includes welcome/menu, orders, support, help, terms, catalog-empty and generic error copy plus descriptions for the 9 supported commands. `/nap` and `/sodu` were retired by user decision; a successful sync removes them from managed Telegram scopes. Each field returns default, current value, editable flag, max length and allowed placeholders. Admin cannot create commands, callbacks, payment modes, statuses, prices, order data or delivery content.

Only documented placeholders are accepted (`{storeName}` currently). Values are plain text: control/bidi characters, angle brackets, unpaired surrogates, unknown/missing variables and command-description newlines are rejected. Bot messages use no parse mode, so user/catalog data is not interpreted as HTML or Markdown. Preview responses are labeled `Bản xem trước minh họa` and are never sent to Telegram or persisted.

## Sync and cache

`GET /admin/bot-commands` exposes default/all-private scopes and `UNKNOWN`, `SYNCED` or `FAILED` state with revision, timestamp and safe error code. Sync is idempotent for a successful revision checked in the last 30 seconds, verifies both scopes using Telegram, and retries only one short 429 (`retry_after=1`). Bot runtime reads settings through a single-flight 15-second cache; a read error keeps the last good copy and does not create a request storm. Restarting the Bot is unnecessary for text changes; command menu sync is an explicit owner action.

## BFF/UI constraints

Use compact Vietnamese forms, clean edit/reset/preview/sync states, revision conflict refresh, and retry only where the API error is retryable. Do not display tokens, upstream URLs, raw error descriptions, mock sales data or debug/provenance banners. Keep product descriptions, prices, stock, order status, ownership and ZIP availability sourced from their existing catalog/order APIs.

## Field reference (code defaults)

Store name/support/terms retain existing ENV defaults unless overridden in DB; GET returns effective defaults. All lengths count UTF-16 units. No field changes business state.

| Key | Description | Default | Variables | Max | Editable |
| --- | --- | --- | --- | --- | --- |
| store.name | Tên cửa hàng | Cửa hàng | none | 80 | yes |
| welcome.title | Tiêu đề chào mừng | 👋 Chào mừng đến {storeName}! | storeName | 150 | yes |
| welcome.body | Nội dung chào mừng và menu chính | Chọn danh mục để xem sản phẩm, số lượng và tổng tiền hoặc tra cứu đơn hàng của bạn. | none | 700 | yes |
| menu.productsLabel | Nhãn nút sản phẩm | 🛍 Sản phẩm | none | 40 | yes |
| menu.ordersLabel | Nhãn nút đơn hàng | 📦 Đơn hàng | none | 40 | yes |
| menu.supportLabel | Nhãn nút hỗ trợ | 💬 Hỗ trợ | none | 40 | yes |
| menu.helpLabel | Nhãn nút hướng dẫn | ℹ️ Hướng dẫn | none | 40 | yes |
| menu.homeLabel | Nhãn nút menu chính | 🏠 Menu chính | none | 40 | yes |
| orders.title | Tiêu đề danh sách đơn | ✨ ĐƠN MUA GẦN ĐÂY | none | 80 | yes |
| orders.empty | Thông báo chưa có đơn | 📦 Bạn chưa có đơn hàng được ghi nhận.<br>Chọn sản phẩm và số lượng để bắt đầu. | none | 400 | yes |
| orders.footer | Hướng dẫn cuối danh sách | Bấm Mở đơn để xem trạng thái và tải sản phẩm (nếu đã giao). | none | 200 | yes |
| orders.openLabel | Nhãn liên kết mở đơn | Mở đơn | none | 24 | yes |
| orders.pendingHint | Gợi ý cho đơn chờ thanh toán | Chỉ thanh toán đúng đơn, đúng hạn. Nếu đã chuyển khoản, dùng /paysupport. | none | 200 | yes |
| orders.deliveredHint | Gợi ý cho đơn đã giao | Mở đơn để xem sản phẩm; chỉ đơn đủ điều kiện mới có nút tải ZIP. | none | 200 | yes |
| support.instructions | Thông tin liên hệ hỗ trợ | Liên hệ quản trị cửa hàng để được hỗ trợ. Thông tin liên hệ đang được cập nhật. | none | 600 | yes |
| support.title | Tiêu đề hỗ trợ | 💬 Hỗ trợ khách hàng | none | 80 | yes |
| support.paymentTitle | Tiêu đề hỗ trợ thanh toán | 💬 Hỗ trợ thanh toán | none | 80 | yes |
| help.body | Hướng dẫn sử dụng | ℹ️ Hướng dẫn<br><br>1. Chọn 🛍 Sản phẩm và danh mục.<br>2. Xem thông tin, giá bán và tình trạng hàng.<br>3. Bấm Mua ngay, chọn số lượng và kiểm tra tổng tiền.<br>4. Khi nút Thanh toán sẵn sàng, làm theo hướng dẫn trên đơn.<br><br>Dùng /orders để xem đơn của bạn, /support để được hỗ trợ, /terms để đọc điều khoản. | none | 1600 | yes |
| terms.body | Điều khoản cửa hàng | Chỉ chọn sản phẩm phù hợp nhu cầu và đọc kỹ mô tả, thời hạn sử dụng, điều kiện bảo hành. Không chia sẻ thông tin tài khoản nhạy cảm. Chính sách xử lý lỗi và hoàn tiền được hỗ trợ xem xét theo từng đơn; không cam kết hoàn tiền tự động. | none | 2600 | yes |
| catalog.empty | Thông báo danh mục trống | 🛍 Cửa hàng đang chuẩn bị danh mục sản phẩm.<br>Hiện chưa có sản phẩm sẵn sàng. Bạn có thể quay lại sau hoặc liên hệ hỗ trợ. | none | 400 | yes |
| errors.generic | Lỗi tạm thời | Cửa hàng tạm thời chưa tải được thông tin. Vui lòng thử lại sau hoặc dùng /support. | none | 400 | yes |
| errors.stale | Nút hoặc sản phẩm không còn khả dụng | Sản phẩm không còn sẵn sàng hoặc nút đã cũ. Vui lòng chọn lại từ danh mục. | none | 300 | yes |
| errors.draftExpired | Phiên chọn số lượng hết hạn | Phiên chọn số lượng đã hết hạn hoặc nút đã cũ. Vui lòng chọn lại sản phẩm. | none | 300 | yes |
| commands.start.description | Mô tả menu /start | Trang chủ | none | 256 | yes |
| commands.menu.description | Mô tả menu /menu | Menu cửa hàng | none | 256 | yes |
| commands.danhmuc.description | Mô tả menu /danhmuc | Danh mục sản phẩm | none | 256 | yes |
| commands.donhang.description | Mô tả menu /donhang | Đơn hàng của tôi | none | 256 | yes |
| commands.orders.description | Mô tả menu /orders | Tra cứu đơn hàng | none | 256 | yes |
| commands.support.description | Mô tả menu /support | Hỗ trợ khách hàng | none | 256 | yes |
| commands.paysupport.description | Mô tả menu /paysupport | Hỗ trợ thanh toán | none | 256 | yes |
| commands.help.description | Mô tả menu /help | Hướng dẫn sử dụng | none | 256 | yes |
| commands.terms.description | Mô tả menu /terms | Điều khoản cửa hàng | none | 256 | yes |

Commands: /start, /menu, /danhmuc, /donhang, /orders, /support, /paysupport, /help, /terms.
