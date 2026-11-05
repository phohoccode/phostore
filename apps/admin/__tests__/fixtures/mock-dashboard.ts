import {
  AdminOverview,
  AdminProduct,
  AdminOrder,
  AdminCustomer,
  AdminWalletInfo,
  AdminSettings,
  ChartDataPoint,
  CatalogSyncInfo,
  BalanceFreshness,
  AdminPayment,
  PaymentsSummary,
  PaymentConnectorStatus,
  PaymentState,
  FulfillmentUiRow,
  FulfillmentSummary,
  FulfillmentOperationalHealth,
  PurchaseUiState,
  DeliveryUiState,
} from '@/types/dashboard-view';

export const INITIAL_SYNC_INFO: CatalogSyncInfo = {
  status: 'idle',
  lastSyncedAt: '2026-11-02T20:45:00+07:00',
  totalItems: 10,
  activeItems: 7,
  outOfStockItems: 1,
  attentionItems: 2, // 1 Chưa đặt giá + 1 Giá vốn tăng/lãi mỏng
  message: 'Đồng bộ lần cuối 25 phút trước. Danh mục hoàn tất.',
};

export const INITIAL_CONNECTOR_STATUS: PaymentConnectorStatus = {
  payosStatus: 'SANDBOX_READY',
  webhookStatus: 'READY',
  botQrStatus: 'TEST_ONLY',
  complianceStatus: 'PLATFORM_COMPLIANCE_BLOCKED',
  environment: 'TEST_SANDBOX',
  lastWebhookPingAt: '2026-11-02T22:30:00+07:00',
  notice: 'Cổng thanh toán payOS VietQR đang chạy chế độ kiểm thử (Sandbox). Chưa tuân thủ Telegram Stars cho go-live thương mại.',
};

export const INITIAL_PAYMENTS_SUMMARY: PaymentsSummary = {
  pendingCount: 2,
  paidCount: 8,
  expiredCount: 2,
  reviewCount: 3,
  totalCollectedVnd: 2840000,
  pendingAmountVnd: 450000,
};

export const INITIAL_FULFILLMENT_SUMMARY: FulfillmentSummary = {
  queuedCount: 2,
  purchasingCount: 1,
  deliveredCount: 4,
  attentionCount: 3, // 1 RECONCILING + 1 PURCHASE_FAILED + 1 DELIVERY_UNCERTAIN
  totalProcessedCount: 10,
};

export const INITIAL_FULFILLMENT_HEALTH: FulfillmentOperationalHealth = {
  workerMode: 'TEST_ONLY',
  purchaseEnabled: false, // Live purchase disabled in test mode
  supplierIdempotencyVerified: false, // Unverified partner_ref idempotency
  complianceStatus: 'PLATFORM_COMPLIANCE_BLOCKED',
  activeLeases: 1,
  lastJobProcessedAt: '2026-11-02T19:38:00+07:00',
  notice: 'Worker đang chạy chế độ mô phỏng TEST-ONLY. Lệnh gọi mua thật đến SumiStore bị khóa để đảm bảo an toàn tài chính.',
};

export const INITIAL_OVERVIEW: AdminOverview = {
  ordersToday: 48,
  paidOrdersToday: 46,
  deliveredOrdersToday: 42,
  attentionOrders: 3,
  revenueVnd: 3850000,
  supplierCostVnd: 2650000,
  grossProfitVnd: 1200000, // 3,850,000 - 2,650,000
  supplierBalanceVnd: 420000, // Thấp hơn ngưỡng 500,000 VND để demo low balance banner!
  supplierBalanceCheckedAt: '2026-11-02T20:45:00+07:00',
  botHealth: 'ONLINE',
  dataUpdatedAt: '2026-11-02T21:15:00+07:00',
  catalogSyncStatus: 'success',
  catalogLastSyncedAt: '2026-11-02T20:45:00+07:00',
  catalogAttentionCount: 2,
  paymentsSummary: INITIAL_PAYMENTS_SUMMARY,
  paymentConnector: INITIAL_CONNECTOR_STATUS,
  fulfillmentSummary: INITIAL_FULFILLMENT_SUMMARY,
  fulfillmentHealth: INITIAL_FULFILLMENT_HEALTH,
};

export const INITIAL_PRODUCTS: AdminProduct[] = [
  {
    id: 'prod-01',
    title: 'Spotify Premium 1 Năm (Nâng cấp chính chủ)',
    customTitle: 'Spotify Premium 12 Tháng Bản Quyền',
    description: 'Nâng cấp trực tiếp trên email tài khoản của khách, không đổi pass, bảo hành 12 tháng.',
    categoryName: 'Giải trí âm nhạc',
    salePriceVnd: 290000,
    supplierCostVnd: 195000,
    availableStock: 35,
    status: 'ACTIVE',
    lastSyncedAt: '2026-11-02T20:45:00+07:00',
    isPriceConfigured: true,
  },
  {
    id: 'prod-02',
    title: 'Netflix Premium Ultra HD 4K (Slot 1 tháng)',
    customTitle: 'Netflix 4K Ultra HD (Profile riêng 30 ngày)',
    description: 'Slot riêng có mã PIN bảo mật, xem mượt 4 thiết bị, hỗ trợ TV thông minh và máy tính.',
    categoryName: 'Phim ảnh & Truyền hình',
    salePriceVnd: 79000,
    supplierCostVnd: 55000,
    availableStock: 12,
    status: 'ACTIVE',
    lastSyncedAt: '2026-11-02T20:45:00+07:00',
    isPriceConfigured: true,
  },
  {
    id: 'prod-03',
    title: 'YouTube Premium Family/Cá nhân (12 tháng)',
    customTitle: 'YouTube Premium Chính Chủ 1 Năm',
    description: 'Chặn hoàn toàn quảng cáo, nghe nhạc nền YouTube Music, thêm family bảo đảm an toàn.',
    categoryName: 'Giải trí âm nhạc',
    salePriceVnd: 320000,
    supplierCostVnd: 220000,
    availableStock: 18,
    status: 'ACTIVE',
    lastSyncedAt: '2026-11-02T20:45:00+07:00',
    isPriceConfigured: true,
  },
  {
    id: 'prod-04',
    title: 'Canva Pro Giáo dục / Cá nhân (Vĩnh viễn)',
    customTitle: 'Canva Pro Nâng Cấp Vĩnh Viễn',
    description: 'Mở khóa kho ảnh bản quyền, tính năng tách nền AI Magic Studio, lưu trữ 100GB.',
    categoryName: 'Đồ họa & Thiết kế',
    salePriceVnd: 150000,
    supplierCostVnd: 90000,
    availableStock: 50,
    status: 'ACTIVE',
    lastSyncedAt: '2026-11-02T20:45:00+07:00',
    isPriceConfigured: true,
  },
  {
    id: 'prod-05',
    title: 'ChatGPT Plus Account (1 tháng dùng riêng)',
    customTitle: 'ChatGPT Plus (GPT-4o) 1 Tháng',
    description: 'Tài khoản OpenAI trả trước dùng riêng, tạo ảnh DALL-E 3 không giới hạn.',
    categoryName: 'AI & Học tập',
    salePriceVnd: 490000,
    supplierCostVnd: 410000,
    availableStock: 0,
    status: 'OUT_OF_STOCK',
    lastSyncedAt: '2026-11-02T20:45:00+07:00',
    isPriceConfigured: true,
  },
  {
    id: 'prod-06',
    title: 'Microsoft 365 Family (1TB Cloud One Drive 1 năm)',
    customTitle: 'Office 365 + 1TB OneDrive 1 Năm',
    description: 'Bản quyền Word, Excel, PowerPoint chính hãng, add family mail cá nhân an toàn.',
    categoryName: 'Văn phòng & Công việc',
    salePriceVnd: 260000,
    supplierCostVnd: 180000,
    availableStock: 8,
    status: 'ACTIVE',
    lastSyncedAt: '2026-11-02T20:45:00+07:00',
    isPriceConfigured: true,
  },
  {
    id: 'prod-07',
    title: 'Google One 2TB Storage (1 năm add family)',
    customTitle: 'Google One 2TB Bộ Nhớ 1 Năm',
    description: 'Mở rộng dung lượng Google Photos, Gmail, Google Drive chính chủ.',
    categoryName: 'Lưu trữ đám mây',
    salePriceVnd: 450000,
    supplierCostVnd: 320000,
    availableStock: 14,
    status: 'DISABLED',
    lastSyncedAt: '2026-11-02T19:15:00+07:00',
    isPriceConfigured: true,
  },
  {
    id: 'prod-08',
    title: 'Elsa Speak Pro Trọn đời (Key kích hoạt)',
    customTitle: 'Elsa Speak Pro Trọn Đời (Lifetime Key)',
    description: 'Key kích hoạt luyện phát âm tiếng Anh công nghệ AI bản quyền vĩnh viễn.',
    categoryName: 'AI & Học tập',
    salePriceVnd: 990000,
    supplierCostVnd: 750000,
    availableStock: 5,
    status: 'ACTIVE',
    lastSyncedAt: '2026-11-02T20:45:00+07:00',
    isPriceConfigured: true,
  },
  // P02 ONBOARDING PRODUCT (Mới đồng bộ từ kho, chưa thiết lập giá bán)
  {
    id: 'prod-09',
    title: 'CapCut Pro 1 Năm (Tài khoản kích hoạt sẵn)',
    customTitle: '',
    description: 'Gói biên tập video chuyên nghiệp, kho hiệu ứng và công cụ AI không giới hạn.',
    categoryName: 'Đồ họa & Thiết kế',
    salePriceVnd: 0, // Chưa đặt giá
    supplierCostVnd: 120000,
    availableStock: 25,
    status: 'DISABLED', // Mặc định chưa bật bán
    lastSyncedAt: '2026-11-02T20:45:00+07:00',
    isPriceConfigured: false, // Flag onboarding: Chưa thiết lập giá
  },
  // P02 ATTENTION PRODUCT (Giá vốn vừa tăng từ nhà cung cấp -> Cần xem xét)
  {
    id: 'prod-10',
    title: 'Discord Nitro 1 Tháng (Kèm 2 Server Boosts)',
    customTitle: 'Discord Nitro 1 Tháng + 2 Boost',
    description: 'Nâng cấp tài khoản Discord, emoji động toàn server, stream 1080p 60fps.',
    categoryName: 'Giải trí âm nhạc',
    salePriceVnd: 110000,
    supplierCostVnd: 98000, // Giá vốn vừa tăng từ 80k lên 98k
    availableStock: 15,
    status: 'ACTIVE',
    lastSyncedAt: '2026-11-02T20:45:00+07:00',
    isPriceConfigured: true,
    supplierPriceChangeNote: 'Giá vốn tăng +18.000 ₫ từ nhà cung cấp',
    marginWarning: 'Tỷ suất lợi nhuận hiện tại mỏng (~10.9%)',
  },
];

