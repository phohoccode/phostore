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
