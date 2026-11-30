/**
 * Customer Wallet Client Library (PhoStore V1)
 * Strictly connects to Next.js BFF routes backed by Fastify API V1.
 */

export interface CustomerWalletBalance {
  customerId: string;
  currency: 'VND';
  availableBalanceVnd: number;
  updatedAt: string;
}

export type WalletTransactionDirection = 'CREDIT' | 'DEBIT';
export type WalletOperationType = 'TOPUP_CREDIT' | 'WALLET_PAYMENT' | 'WALLET_REFUND';
export type WalletSourceType = 'WALLET_TOPUP' | 'ORDER' | 'WALLET_REFUND';

export interface CustomerWalletTransaction {
  id: string;
  direction: WalletTransactionDirection;
  operationType: WalletOperationType;
  amountVnd: number;
  sourceType: WalletSourceType;
  sourceId: string;
  balanceAfterVnd: number;
  createdAt: string;
}

export type WalletTopupStatus =
  | 'CREATED'
  | 'PENDING'
  | 'PAID_CREDITED'
  | 'EXPIRED'
  | 'FAILED'
  | 'RECONCILIATION_REQUIRED';

export interface CustomerWalletTopup {
  id: string;
  amountVnd: number;
  currency: 'VND';
  status: WalletTopupStatus;
  payosOrderCode: number;
  checkoutUrl?: string;
  qrPayload?: string;
  expiresAt: string;
  createdAt: string;
}

export interface CustomerWalletTransactionsResponse {
  items: CustomerWalletTransaction[];
  nextCursor?: string;
}

export interface CustomerWalletTopupsResponse {
  items: CustomerWalletTopup[];
}

export class CustomerWalletApiError extends Error {
  code: string;
  status: number;
  requestId?: string;

  constructor(code: string, status: number, message?: string, requestId?: string) {
    super(message || code);
    this.name = 'CustomerWalletApiError';
    this.code = code;
    this.status = status;
    this.requestId = requestId;
  }
}

/**
 * Format integer VND with Vietnamese locale
 */
export function formatVnd(amount: number): string {
  if (!Number.isFinite(amount)) return '0 ₫';
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(amount);
}

/**
 * Generate client-side top-up idempotency key (between 8 and 64 characters)
 */
export function generateTopupIdempotencyKey(): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).substring(2, 10);
  return `top_${ts}_${rand}`;
}

/**
 * User-friendly error message mapping
 */
export function getWalletErrorMessage(code: string, status?: number): string {
  switch (code) {
    case 'WALLET_DISABLED':
      return 'Tính năng ví hiện đang bảo trì hoặc chưa được kích hoạt.';
    case 'INSUFFICIENT_BALANCE':
      return 'Số dư tài khoản không đủ để thực hiện thanh toán.';
    case 'INVALID_TOPUP_AMOUNT':
    case 'CUSTOMER_AMOUNT_OUT_OF_RANGE':
      return 'Số tiền nạp không hợp lệ. Vui lòng nhập từ 10.000 ₫ đến 10.000.000 ₫.';
    case 'INVALID_TOPUP_REQUEST':
      return 'Yêu cầu nạp tiền không hợp lệ. Vui lòng kiểm tra lại thông tin.';
    case 'TOPUP_NOT_FOUND':
      return 'Không tìm thấy giao dịch nạp tiền.';
    case 'CUSTOMER_AUTH_REQUIRED':
      return 'Vui lòng đăng nhập tài khoản để sử dụng ví.';
    case 'CUSTOMER_CSRF_INVALID':
      return 'Phiên làm việc hết hạn hoặc không hợp lệ. Vui lòng làm mới trang.';
    case 'PAYMENT_RECONCILIATION_REQUIRED':
      return 'Giao dịch đang được kiểm tra. Bạn vui lòng liên hệ hỗ trợ Telegram để được hỗ trợ nhanh.';
    case 'CUSTOMER_WALLET_UNAVAILABLE':
      return 'Hệ thống ví tạm thời gián đoạn kết nối. Vui lòng thử lại sau.';
    default:
      if (status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
      if (status === 403) return 'Bạn không có quyền thực hiện thao tác này.';
      if (status === 503) return 'Dịch vụ ví tạm thời không khả dụng. Vui lòng thử lại sau.';
      return 'Đã xảy ra lỗi khi xử lý giao dịch ví. Vui lòng thử lại.';
  }
}

/**
 * Metadata for top-up status badge
 */
export function getTopupStatusMeta(status: WalletTopupStatus): {
  label: string;
  tone: 'emerald' | 'amber' | 'rose' | 'slate' | 'blue';
  description: string;
} {
  switch (status) {
    case 'PAID_CREDITED':
      return {
        label: 'Đã nạp thành công',
        tone: 'emerald',
        description: 'Tiền đã được cộng vào số dư ví của bạn.',
      };
    case 'PENDING':
    case 'CREATED':
      return {
        label: 'Chờ thanh toán',
        tone: 'amber',
        description: 'Vui lòng quét mã QR hoặc chuyển khoản để hoàn tất.',
      };
    case 'RECONCILIATION_REQUIRED':
      return {
        label: 'Cần hỗ trợ',
        tone: 'rose',
        description: 'Giao dịch đang được kiểm tra. Bạn vui lòng liên hệ Telegram hỗ trợ.',
      };
    case 'EXPIRED':
      return {
        label: 'Đã hết hạn',
        tone: 'slate',
        description: 'Mã QR nạp tiền đã hết thời gian hiệu lực.',
      };
    case 'FAILED':
      return {
        label: 'Thất bại',
        tone: 'rose',
        description: 'Giao dịch nạp tiền không thành công.',
      };
    default:
      return {
        label: 'Đang cập nhật',
        tone: 'slate',
        description: '',
      };
  }
}

/**
 * Metadata for ledger operation
 */
export function getLedgerOperationMeta(
  operationType: WalletOperationType,
  direction: WalletTransactionDirection,
): { label: string; isCredit: boolean } {
  const isCredit = direction === 'CREDIT';
  switch (operationType) {
    case 'TOPUP_CREDIT':
      return { label: 'Nạp tiền vào ví', isCredit: true };
    case 'WALLET_PAYMENT':
      return { label: 'Thanh toán đơn hàng', isCredit: false };
    case 'WALLET_REFUND':
      return { label: 'Hoàn tiền đơn hàng', isCredit: true };
    default: {
      const typeStr = String(operationType);
      if (typeStr === 'WALLET_DEBIT') return { label: 'Thanh toán bằng ví', isCredit: false };
      return { label: isCredit ? 'Cộng tiền vào ví' : 'Trừ tiền từ ví', isCredit };
    }
  }
}

async function requestWalletApi<T>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await fetch(url, {
    ...options,
    headers: {
      accept: 'application/json',
      ...options.headers,
    },
    cache: 'no-store',
  });

  let json: { data?: T; error?: { code?: string; message?: string } | string; requestId?: string } | null = null;
  try {
    json = await response.json();
  } catch {
    // response not json
  }

  if (!response.ok || !json || json.error) {
    const errorObj = json?.error;
    const code =
      (typeof errorObj === 'string' ? errorObj : errorObj?.code) || `HTTP_${response.status}`;
    const message =
      (typeof errorObj === 'object' ? errorObj?.message : undefined) ||
      getWalletErrorMessage(code, response.status);
    throw new CustomerWalletApiError(code, response.status, message, json?.requestId);
  }

  return json.data as T;
}