export const INITIAL_ORDERS: AdminOrder[] = [
  {
    id: 'ord-1001',
    publicCode: 'SMS-261102-0941',
    customerLabel: 'Hoàng Nam (@nam_tech)',
    customerTgId: 'tg_849201948',
    productTitle: 'Netflix Premium Ultra HD 4K (Slot 1 tháng)',
    quantity: 1,
    amountVnd: 79000,
    status: 'RECONCILING',
    createdAt: '2026-11-02T20:05:12+07:00',
    paymentChannel: 'payOS VietQR',
    supplierOrderId: 'SUMI-REQ-9942',
    errorReason: 'HTTP Timeout sau 15s gọi SumiStore Partner API. Không retry POST tự động để tránh trừ tiền kép.',
    timeline: [
      { step: 'Tạo đơn trên Bot Telegram', time: '20:03:10', status: 'completed' },
      { step: 'Khách chuyển khoản payOS (Đã nhận tiền)', time: '20:04:22', status: 'completed' },
      { step: 'Worker nhận job mua hàng', time: '20:04:25', status: 'completed' },
      { step: 'Gọi SumiStore API v1', time: '20:05:12', status: 'failed', note: 'Gateway timeout / Không nhận được phản hồi' },
      { step: 'Trạng thái hiện tại: RECONCILING', time: '20:05:15', status: 'current', note: 'Chờ đối soát thủ công trước khi mua tiếp hoặc hoàn tiền' },
    ],
  },
  {
    id: 'ord-1002',
    publicCode: 'SMS-261102-0938',
    customerLabel: 'Trần Minh Quân (@quan_mkt)',
    customerTgId: 'tg_738192044',
    productTitle: 'Spotify Premium 1 Năm (Nâng cấp chính chủ)',
    quantity: 1,
    amountVnd: 290000,
    status: 'PURCHASE_FAILED',
    createdAt: '2026-11-02T19:51:30+07:00',
    paymentChannel: 'payOS VietQR',
    supplierOrderId: null,
    errorReason: 'Nhà cung cấp SumiStore trả mã lỗi 400: Out of stock (Hết slot liên kết tài khoản).',
    timeline: [
      { step: 'Tạo đơn trên Bot Telegram', time: '19:48:15', status: 'completed' },
      { step: 'payOS xác nhận đã thanh toán', time: '19:49:02', status: 'completed' },
      { step: 'Worker gọi mua tại SumiStore', time: '19:51:30', status: 'failed', note: 'Hết hàng từ phía nhà cung cấp' },
      { step: 'Chuyển đơn sang REFUND_PENDING', time: '19:51:35', status: 'current', note: 'Chờ duyệt lệnh hoàn qua cổng payOS' },
    ],
  },
  {
    id: 'ord-1003',
    publicCode: 'SMS-261102-0935',
    customerLabel: 'Lê Thuỳ Dung (@dung_le)',
    customerTgId: 'tg_918237461',
    productTitle: 'Canva Pro Giáo dục / Cá nhân (Vĩnh viễn)',
    quantity: 1,
    amountVnd: 150000,
    status: 'DELIVERY_FAILED',
    createdAt: '2026-11-02T19:42:10+07:00',
    paymentChannel: 'payOS VietQR',
    supplierOrderId: 'SUMI-ORD-8819',
    errorReason: 'Telegram Bot API error 403: Bot was blocked by the user.',
    timeline: [
      { step: 'Tạo đơn trên Bot Telegram', time: '19:40:00', status: 'completed' },
      { step: 'Thanh toán thành công', time: '19:41:05', status: 'completed' },
      { step: 'Mua thành công từ SumiStore', time: '19:41:40', status: 'completed' },
      { step: 'Giao hàng tin nhắn bot', time: '19:42:10', status: 'failed', note: 'Khách hàng vừa block bot hoặc tắt chat' },
    ],
  },
  {
    id: 'ord-1004',
    publicCode: 'SMS-261102-0932',
    customerLabel: 'Phạm Đức Anh (@ducanh_dev)',
    customerTgId: 'tg_629103847',
    productTitle: 'YouTube Premium Family/Cá nhân (12 tháng)',
    quantity: 1,
    amountVnd: 320000,
    status: 'DELIVERING',
    createdAt: '2026-11-02T19:38:00+07:00',
    paymentChannel: 'payOS VietQR',
    supplierOrderId: 'SUMI-ORD-8815',
    timeline: [
      { step: 'Tạo đơn trên Bot', time: '19:35:10', status: 'completed' },
      { step: 'Thanh toán xong', time: '19:36:20', status: 'completed' },
      { step: 'Đã nhận link mời từ SumiStore', time: '19:37:45', status: 'completed' },
      { step: 'Đang gửi mã định dạng markdown vào chat', time: '19:38:00', status: 'current' },
    ],
  },
  {
    id: 'ord-1005',
    publicCode: 'SMS-261102-0929',
    customerLabel: 'Vũ Thanh Hằng (@hang_vu)',
    customerTgId: 'tg_847291038',
    productTitle: 'Spotify Premium 1 Năm (Nâng cấp chính chủ)',
    quantity: 1,
    amountVnd: 290000,
    status: 'PURCHASING',
    createdAt: '2026-11-02T19:30:15+07:00',
    paymentChannel: 'payOS VietQR',
    supplierOrderId: null,
    timeline: [
      { step: 'Tạo đơn', time: '19:28:00', status: 'completed' },
      { step: 'payOS ghi nhận thanh toán', time: '19:29:40', status: 'completed' },
      { step: 'Worker lease job: PURCHASING', time: '19:30:15', status: 'current' },
    ],
  },
  {
    id: 'ord-1006',
    publicCode: 'SMS-261102-0925',
    customerLabel: 'Nguyễn Văn Hùng (@hung_nv)',
    customerTgId: 'tg_519284019',
    productTitle: 'Microsoft 365 Family (1TB Cloud One Drive 1 năm)',
    quantity: 1,
    amountVnd: 260000,
    status: 'QUEUED',
    createdAt: '2026-11-02T19:25:00+07:00',
    paymentChannel: 'payOS VietQR',
    supplierOrderId: null,
    timeline: [
      { step: 'Khách quét VietQR payOS', time: '19:24:20', status: 'completed' },
      { step: 'Webhook payOS xác nhận PAID', time: '19:24:55', status: 'completed' },
      { step: 'Đẩy vào PostgreSQL worker_jobs (QUEUED)', time: '19:25:00', status: 'current' },
    ],
  },
  {
    id: 'ord-1007',
    publicCode: 'SMS-261102-0920',
    customerLabel: 'Đặng Tuấn Kiệt (@kiet_dang)',
    customerTgId: 'tg_740192837',
    productTitle: 'Netflix Premium Ultra HD 4K (Slot 1 tháng)',
    quantity: 1,
    amountVnd: 79000,
    status: 'PAID',
    createdAt: '2026-11-02T19:20:45+07:00',
    paymentChannel: 'payOS VietQR',
    timeline: [
      { step: 'Tạo đơn hàng', time: '19:18:00', status: 'completed' },
      { step: 'Chuyển khoản thành công (PAID)', time: '19:20:45', status: 'current' },
    ],
  },
  {
    id: 'ord-1008',
    publicCode: 'SMS-261102-0914',
    customerLabel: 'Ngô Bảo Châu (@chau_ngo)',
    customerTgId: 'tg_889201948',
    productTitle: 'Canva Pro Giáo dục / Cá nhân (Vĩnh viễn)',
    quantity: 2,
    amountVnd: 300000,
    status: 'PENDING_PAYMENT',
    createdAt: '2026-11-02T19:14:10+07:00',
    paymentChannel: 'payOS VietQR',
    timeline: [
      { step: 'Khách nhấn mua trên Bot, sinh mã QR', time: '19:14:10', status: 'current', note: 'Hết hạn sau 10 phút nếu không chuyển' },
    ],
  },
  {
    id: 'ord-1009',
    publicCode: 'SMS-261102-0902',
    customerLabel: 'Bùi Gia Huy (@huy_bg)',
    customerTgId: 'tg_394019284',
    productTitle: 'Spotify Premium 1 Năm (Nâng cấp chính chủ)',
    quantity: 1,
    amountVnd: 290000,
    status: 'DELIVERED',
    createdAt: '2026-11-02T19:02:18+07:00',
    paymentChannel: 'payOS VietQR',
    supplierOrderId: 'SUMI-ORD-8809',
    deliveredContent: 'Mã kích hoạt: SPOT-VND-9928-8472 (Đã gửi vào Telegram của khách)',
    timeline: [
      { step: 'Tạo đơn', time: '18:59:10', status: 'completed' },
      { step: 'Thanh toán payOS', time: '19:00:15', status: 'completed' },
      { step: 'Mua thành công SumiStore', time: '19:01:20', status: 'completed' },
      { step: 'Giao tin nhắn vào Telegram', time: '19:02:18', status: 'completed' },
    ],
  },
  {
    id: 'ord-1010',
    publicCode: 'SMS-261102-0850',
    customerLabel: 'Mai Ánh Tuyết (@tuyet_mai)',
    customerTgId: 'tg_482910384',
    productTitle: 'Elsa Speak Pro Trọn đời (Key kích hoạt)',
    quantity: 1,
    amountVnd: 990000,
    status: 'DELIVERED',
    createdAt: '2026-11-02T18:50:00+07:00',
    paymentChannel: 'payOS VietQR',
    supplierOrderId: 'SUMI-ORD-8801',
    deliveredContent: 'License Key: ELSA-LIFETIME-PRO-7489',
    timeline: [
      { step: 'Tạo đơn', time: '18:45:00', status: 'completed' },
      { step: 'Thanh toán payOS', time: '18:47:10', status: 'completed' },
      { step: 'Mua thành công SumiStore', time: '18:48:30', status: 'completed' },
      { step: 'Giao key hoàn tất', time: '18:50:00', status: 'completed' },
    ],
  },
  {
    id: 'ord-1011',
    publicCode: 'SMS-261102-0830',
    customerLabel: 'Phan Thị Mai Lan (@lan_ptm)',
    customerTgId: 'tg_918204918',
    productTitle: 'ChatGPT Plus Account (1 tháng dùng riêng)',
    quantity: 1,
    amountVnd: 490000,
    status: 'REFUND_PENDING',
    createdAt: '2026-11-02T18:30:10+07:00',
    paymentChannel: 'payOS VietQR',
    supplierOrderId: null,
    errorReason: 'Khách thanh toán khi sản phẩm hết hàng đột ngột. Yêu cầu hoàn tiền chuyển khoản.',
    timeline: [
      { step: 'Thanh toán thành công', time: '18:28:10', status: 'completed' },
      { step: 'Nhà cung cấp hết hàng', time: '18:29:40', status: 'failed' },
      { step: 'Đang chờ admin bấm xác nhận lệnh hoàn tiền', time: '18:30:10', status: 'current' },
    ],
  },
  {
    id: 'ord-1012',
    publicCode: 'SMS-261102-0750',
    customerLabel: 'Dương Văn Tiến (@tien_dv)',
    customerTgId: 'tg_382910482',
    productTitle: 'Netflix Premium Ultra HD 4K (Slot 1 tháng)',
    quantity: 1,
    amountVnd: 79000,
    status: 'REFUNDED',
    createdAt: '2026-11-02T17:50:00+07:00',
    paymentChannel: 'payOS VietQR',
    supplierOrderId: null,
    errorReason: 'Đã hoàn tiền 79.000 ₫ về STK chuyển khoản của khách qua cổng thanh toán.',
    timeline: [
      { step: 'Mua thất bại', time: '17:30:00', status: 'completed' },
      { step: 'Admin duyệt lệnh hoàn tiền', time: '17:45:00', status: 'completed' },
      { step: 'Đã hoàn tiền thành công (REFUNDED)', time: '17:50:00', status: 'completed' },
    ],
  },
];

export const INITIAL_CUSTOMERS: AdminCustomer[] = [
  {
    id: 'cust-01',
    telegramId: '849201948',
    customerLabel: 'Hoàng Nam',
    username: 'nam_tech',
    totalOrders: 6,
    totalSpentVnd: 890000,
    lastOrderAt: '2026-11-02T20:05:12+07:00',
    status: 'ACTIVE',
  },
  {
    id: 'cust-02',
    telegramId: '738192044',
    customerLabel: 'Trần Minh Quân',
    username: 'quan_mkt',
    totalOrders: 4,
    totalSpentVnd: 1120000,
    lastOrderAt: '2026-11-02T19:51:30+07:00',
    status: 'ACTIVE',
  },
  {
    id: 'cust-03',
    telegramId: '918237461',
    customerLabel: 'Lê Thuỳ Dung',
    username: 'dung_le',
    totalOrders: 1,
    totalSpentVnd: 150000,
    lastOrderAt: '2026-11-02T19:42:10+07:00',
    status: 'NEW',
  },
  {
    id: 'cust-04',
    telegramId: '629103847',
    customerLabel: 'Phạm Đức Anh',
    username: 'ducanh_dev',
    totalOrders: 9,
    totalSpentVnd: 2450000,
    lastOrderAt: '2026-11-02T19:38:00+07:00',
    status: 'ACTIVE',
  },
  {
    id: 'cust-05',
    telegramId: '482910384',
    customerLabel: 'Mai Ánh Tuyết',
    username: 'tuyet_mai',
    totalOrders: 3,
    totalSpentVnd: 1680000,
    lastOrderAt: '2026-11-02T18:50:00+07:00',
    status: 'ACTIVE',
  },
];

export const INITIAL_WALLET: AdminWalletInfo = {
  supplierBalanceVnd: 420000,
  supplierBalanceCheckedAt: '2026-11-02T20:45:00+07:00',
  lowBalanceThresholdVnd: 500000,
  isLowBalance: true, // Vì 420,000 < 500,000 VND
  balanceFreshness: 'fresh',
  lastKnownGoodBalanceVnd: 420000,
  errorNote: null,
  recentTransactions: [
    {
      id: 'tx-01',
      orderCode: 'SMS-261102-0902',
      productTitle: 'Spotify Premium 1 Năm',
      amountVnd: -195000,
      type: 'DEBIT_PURCHASE',
      createdAt: '2026-11-02T19:01:20+07:00',
    },
    {
      id: 'tx-02',
      orderCode: 'SMS-261102-0850',
      productTitle: 'Elsa Speak Pro Trọn đời',
      amountVnd: -750000,
      type: 'DEBIT_PURCHASE',
      createdAt: '2026-11-02T18:48:30+07:00',
    },
    {
      id: 'tx-03',
      orderCode: 'TOPUP-SM-492',
      productTitle: 'Nạp tiền thủ công vào ví SumiStore',
      amountVnd: 2000000,
      type: 'TOPUP',
      createdAt: '2026-11-02T12:00:00+07:00',
    },
    {
      id: 'tx-04',
      orderCode: 'SMS-261101-0811',
      productTitle: 'Hoàn tiền đơn lỗi từ nhà cung cấp',
      amountVnd: 55000,
      type: 'REFUND_CREDIT',
      createdAt: '2026-11-01T21:10:00+07:00',
    },
  ],
};

export const INITIAL_SETTINGS: AdminSettings = {
  botHealth: 'ONLINE',
  isBotSalesPaused: false,
  lowBalanceAlertThresholdVnd: 500000,
  supplierEndpoint: 'https://api.sumistore.vn/v1 (Read-only GET verified)',
  payosChannelStatus: 'DISCONNECTED', // "Chưa kết nối" theo yêu cầu P01
  autoReconcileIntervalMinutes: 5,
  lastConfigSyncAt: '2026-11-02T19:00:00+07:00',
  catalogSyncIntervalMinutes: 15,
  catalogSyncAutoEnabled: true,
  paymentConnector: INITIAL_CONNECTOR_STATUS,
  fulfillmentHealth: INITIAL_FULFILLMENT_HEALTH,
};

export const REVENUE_CHART_DATA: ChartDataPoint[] = [
  { time: '08:00', revenue: 290000, profit: 95000, orders: 1 },
  { time: '10:00', revenue: 740000, profit: 245000, orders: 4 },
  { time: '12:00', revenue: 1450000, profit: 460000, orders: 9 },
  { time: '14:00', revenue: 2100000, profit: 670000, orders: 16 },
  { time: '16:00', revenue: 2850000, profit: 910000, orders: 28 },
  { time: '18:00', revenue: 3420000, profit: 1080000, orders: 39 },
  { time: '20:00', revenue: 3850000, profit: 1200000, orders: 48 },
];

/**
 * Data provider interface so P02/P06 can plug in real server calls
 * without modifying any presentation components.
 */