/**
 * Fetch customer wallet balance
 */
export async function fetchCustomerWallet(signal?: AbortSignal): Promise<CustomerWalletBalance> {
  return requestWalletApi<CustomerWalletBalance>('/api/customer/wallet', {
    method: 'GET',
    signal,
  });
}

/**
 * Fetch customer wallet transactions ledger with optional cursor
 */
export async function fetchCustomerWalletTransactions(
  query?: { limit?: number; cursor?: string },
  signal?: AbortSignal,
): Promise<CustomerWalletTransactionsResponse> {
  const params = new URLSearchParams();
  if (query?.limit) params.set('limit', String(query.limit));
  if (query?.cursor) params.set('cursor', query.cursor);
  const qs = params.toString();
  const url = `/api/customer/wallet/transactions${qs ? `?${qs}` : ''}`;
  return requestWalletApi<CustomerWalletTransactionsResponse>(url, {
    method: 'GET',
    signal,
  });
}

/**
 * Fetch customer wallet top-ups list
 */
export async function fetchCustomerWalletTopups(
  query?: { limit?: number },
  signal?: AbortSignal,
): Promise<CustomerWalletTopupsResponse> {
  const params = new URLSearchParams();
  if (query?.limit) params.set('limit', String(query.limit));
  const qs = params.toString();
  const url = `/api/customer/wallet/topups${qs ? `?${qs}` : ''}`;
  return requestWalletApi<CustomerWalletTopupsResponse>(url, {
    method: 'GET',
    signal,
  });
}

/**
 * Create a new top-up intent via payOS VietQR
 */
export async function createCustomerWalletTopup(
  payload: { amountVnd: number; idempotencyKey: string },
  csrfToken?: string,
  signal?: AbortSignal,
): Promise<CustomerWalletTopup> {
  return requestWalletApi<CustomerWalletTopup>('/api/customer/wallet/topups', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(csrfToken ? { 'x-csrf-token': csrfToken } : {}),
    },
    body: JSON.stringify(payload),
    signal,
  });
}

/**
 * Check/poll top-up status by ID
 */
export async function fetchCustomerWalletTopupStatus(
  id: string,
  signal?: AbortSignal,
): Promise<CustomerWalletTopup> {
  return requestWalletApi<CustomerWalletTopup>(
    `/api/customer/wallet/topups/${encodeURIComponent(id)}`,
    {
      method: 'GET',
      signal,
    },
  );
}