export interface AdminDataProvider {
  getOverview(): Promise<AdminOverview>;
  getProducts(): Promise<AdminProduct[]>;
  updateProduct(
    productId: string,
    data: {
      salePriceVnd: number;
      customTitle?: string;
      description?: string;
      status?: AdminProduct['status'];
    }
  ): Promise<{ success: boolean; message: string; product: AdminProduct }>;
  toggleProductStatus(productId: string): Promise<{ success: boolean; newStatus: AdminProduct['status'] }>;
  syncCatalog(): Promise<CatalogSyncInfo>;
  getOrders(): Promise<AdminOrder[]>;
  getCustomers(): Promise<AdminCustomer[]>;
  getWalletInfo(state?: BalanceFreshness): Promise<AdminWalletInfo>;
  getSettings(): Promise<AdminSettings>;
}

export class MockAdminDataProvider implements AdminDataProvider {
  async getOverview(): Promise<AdminOverview> {
    return { ...INITIAL_OVERVIEW };
  }

  async getProducts(): Promise<AdminProduct[]> {
    return [...INITIAL_PRODUCTS];
  }

  async updateProduct(
    productId: string,
    data: {
      salePriceVnd: number;
      customTitle?: string;
      description?: string;
      status?: AdminProduct['status'];
    }
  ): Promise<{ success: boolean; message: string; product: AdminProduct }> {
    const existing = INITIAL_PRODUCTS.find((p) => p.id === productId);
    if (!existing) {
      throw new Error(`Product not found: ${productId}`);
    }
    const updated: AdminProduct = {
      ...existing,
      salePriceVnd: data.salePriceVnd,
      customTitle: data.customTitle !== undefined ? data.customTitle : existing.customTitle,
      description: data.description !== undefined ? data.description : existing.description,
      status: data.status !== undefined ? data.status : existing.status,
      isPriceConfigured: data.salePriceVnd > 0,
    };
    return {
      success: true,
      message: `Đã cập nhật sản phẩm thành công (Bản demo cục bộ). Giá mới: ${data.salePriceVnd} ₫`,
      product: updated,
    };
  }

  async toggleProductStatus(productId: string): Promise<{ success: boolean; newStatus: AdminProduct['status'] }> {
    const p = INITIAL_PRODUCTS.find((item) => item.id === productId);
    const newStatus = p?.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    return { success: true, newStatus };
  }

  async syncCatalog(): Promise<CatalogSyncInfo> {
    // Simulate catalog sync with 10 products
    return {
      status: 'success',
      lastSyncedAt: new Date().toISOString(),
      totalItems: 10,
      activeItems: 7,
      outOfStockItems: 1,
      attentionItems: 2,
      message: 'Đồng bộ danh mục thành công từ SumiStore Partner API (Demo).',
    };
  }

  async getOrders(): Promise<AdminOrder[]> {
    return [...INITIAL_ORDERS];
  }

  async getCustomers(): Promise<AdminCustomer[]> {
    return [...INITIAL_CUSTOMERS];
  }

  async getWalletInfo(state: BalanceFreshness = 'fresh'): Promise<AdminWalletInfo> {
    if (state === 'error') {
      return {
        ...INITIAL_WALLET,
        balanceFreshness: 'error',
        errorNote: 'HTTP 503 Service Unavailable khi kiểm tra số dư ví SumiStore.',
        // Crucial requirement: Keep last known good balance during error, DO NOT replace with 0!
        supplierBalanceVnd: INITIAL_WALLET.lastKnownGoodBalanceVnd || 420000,
      };
    }
    if (state === 'stale') {
      return {
        ...INITIAL_WALLET,
        balanceFreshness: 'stale',
        supplierBalanceCheckedAt: '2026-11-02T18:00:00+07:00', // Stale timestamp
      };
    }
    return { ...INITIAL_WALLET, balanceFreshness: 'fresh' };
  }

  async getSettings(): Promise<AdminSettings> {
    return { ...INITIAL_SETTINGS };
  }
}

export const defaultDataProvider = new MockAdminDataProvider();

// ==========================================
// P04 PAYOS PAYMENTS MOCK FIXTURES & DATA PROVIDER
// ==========================================

export const INITIAL_PAYMENTS: AdminPayment[] = [
  {
    id: 'pay-01',
    orderCode: 'SMS-261102-0941',
    customerTg: '@nam_tech',
    productTitle: 'Netflix Premium Ultra HD 4K (Slot 1 tháng)',
    amountVnd: 79000,
    status: 'PAYMENT_REVIEW',
    createdAt: '2026-11-02T20:03:10+07:00',
    expiresAt: '2026-11-02T20:18:10+07:00',
    paidAt: null,
    payosOrderCode: 1730559790,
    payosPaymentLinkId: 'pl_9f82a17b84',
    safeTransactionRef: 'PAYOS-TX-849201',
    webhookReceivedAt: null,
    isChecksumVerified: false,
    isIdempotentProcessed: true,
    reconciliationReason: 'UNRESOLVED_STATUS',
    reconciliationPriority: 'URGENT',
    reconciliationAction: 'Cổng payOS timeout; không tự động gọi mua sang SumiStore khi chưa có phản hồi rõ ràng.',
    complianceStatus: 'PLATFORM_COMPLIANCE_BLOCKED',
    isTestMode: true,
    timeline: [
      { step: 'Đặt hàng trên Bot Telegram', time: '20:03:10', status: 'completed' },
      { step: 'Tạo mã QR payOS VietQR trong chat', time: '20:03:12', status: 'completed' },
      { step: 'Chờ webhook từ payOS', time: '20:05:12', status: 'failed', note: 'Timeout 15s kết nối cổng thanh toán' },
      { step: 'Kích hoạt hàng đợi Cần đối soát (PAYMENT_REVIEW)', time: '20:05:15', status: 'current', note: 'Chờ admin kiểm tra sao kê ngân hàng' },
      { step: 'Sẵn sàng chuyển giao P05 mua hàng', time: '—', status: 'pending', note: 'Bị khóa cho đến khi đối soát xong' },
    ],
  },
  {
    id: 'pay-02',
    orderCode: 'SMS-261102-0938',
    customerTg: '@quan_mkt',
    productTitle: 'Spotify Premium 1 Năm (Nâng cấp chính chủ)',
    amountVnd: 290000,
    status: 'PAYMENT_REVIEW',
    createdAt: '2026-11-02T19:48:15+07:00',
    expiresAt: '2026-11-02T20:03:15+07:00',
    paidAt: '2026-11-02T19:50:02+07:00',
    payosOrderCode: 1730558895,
    payosPaymentLinkId: 'pl_3a7b9c1d02',
    safeTransactionRef: 'PAYOS-TX-849188',
    webhookReceivedAt: '2026-11-02T19:50:02+07:00',
    isChecksumVerified: true,
    isIdempotentProcessed: true,
    reconciliationReason: 'AMOUNT_MISMATCH',
    reconciliationPriority: 'HIGH',
    reconciliationAction: 'Số tiền khách chuyển thực tế: 280.000 ₫ (lệch -10.000 ₫). Không đẩy mua; liên hệ khách để bổ sung hoặc hoàn tiền.',
    complianceStatus: 'PLATFORM_COMPLIANCE_BLOCKED',
    isTestMode: true,
    timeline: [
      { step: 'Đặt hàng trên Bot Telegram', time: '19:48:15', status: 'completed' },
      { step: 'Tạo mã QR payOS VietQR trong chat', time: '19:48:17', status: 'completed' },
      { step: 'Webhook payOS gửi tín hiệu thanh toán', time: '19:50:02', status: 'completed', note: 'Mã giao dịch PAYOS-TX-849188' },
      { step: 'Xác thực chữ ký SHA-256 & Kiểm tra số tiền', time: '19:50:03', status: 'failed', note: 'Phát hiện lệch số tiền (-10.000 ₫)' },
      { step: 'Chuyển đơn sang Cần đối soát (PAYMENT_REVIEW)', time: '19:50:05', status: 'current', note: 'Khóa đẩy đơn sang SumiStore' },
    ],
  },
  {
    id: 'pay-03',
    orderCode: 'SMS-261102-0935',
    customerTg: '@dung_le',
    productTitle: 'Canva Pro Giáo dục / Cá nhân (Vĩnh viễn)',
    amountVnd: 150000,
    status: 'PAYMENT_REVIEW',
    createdAt: '2026-11-02T19:20:00+07:00',
    expiresAt: '2026-11-02T19:35:00+07:00',
    paidAt: '2026-11-02T19:41:05+07:00',
    payosOrderCode: 1730557200,
    payosPaymentLinkId: 'pl_7c8d9e0f11',
    safeTransactionRef: 'PAYOS-TX-849155',
    webhookReceivedAt: '2026-11-02T19:41:05+07:00',
    isChecksumVerified: true,
    isIdempotentProcessed: true,
    reconciliationReason: 'LATE_PAYMENT',
    reconciliationPriority: 'MEDIUM',
    reconciliationAction: 'Khách chuyển khoản muộn 6 phút sau khi mã QR hết hạn. Kiểm tra tồn kho trước khi duyệt giao.',
    complianceStatus: 'PLATFORM_COMPLIANCE_BLOCKED',
    isTestMode: true,
    timeline: [
      { step: 'Đặt hàng trên Bot Telegram', time: '19:20:00', status: 'completed' },
      { step: 'Tạo mã QR payOS VietQR trong chat (Hạn 15p)', time: '19:20:02', status: 'completed' },
      { step: 'Hết hạn mã QR thanh toán (EXPIRED)', time: '19:35:00', status: 'completed' },
      { step: 'Nhận webhook payOS báo khách vừa chuyển tiền', time: '19:41:05', status: 'completed', note: 'Chuyển khoản trễ 6 phút' },
      { step: 'Đưa vào hàng đợi đối soát duyệt tồn kho', time: '19:41:10', status: 'current', note: 'Chờ duyệt trước khi đẩy sang P05' },
    ],
  },
  {
    id: 'pay-04',
    orderCode: 'SMS-261102-0932',
    customerTg: '@ducanh_dev',
    productTitle: 'YouTube Premium Family/Cá nhân (12 tháng)',
    amountVnd: 320000,
    status: 'PAID',
    createdAt: '2026-11-02T19:35:10+07:00',
    expiresAt: '2026-11-02T19:50:10+07:00',
    paidAt: '2026-11-02T19:36:20+07:00',
    payosOrderCode: 1730558110,
    payosPaymentLinkId: 'pl_2b3c4d5e66',
    safeTransactionRef: 'PAYOS-TX-849170',
    webhookReceivedAt: '2026-11-02T19:36:20+07:00',
    isChecksumVerified: true,
    isIdempotentProcessed: true,
    complianceStatus: 'PLATFORM_COMPLIANCE_BLOCKED',
    isTestMode: true,
    timeline: [
      { step: 'Đặt hàng trên Bot Telegram', time: '19:35:10', status: 'completed' },
      { step: 'Tạo mã QR payOS VietQR trong chat', time: '19:35:12', status: 'completed' },
      { step: 'payOS Webhook nhận tín hiệu thanh toán', time: '19:36:20', status: 'completed' },
      { step: 'Xác thực Checksum SHA-256 & Khóa Idempotency', time: '19:36:21', status: 'completed', note: 'HMAC SHA-256 Hợp lệ 100%' },
      { step: 'Sẵn sàng chuyển giao P05 mua hàng nhà cung cấp', time: '19:36:22', status: 'completed', note: 'Đã enqueue job P05' },
    ],
  },
  {
    id: 'pay-05',
    orderCode: 'SMS-261102-0929',
    customerTg: '@hang_vu',
    productTitle: 'Spotify Premium 1 Năm (Nâng cấp chính chủ)',
    amountVnd: 290000,
    status: 'PAID',
    createdAt: '2026-11-02T19:28:00+07:00',
    expiresAt: '2026-11-02T19:43:00+07:00',
    paidAt: '2026-11-02T19:29:40+07:00',
    payosOrderCode: 1730557680,
    payosPaymentLinkId: 'pl_5e6f7a8b99',
    safeTransactionRef: 'PAYOS-TX-849140',
    webhookReceivedAt: '2026-11-02T19:29:40+07:00',
    isChecksumVerified: true,
    isIdempotentProcessed: true,
    complianceStatus: 'PLATFORM_COMPLIANCE_BLOCKED',
    isTestMode: true,
    timeline: [
      { step: 'Đặt hàng trên Bot Telegram', time: '19:28:00', status: 'completed' },
      { step: 'Tạo mã QR payOS VietQR trong chat', time: '19:28:02', status: 'completed' },
      { step: 'payOS Webhook nhận tín hiệu', time: '19:29:40', status: 'completed' },
      { step: 'Xác thực Checksum SHA-256 hợp lệ', time: '19:29:41', status: 'completed' },
      { step: 'Sẵn sàng chuyển giao P05 mua hàng', time: '19:29:42', status: 'completed' },
    ],
  },
  {
    id: 'pay-06',
    orderCode: 'SMS-261102-0925',
    customerTg: '@hung_nv',
    productTitle: 'Microsoft 365 Family (1TB Cloud One Drive 1 năm)',
    amountVnd: 260000,
    status: 'PAID',
    createdAt: '2026-11-02T19:24:20+07:00',
    expiresAt: '2026-11-02T19:39:20+07:00',
    paidAt: '2026-11-02T19:24:55+07:00',
    payosOrderCode: 1730557460,
    payosPaymentLinkId: 'pl_1a2b3c4d55',
    safeTransactionRef: 'PAYOS-TX-849122',
    webhookReceivedAt: '2026-11-02T19:24:55+07:00',
    isChecksumVerified: true,
    isIdempotentProcessed: true,
    complianceStatus: 'PLATFORM_COMPLIANCE_BLOCKED',
    isTestMode: true,
    timeline: [
      { step: 'Đặt hàng trên Bot Telegram', time: '19:24:20', status: 'completed' },
      { step: 'Tạo mã QR payOS VietQR', time: '19:24:22', status: 'completed' },
      { step: 'Webhook payOS báo nhận tiền', time: '19:24:55', status: 'completed' },
      { step: 'Xác thực chữ ký SHA-256', time: '19:24:56', status: 'completed' },
      { step: 'Sẵn sàng chuyển giao P05', time: '19:24:57', status: 'completed' },
    ],
  },
  {
    id: 'pay-07',
    orderCode: 'SMS-261102-0920',
    customerTg: '@kiet_dang',
    productTitle: 'Netflix Premium Ultra HD 4K (Slot 1 tháng)',
    amountVnd: 79000,
    status: 'PAID',
    createdAt: '2026-11-02T19:18:00+07:00',
    expiresAt: '2026-11-02T19:33:00+07:00',
    paidAt: '2026-11-02T19:20:45+07:00',
    payosOrderCode: 1730557080,
    payosPaymentLinkId: 'pl_8f9a0b1c22',
    safeTransactionRef: 'PAYOS-TX-849105',
    webhookReceivedAt: '2026-11-02T19:20:45+07:00',
    isChecksumVerified: true,
    isIdempotentProcessed: true,
    complianceStatus: 'PLATFORM_COMPLIANCE_BLOCKED',
    isTestMode: true,
    timeline: [
      { step: 'Đặt hàng trên Bot Telegram', time: '19:18:00', status: 'completed' },
      { step: 'Tạo mã QR VietQR', time: '19:18:02', status: 'completed' },
      { step: 'Webhook payOS nhận tín hiệu', time: '19:20:45', status: 'completed' },
      { step: 'Xác thực chữ ký SHA-256', time: '19:20:46', status: 'completed' },
      { step: 'Sẵn sàng chuyển giao P05', time: '19:20:47', status: 'completed' },
    ],
  },
  {
    id: 'pay-08',
    orderCode: 'SMS-261102-0914',
    customerTg: '@chau_ngo',
    productTitle: 'Canva Pro Giáo dục / Cá nhân (Vĩnh viễn)',
    amountVnd: 300000,
    status: 'PENDING_PAYMENT',
    createdAt: '2026-11-02T22:40:10+07:00',
    expiresAt: '2026-11-02T22:55:10+07:00',
    paidAt: null,
    payosOrderCode: 1730569210,
    payosPaymentLinkId: 'pl_3d4e5f6a77',
    safeTransactionRef: 'PAYOS-TX-849310',
    webhookReceivedAt: null,
    isChecksumVerified: false,
    isIdempotentProcessed: false,
    complianceStatus: 'PLATFORM_COMPLIANCE_BLOCKED',
    isTestMode: true,
    timeline: [
      { step: 'Đặt hàng trên Bot Telegram', time: '22:40:10', status: 'completed' },
      { step: 'Tạo mã QR payOS VietQR trong chat', time: '22:40:12', status: 'completed' },
      { step: 'Đang chờ khách chuyển khoản (15 phút)', time: '22:40:15', status: 'current', note: 'Hạn chót: 22:55:10' },
      { step: 'Xác thực Checksum SHA-256', time: '—', status: 'pending' },
      { step: 'Sẵn sàng chuyển giao P05 mua hàng', time: '—', status: 'pending' },
    ],
  },
  {
    id: 'pay-09',
    orderCode: 'SMS-261102-0902',
    customerTg: '@huy_bg',
    productTitle: 'Spotify Premium 1 Năm (Nâng cấp chính chủ)',
    amountVnd: 290000,
    status: 'PAID',
    createdAt: '2026-11-02T19:00:10+07:00',
    expiresAt: '2026-11-02T19:15:10+07:00',
    paidAt: '2026-11-02T19:01:20+07:00',
    payosOrderCode: 1730556010,
    payosPaymentLinkId: 'pl_9a8b7c6d55',
    safeTransactionRef: 'PAYOS-TX-849080',
    webhookReceivedAt: '2026-11-02T19:01:20+07:00',
    isChecksumVerified: true,
    isIdempotentProcessed: true,
    complianceStatus: 'PLATFORM_COMPLIANCE_BLOCKED',
    isTestMode: true,
    timeline: [
      { step: 'Đặt hàng trên Bot Telegram', time: '19:00:10', status: 'completed' },
      { step: 'Tạo mã QR payOS VietQR', time: '19:00:12', status: 'completed' },
      { step: 'Webhook payOS nhận tín hiệu', time: '19:01:20', status: 'completed' },
      { step: 'Xác thực chữ ký SHA-256', time: '19:01:21', status: 'completed' },
      { step: 'Sẵn sàng chuyển giao P05', time: '19:01:22', status: 'completed' },
    ],
  },
  {
    id: 'pay-10',
    orderCode: 'SMS-261102-0850',
    customerTg: '@mai_tuyet',
    productTitle: 'Elsa Speak Pro Trọn đời',
    amountVnd: 1050000,
    status: 'PAID',
    createdAt: '2026-11-02T18:45:00+07:00',
    expiresAt: '2026-11-02T19:00:00+07:00',
    paidAt: '2026-11-02T18:47:30+07:00',
    payosOrderCode: 1730555100,
    payosPaymentLinkId: 'pl_4f5e6d7c88',
    safeTransactionRef: 'PAYOS-TX-849050',
    webhookReceivedAt: '2026-11-02T18:47:30+07:00',
    isChecksumVerified: true,
    isIdempotentProcessed: true,
    complianceStatus: 'PLATFORM_COMPLIANCE_BLOCKED',
    isTestMode: true,
    timeline: [
      { step: 'Đặt hàng trên Bot Telegram', time: '18:45:00', status: 'completed' },
      { step: 'Tạo mã QR payOS VietQR', time: '18:45:02', status: 'completed' },
      { step: 'Webhook payOS báo nhận 1.050.000 ₫', time: '18:47:30', status: 'completed' },
      { step: 'Xác thực chữ ký SHA-256', time: '18:47:31', status: 'completed' },
      { step: 'Sẵn sàng chuyển giao P05', time: '18:47:32', status: 'completed' },
    ],
  },
  {
    id: 'pay-11',
    orderCode: 'SMS-261102-0830',
    customerTg: '@an_le',
    productTitle: 'ChatGPT Plus 1 Tháng',
    amountVnd: 490000,
    status: 'EXPIRED',
    createdAt: '2026-11-02T18:15:00+07:00',
    expiresAt: '2026-11-02T18:30:00+07:00',
    paidAt: null,
    payosOrderCode: 1730553300,
    payosPaymentLinkId: 'pl_1b2c3d4e5f',
    safeTransactionRef: 'PAYOS-TX-849010',
    webhookReceivedAt: null,
    isChecksumVerified: false,
    isIdempotentProcessed: true,
    complianceStatus: 'PLATFORM_COMPLIANCE_BLOCKED',
    isTestMode: true,
    timeline: [
      { step: 'Đặt hàng trên Bot Telegram', time: '18:15:00', status: 'completed' },
      { step: 'Tạo mã QR payOS VietQR (Hạn 15 phút)', time: '18:15:02', status: 'completed' },
      { step: 'Khách không chuyển khoản, mã QR hết hạn', time: '18:30:00', status: 'completed', note: 'Hết hạn thanh toán (EXPIRED)' },
      { step: 'Hủy đơn trên hệ thống', time: '18:30:05', status: 'completed' },
    ],
  },
  {
    id: 'pay-12',
    orderCode: 'SMS-261102-0815',
    customerTg: '@trung_it',
    productTitle: 'Grammarly Premium 1 Năm',
    amountVnd: 350000,
    status: 'FAILED',
    createdAt: '2026-11-02T18:00:00+07:00',
    expiresAt: '2026-11-02T18:15:00+07:00',
    paidAt: null,
    payosOrderCode: 1730552400,
    payosPaymentLinkId: 'pl_6a7b8c9d00',
    safeTransactionRef: 'PAYOS-TX-848980',
    webhookReceivedAt: '2026-11-02T18:02:15+07:00',
    isChecksumVerified: false,
    isIdempotentProcessed: true,
    reconciliationReason: 'WEBHOOK_SIGNATURE_MISMATCH',
    reconciliationPriority: 'URGENT',
    reconciliationAction: 'Chữ ký HMAC SHA-256 không hợp lệ. Đã từ chối xử lý và đưa vào danh sách cảnh báo.',
    complianceStatus: 'PLATFORM_COMPLIANCE_BLOCKED',
    isTestMode: true,
    timeline: [
      { step: 'Đặt hàng trên Bot Telegram', time: '18:00:00', status: 'completed' },
      { step: 'Tạo mã QR payOS VietQR', time: '18:00:02', status: 'completed' },
      { step: 'Nhận webhook báo thanh toán', time: '18:02:15', status: 'completed' },
      { step: 'Kiểm tra chữ ký số SHA-256 (HMAC)', time: '18:02:16', status: 'failed', note: 'Chữ ký không khớp với CHECKSUM_KEY' },
      { step: 'Từ chối giao dịch (FAILED)', time: '18:02:17', status: 'current', note: 'Chặn xử lý để bảo vệ an toàn' },
    ],
  },
  {
    id: 'pay-13',
    orderCode: 'SMS-261102-0800',
    customerTg: '@linh_chi',
    productTitle: 'CapCut Pro 1 Năm',
    amountVnd: 180000,
    status: 'CANCELED',
    createdAt: '2026-11-02T17:45:00+07:00',
    expiresAt: '2026-11-02T18:00:00+07:00',
    paidAt: null,
    payosOrderCode: 1730551500,
    payosPaymentLinkId: 'pl_4d5e6f7a8b',
    safeTransactionRef: 'PAYOS-TX-848950',
    webhookReceivedAt: null,
    isChecksumVerified: false,
    isIdempotentProcessed: true,
    complianceStatus: 'PLATFORM_COMPLIANCE_BLOCKED',
    isTestMode: true,
    timeline: [
      { step: 'Đặt hàng trên Bot Telegram', time: '17:45:00', status: 'completed' },
      { step: 'Tạo mã QR payOS VietQR', time: '17:45:02', status: 'completed' },
      { step: 'Khách hàng bấm Hủy thanh toán trên bot', time: '17:46:20', status: 'completed', note: 'Đơn đã hủy bởi khách' },
      { step: 'Hủy đơn trên hệ thống (CANCELED)', time: '17:46:22', status: 'completed' },
    ],
  },
];

/**
 * P04 Payment Data Provider interface
 */
export interface AdminPaymentDataProvider {
  getPayments(filter?: {
    status?: PaymentState | 'ALL' | 'RECONCILIATION';
    search?: string;
    dateRange?: 'TODAY' | '7DAYS' | '30DAYS' | 'ALL';
  }): Promise<AdminPayment[]>;
  getPaymentsSummary(): Promise<PaymentsSummary>;
  getPaymentById(id: string): Promise<AdminPayment | null>;
  getPaymentConnectorStatus(): Promise<PaymentConnectorStatus>;
}

export class MockAdminPaymentDataProvider implements AdminPaymentDataProvider {
  async getPayments(filter?: {
    status?: PaymentState | 'ALL' | 'RECONCILIATION';
    search?: string;
    dateRange?: 'TODAY' | '7DAYS' | '30DAYS' | 'ALL';
  }): Promise<AdminPayment[]> {
    let result = [...INITIAL_PAYMENTS];

    if (filter?.status && filter.status !== 'ALL') {
      if (filter.status === 'RECONCILIATION') {
        result = result.filter(
          (p) => p.status === 'PAYMENT_REVIEW' || Boolean(p.reconciliationReason)
        );
      } else {
        result = result.filter((p) => p.status === filter.status);
      }
    }

    if (filter?.search?.trim()) {
      const q = filter.search.toLowerCase().trim();
      result = result.filter(
        (p) =>
          p.orderCode.toLowerCase().includes(q) ||
          p.customerTg.toLowerCase().includes(q) ||
          p.productTitle.toLowerCase().includes(q) ||
          (p.safeTransactionRef?.toLowerCase().includes(q) ?? false)
      );
    }

    return result;
  }

  async getPaymentsSummary(): Promise<PaymentsSummary> {
    return { ...INITIAL_PAYMENTS_SUMMARY };
  }

  async getPaymentById(id: string): Promise<AdminPayment | null> {
    const found = INITIAL_PAYMENTS.find((p) => p.id === id || p.orderCode === id);
    return found ? { ...found } : null;
  }

  async getPaymentConnectorStatus(): Promise<PaymentConnectorStatus> {
    return { ...INITIAL_CONNECTOR_STATUS };
  }
}

export const defaultPaymentDataProvider = new MockAdminPaymentDataProvider();

// ==========================================
// P05 PURCHASE, DELIVERY & FULFILLMENT FIXTURES
// ==========================================

export const INITIAL_FULFILLMENT_ROWS: FulfillmentUiRow[] = [
  // 1. QUEUED (Chờ mua)
  {
    id: 'ful-01',
    orderId: 'ord-1006',
    publicCode: 'SMS-261102-0925',
    productTitle: 'Microsoft 365 Family (1TB Cloud One Drive 1 năm)',
    customerTg: '@hung_nv',
    quantity: 1,
    amountVnd: 260000,
    paymentState: 'PAID (TEST)',
    purchaseState: 'QUEUED',
    deliveryState: 'NOT_STARTED',
    mode: 'TEST',
    needsAttention: false,
    safeReasonCode: null,
    supplierRef: null,
    attempts: 0,
    createdAt: '2026-11-02T19:24:20+07:00',
    updatedAt: '2026-11-02T19:25:00+07:00',
    decisionGuidance: 'NORMAL_AUTOMATIC_FLOW',
    timeline: [
      { step: 'Tạo đơn hàng trên Bot', time: '19:24:20', status: 'completed' },
      { step: 'Thanh toán payOS xác nhận (TEST)', time: '19:24:55', status: 'completed' },
      { step: 'Đẩy vào hàng đợi PostgreSQL worker_jobs (QUEUED)', time: '19:25:00', status: 'current', note: 'Đang xếp hàng chờ worker nhận lease job' },
      { step: 'Worker gọi SumiStore Partner API', time: '—', status: 'pending' },
      { step: 'Giao key qua tin nhắn bot Telegram', time: '—', status: 'pending' },
    ],
  },
  // 2. PURCHASING (Đang mua)
  {
    id: 'ful-02',
    orderId: 'ord-1005',
    publicCode: 'SMS-261102-0929',
    productTitle: 'Spotify Premium 1 Năm (Nâng cấp chính chủ)',
    customerTg: '@hang_vu',
    quantity: 1,
    amountVnd: 290000,
    paymentState: 'PAID (TEST)',
    purchaseState: 'PURCHASING',
    deliveryState: 'NOT_STARTED',
    mode: 'TEST',
    needsAttention: false,
    safeReasonCode: null,
    supplierRef: null,
    attempts: 1,
    createdAt: '2026-11-02T19:28:00+07:00',
    updatedAt: '2026-11-02T19:30:15+07:00',
    decisionGuidance: 'NORMAL_AUTOMATIC_FLOW',
    timeline: [
      { step: 'Tạo đơn hàng trên Bot', time: '19:28:00', status: 'completed' },
      { step: 'Thanh toán payOS xác nhận (TEST)', time: '19:29:40', status: 'completed' },
      { step: 'Worker nhận job lease: PURCHASING', time: '19:30:15', status: 'current', note: 'Khóa advisory lock & đang gửi request POST sang SumiStore' },
      { step: 'Chờ SumiStore xác nhận giao dịch & trừ ví ký quỹ', time: '—', status: 'pending' },
      { step: 'Mã hóa key và giao qua Telegram', time: '—', status: 'pending' },
    ],
  },
  // 3. SUPPLIER_COMPLETED_DELIVERY_QUEUED (Đã mua, đang chờ gửi bot)
  {
    id: 'ful-03',
    orderId: 'ord-1004',
    publicCode: 'SMS-261102-0932',
    productTitle: 'YouTube Premium Family/Cá nhân (12 tháng)',
    customerTg: '@ducanh_dev',
    quantity: 1,
    amountVnd: 320000,
    paymentState: 'PAID (TEST)',
    purchaseState: 'CONFIRMED',
    deliveryState: 'READY',
    mode: 'TEST',
    needsAttention: false,
    safeReasonCode: null,
    supplierRef: 'SUMI-ORD-8815',
    attempts: 1,
    createdAt: '2026-11-02T19:35:10+07:00',
    updatedAt: '2026-11-02T19:38:00+07:00',
    decisionGuidance: 'NORMAL_AUTOMATIC_FLOW',
    timeline: [
      { step: 'Tạo đơn & Thanh toán TEST', time: '19:36:20', status: 'completed' },
      { step: 'Worker gọi mua tại SumiStore', time: '19:37:45', status: 'completed', note: 'Đối tác xác nhận mã SUMI-ORD-8815' },
      { step: 'Nội dung key bản quyền đã được mã hóa lưu trữ (Encrypted at rest)', time: '19:37:50', status: 'completed' },
      { step: 'Xếp hàng gửi bot Telegram (READY)', time: '19:38:00', status: 'current', note: 'Job delivery đã được tạo, sẵn sàng gửi' },
    ],
  },
  // 4. DELIVERED (Đã giao thành công)
  {
    id: 'ful-04',
    orderId: 'ord-1007',
    publicCode: 'SMS-261102-0920',
    productTitle: 'Netflix Premium Ultra HD 4K (Slot 1 tháng)',
    customerTg: '@kiet_dang',
    quantity: 1,
    amountVnd: 79000,
    paymentState: 'PAID (TEST)',
    purchaseState: 'CONFIRMED',
    deliveryState: 'DELIVERED',
    mode: 'TEST',
    needsAttention: false,
    safeReasonCode: null,
    supplierRef: 'SUMI-ORD-8801',
    attempts: 1,
    createdAt: '2026-11-02T19:18:00+07:00',
    updatedAt: '2026-11-02T19:22:00+07:00',
    deliveredAt: '2026-11-02T19:22:00+07:00',
    decisionGuidance: 'NORMAL_AUTOMATIC_FLOW',
    timeline: [
      { step: 'Tạo đơn & Thanh toán TEST', time: '19:20:45', status: 'completed' },
      { step: 'Mua thành công SumiStore', time: '19:21:10', status: 'completed', note: 'Mã SUMI-ORD-8801' },
      { step: 'Mã hóa key an toàn', time: '19:21:15', status: 'completed' },
      { step: 'Bot Telegram gửi tin nhắn thành công (DELIVERED)', time: '19:22:00', status: 'completed', note: 'Khách hàng đã nhận được định dạng tin nhắn bảo mật' },
    ],
  },
  // 5. PURCHASE_FAILED (Lỗi mua dứt khoát từ nhà cung cấp)
  {
    id: 'ful-05',
    orderId: 'ord-1002',
    publicCode: 'SMS-261102-0938',
    productTitle: 'Spotify Premium 1 Năm (Nâng cấp chính chủ)',
    customerTg: '@quan_mkt',
    quantity: 1,
    amountVnd: 290000,
    paymentState: 'PAID (TEST)',
    purchaseState: 'PURCHASE_FAILED',
    deliveryState: 'NOT_STARTED',
    mode: 'TEST',
    needsAttention: true,
    safeReasonCode: 'ERR_SUMI_OUT_OF_STOCK',
    safeReasonMessage: 'Nhà cung cấp SumiStore trả mã lỗi 400: Out of stock (Hết slot liên kết tài khoản). Tiền chưa bị trừ bên SumiStore. Khóa đơn để hoàn trả tiền.',
    supplierRef: null,
    attempts: 1,
    createdAt: '2026-11-02T19:48:15+07:00',
    updatedAt: '2026-11-02T19:51:30+07:00',
    decisionGuidance: 'PURCHASE_FAILED_PREPARE_REFUND',
    timeline: [
      { step: 'Tạo đơn & Thanh toán TEST', time: '19:50:02', status: 'completed' },
      { step: 'Worker gọi mua tại SumiStore', time: '19:51:30', status: 'failed', note: 'HTTP 400: Out of stock từ phía nhà cung cấp' },
      { step: 'Đánh dấu Mua thất bại (PURCHASE_FAILED)', time: '19:51:35', status: 'current', note: 'Không retry mua lại để tránh nghẽn luồng. Chuyển sang hoàn tiền.' },
    ],
  },
  // 6. SUPPLIER_TIMEOUT_AMBIGUOUS (RECONCILING - Timeout đối tác, KHÔNG retry mua)
  {
    id: 'ful-06',
    orderId: 'ord-1001',
    publicCode: 'SMS-261102-0941',
    productTitle: 'Netflix Premium Ultra HD 4K (Slot 1 tháng)',
    customerTg: '@nam_tech',
    quantity: 1,
    amountVnd: 79000,
    paymentState: 'PAID (TEST)',
    purchaseState: 'RECONCILING',
    deliveryState: 'NOT_STARTED',
    mode: 'TEST',
    needsAttention: true,
    safeReasonCode: 'ERR_GATEWAY_TIMEOUT_15S',
    safeReasonMessage: 'HTTP Timeout sau 15s gọi SumiStore API v1. Lệnh POST có thể đã tới đối tác. Chờ đối soát thủ công — Tuyệt đối không gửi lại lệnh mua (Tránh trừ tiền kép double debit).',
    supplierRef: 'SUMI-REQ-9942',
    attempts: 1,
    createdAt: '2026-11-02T20:03:10+07:00',
    updatedAt: '2026-11-02T20:05:15+07:00',
    decisionGuidance: 'WAIT_RECONCILING_NO_RETRY',
    timeline: [
      { step: 'Tạo đơn & Thanh toán TEST', time: '20:04:22', status: 'completed' },
      { step: 'Worker nhận job mua hàng', time: '20:04:25', status: 'completed' },
      { step: 'Gửi request POST sang SumiStore', time: '20:05:12', status: 'failed', note: 'Timeout 15 giây không có response từ gateway đối tác' },
      { step: 'Trạng thái khóa: RECONCILING', time: '20:05:15', status: 'current', note: 'Nguyên tắc P00: Không retry lệnh POST. Chờ kiểm tra portal SumiStore.' },
    ],
  },
  // 7. TELEGRAM_SEND_AMBIGUOUS (DELIVERY_UNCERTAIN - Timeout Telegram bot)
  {
    id: 'ful-07',
    orderId: 'ord-1003',
    publicCode: 'SMS-261102-0935',
    productTitle: 'Canva Pro Giáo dục / Cá nhân (Vĩnh viễn)',
    customerTg: '@dung_le',
    quantity: 1,
    amountVnd: 150000,
    paymentState: 'PAID (TEST)',
    purchaseState: 'CONFIRMED',
    deliveryState: 'DELIVERY_UNCERTAIN',
    mode: 'TEST',
    needsAttention: true,
    safeReasonCode: 'ERR_TELEGRAM_TIMEOUT_SEND',
    safeReasonMessage: 'Telegram API timeout khi gọi sendMessage. Key đã xuất từ SumiStore nhưng chưa xác nhận khách đã nhận hay chưa. Cần đối soát hội thoại trước khi gửi lại để tránh gửi trùng!',
    supplierRef: 'SUMI-ORD-8819',
    attempts: 2,
    createdAt: '2026-11-02T19:40:00+07:00',
    updatedAt: '2026-11-02T19:43:00+07:00',
    decisionGuidance: 'DELIVERY_UNCERTAIN_VERIFY_FIRST',
    timeline: [
      { step: 'Tạo đơn & Thanh toán TEST', time: '19:41:05', status: 'completed' },
      { step: 'Mua thành công từ SumiStore', time: '19:41:40', status: 'completed', note: 'SUMI-ORD-8819 đã lưu DB' },
      { step: 'Mã hóa key an toàn trong DB', time: '19:41:45', status: 'completed' },
      { step: 'Gửi tin nhắn Telegram qua bot', time: '19:43:00', status: 'failed', note: 'Timeout 30s không nhận được ack từ Telegram bot API' },
      { step: 'Đánh dấu: DELIVERY_UNCERTAIN', time: '19:43:05', status: 'current', note: 'Nguy cơ gửi lặp nếu khách đã nhận. Cần kiểm tra chat trước.' },
    ],
  },
  // 8. BLOCKED_BY_POLICY (Chính sách Telegram Stars)
  {
    id: 'ful-08',
    orderId: 'ord-1008',
    publicCode: 'SMS-261102-0914',
    productTitle: 'Canva Pro Giáo dục / Cá nhân (Vĩnh viễn)',
    customerTg: '@chau_ngo',
    quantity: 2,
    amountVnd: 300000,
    paymentState: 'PENDING_PAYMENT (TEST)',
    purchaseState: 'NOT_STARTED',
    deliveryState: 'NOT_STARTED',
    mode: 'TEST',
    needsAttention: true,
    safeReasonCode: 'POLICY_BLOCKED_STARS_REQUIRED',
    safeReasonMessage: 'Chính sách Telegram bắt buộc hàng số phải dùng Stars. Kênh thanh toán QR payOS trong bot bị gắn cờ PLATFORM_COMPLIANCE_BLOCKED cho go-live thương mại. Lệnh mua tự động bị khóa.',
    supplierRef: null,
    attempts: 0,
    createdAt: '2026-11-02T19:14:10+07:00',
    updatedAt: '2026-11-02T19:14:15+07:00',
    decisionGuidance: 'POLICY_BLOCKED_TEST_MODE',
    timeline: [
      { step: 'Khách tạo đơn trên bot Telegram', time: '19:14:10', status: 'completed' },
      { step: 'Kiểm tra tuân thủ nền tảng: PLATFORM_COMPLIANCE_BLOCKED', time: '19:14:15', status: 'current', note: 'Chưa đạt chuẩn Telegram Stars. Khóa lệnh đẩy sang worker.' },
    ],
  },
  // 9. DELIVERY_FAILED (Khách chặn bot Telegram)
  {
    id: 'ful-09',
    orderId: 'ord-1009',
    publicCode: 'SMS-261102-0902',
    productTitle: 'Spotify Premium 1 Năm (Nâng cấp chính chủ)',
    customerTg: '@huy_bg',
    quantity: 1,
    amountVnd: 290000,
    paymentState: 'PAID (TEST)',
    purchaseState: 'CONFIRMED',
    deliveryState: 'DELIVERY_FAILED',
    mode: 'TEST',
    needsAttention: true,
    safeReasonCode: 'ERR_BOT_BLOCKED_BY_USER',
    safeReasonMessage: 'Telegram Bot API error 403: Bot was blocked by the user. Key đã được mua và lưu mã hóa an toàn. Chỉ thử gửi lại khi khách mở chặn bot, KHÔNG mua lại sản phẩm mới từ đối tác!',
    supplierRef: 'SUMI-ORD-8810',
    attempts: 1,
    createdAt: '2026-11-02T19:00:10+07:00',
    updatedAt: '2026-11-02T19:02:15+07:00',
    decisionGuidance: 'DELIVERY_RETRY_ONLY_NO_PURCHASE',
    timeline: [
      { step: 'Tạo đơn & Thanh toán TEST', time: '19:01:20', status: 'completed' },
      { step: 'Mua thành công SumiStore', time: '19:01:45', status: 'completed', note: 'SUMI-ORD-8810 đã xác nhận' },
      { step: 'Mã hóa key an toàn trong DB', time: '19:01:50', status: 'completed' },
      { step: 'Gửi tin nhắn Telegram', time: '19:02:15', status: 'failed', note: 'Lỗi 403: Bot was blocked by the user' },
      { step: 'Chờ khách mở chặn: DELIVERY_FAILED', time: '19:02:20', status: 'current', note: 'Chỉ retry gửi tin khi khách mở chặn, không mua lại!' },
    ],
  },
  // 10. DELIVERED 2
  {
    id: 'ful-10',
    orderId: 'ord-1010',
    publicCode: 'SMS-261102-0850',
    productTitle: 'Elsa Speak Pro Trọn đời',
    customerTg: '@mai_tuyet',
    quantity: 1,
    amountVnd: 1050000,
    paymentState: 'PAID (TEST)',
    purchaseState: 'CONFIRMED',
    deliveryState: 'DELIVERED',
    mode: 'TEST',
    needsAttention: false,
    safeReasonCode: null,
    supplierRef: 'SUMI-ORD-8802',
    attempts: 1,
    createdAt: '2026-11-02T18:45:00+07:00',
    updatedAt: '2026-11-02T18:49:00+07:00',
    deliveredAt: '2026-11-02T18:49:00+07:00',
    decisionGuidance: 'NORMAL_AUTOMATIC_FLOW',
    timeline: [
      { step: 'Tạo đơn & Thanh toán TEST', time: '18:47:30', status: 'completed' },
      { step: 'Mua thành công SumiStore', time: '18:48:15', status: 'completed', note: 'SUMI-ORD-8802' },
      { step: 'Mã hóa key an toàn', time: '18:48:20', status: 'completed' },
      { step: 'Gửi tin nhắn qua bot thành công', time: '18:49:00', status: 'completed' },
    ],
  },
];

/**
 * P05 Fulfillment Data Provider interface
 */
export interface AdminFulfillmentDataProvider {
  getFulfillments(filter?: {
    purchaseState?: PurchaseUiState | 'ALL';
    deliveryState?: DeliveryUiState | 'ALL';
    statusFilter?: string; // 'ALL' | 'QUEUED' | 'PURCHASING' | 'DELIVERING' | 'DELIVERED' | 'ATTENTION'
    search?: string;
  }): Promise<FulfillmentUiRow[]>;
  getFulfillmentSummary(): Promise<FulfillmentSummary>;
  getFulfillmentById(id: string): Promise<FulfillmentUiRow | null>;
  getFulfillmentHealth(): Promise<FulfillmentOperationalHealth>;
}

export class MockAdminFulfillmentDataProvider implements AdminFulfillmentDataProvider {
  async getFulfillments(filter?: {
    purchaseState?: PurchaseUiState | 'ALL';
    deliveryState?: DeliveryUiState | 'ALL';
    statusFilter?: string;
    search?: string;
  }): Promise<FulfillmentUiRow[]> {
    let result = [...INITIAL_FULFILLMENT_ROWS];

    if (filter?.statusFilter && filter.statusFilter !== 'ALL') {
      const f = filter.statusFilter;
      if (f === 'QUEUED') {
        result = result.filter((r) => r.purchaseState === 'QUEUED');
      } else if (f === 'PURCHASING') {
        result = result.filter((r) => r.purchaseState === 'PURCHASING');
      } else if (f === 'DELIVERING') {
        result = result.filter((r) => r.deliveryState === 'DELIVERING' || r.deliveryState === 'READY');
      } else if (f === 'DELIVERED') {
        result = result.filter((r) => r.deliveryState === 'DELIVERED');
      } else if (f === 'ATTENTION') {
        result = result.filter(
          (r) =>
            r.needsAttention ||
            r.purchaseState === 'RECONCILING' ||
            r.purchaseState === 'PURCHASE_FAILED' ||
            r.deliveryState === 'DELIVERY_FAILED' ||
            r.deliveryState === 'DELIVERY_UNCERTAIN'
        );
      } else if (f === 'DELIVERY_FAILED') {
        result = result.filter((r) => r.deliveryState === 'DELIVERY_FAILED' || r.deliveryState === 'DELIVERY_UNCERTAIN');
      }
    }

    if (filter?.search?.trim()) {
      const q = filter.search.toLowerCase().trim();
      result = result.filter(
        (r) =>
          r.publicCode.toLowerCase().includes(q) ||
          r.productTitle.toLowerCase().includes(q) ||
          r.customerTg.toLowerCase().includes(q) ||
          (r.supplierRef && r.supplierRef.toLowerCase().includes(q))
      );
    }

    return result;
  }

  async getFulfillmentSummary(): Promise<FulfillmentSummary> {
    return { ...INITIAL_FULFILLMENT_SUMMARY };
  }

  async getFulfillmentById(id: string): Promise<FulfillmentUiRow | null> {
    const found = INITIAL_FULFILLMENT_ROWS.find(
      (r) => r.id === id || r.publicCode === id || r.orderId === id
    );
    return found ? { ...found } : null;
  }

  async getFulfillmentHealth(): Promise<FulfillmentOperationalHealth> {
    return { ...INITIAL_FULFILLMENT_HEALTH };
  }
}

export const defaultFulfillmentDataProvider = new MockAdminFulfillmentDataProvider();
