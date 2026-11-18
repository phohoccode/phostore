import { getCustomerCsrfToken, fetchCustomerSession } from './customer-auth-client';
import type { CustomerOrderPayment } from '@sumistore/contracts';

export type CustomerOrderState =
  | 'PENDING_PAYMENT'
  | 'CANCELING'
  | 'CANCELED'
  | 'PAID'
  | 'PROCESSING'
  | 'DELIVERED'
  | 'EXPIRED'
  | 'ATTENTION'
  | string;

export interface CustomerProfileData {
  customerId: string;
  email: string | null;
  createdAt: string;
  linkedProviders: Array<{
    provider: 'SUPABASE' | 'GOOGLE' | 'TELEGRAM_OIDC' | 'TELEGRAM_BOT' | string;
    linked: boolean;
  }>;
  subject?: string;
}

export interface CustomerOverviewData {
  orderCount: number;
  paidOrderCount: number;
  deliveredOrderCount: number;
  pendingOrderCount: number;
  paidAmountVnd: number;
  currency: 'VND';
}

export interface CustomerOrderItem {
  publicCode: string;
  productTitle: string;
  quantity: number;
  amountVnd: number;
  state: CustomerOrderState;
  statusLabel: string;
  paymentState: string;
  purchaseState: string;
  fulfillmentState: string;
  salesChannel: 'TELEGRAM_QR' | 'WEBSITE' | string | null;
  createdAt: string;
}

export interface CustomerOrderListPage {
  items: CustomerOrderItem[];
  page: number;
  limit: number;
  total: number;
  hasNext: boolean;
}

export interface CustomerOrderDetail extends CustomerOrderItem {
  unitPriceVnd: number;
  expiresAt: string | null;
  canceledAt: string | null;
  cancellationReason: string | null;
  deliveryFormat: string;
  description: string | null;
  usageGuide: string | null;
  warranty: string | null;
  delivery: {
    state: string;
    delivered: boolean;
    accessEndpoint: string;
  };
  payment?: CustomerOrderPayment | null;
}

export interface CustomerOrderDelivery {
  publicCode: string;
  paymentState?: string;
  purchaseState?: string;
  fulfillmentState: string;
  deliveryFormat: string;
  access: 'AVAILABLE' | 'PROCESSING' | 'REVIEW' | 'UNAVAILABLE';
  download: {
    method: 'POST';
    endpoint: string;
  } | null;
  reason: string | null;
}

export interface CustomerConnectionsData {
  items: Array<{
    provider: 'SUPABASE' | 'GOOGLE' | 'TELEGRAM_OIDC' | 'TELEGRAM_BOT' | string;
    linked: boolean;
  }>;
  linkingSupported: boolean;
}

export interface CustomerOrderFilters {
  page?: number;
  limit?: number;
  channel?: 'TELEGRAM_QR' | 'WEBSITE';
  status?: string;
  from?: string;
  to?: string;
}

export class CustomerDashboardError extends Error {
  code: string;
  statusCode: number;

  constructor(code: string, message: string, statusCode = 500) {
    super(message);
    this.name = 'CustomerDashboardError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

async function requestCustomerBff<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const res = await fetch(endpoint, {
    ...options,
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
      ...(options?.headers || {}),
    },
    cache: 'no-store',
  });

  const contentType = res.headers.get('content-type') || '';
  let payload: Record<string, unknown> = {};

  if (contentType.includes('application/json')) {
    try {
      payload = (await res.json()) as Record<string, unknown>;
    } catch {
      payload = {};
    }
  }

  if (!res.ok) {
    const errorObj = payload?.error as Record<string, unknown> | undefined;
    const code = (errorObj?.code as string) || (payload?.code as string) || `HTTP_${res.status}`;
    const message =
      (errorObj?.message as string) ||
      (payload?.message as string) ||
      getFriendlyErrorMessage(code, res.status);
    throw new CustomerDashboardError(code, message, res.status);
  }

  if (payload && 'data' in payload) {
    return payload.data as T;
  }

  return payload as T;
}

function getFriendlyErrorMessage(code: string, status: number): string {
  switch (code) {
    case 'CUSTOMER_AUTH_REQUIRED':
      return 'Vui lòng đăng nhập để tiếp tục truy cập dữ liệu tài khoản.';
    case 'CUSTOMER_PERMISSION_DENIED':
      return 'Bạn không có quyền truy cập thông tin này.';
    case 'CUSTOMER_NOT_FOUND':
      return 'Không tìm thấy thông tin khách hàng trên hệ thống.';
    case 'CUSTOMER_ORDER_NOT_FOUND':
      return 'Không tìm thấy đơn hàng yêu cầu hoặc đơn hàng không thuộc tài khoản của bạn.';
    case 'CUSTOMER_PAGINATION_INVALID':
      return 'Tham số phân trang không hợp lệ.';
    case 'CUSTOMER_CHANNEL_INVALID':
      return 'Kênh bán hàng không hợp lệ.';
    case 'CUSTOMER_STATUS_INVALID':
      return 'Bộ lọc trạng thái đơn hàng không hợp lệ.';
    case 'CUSTOMER_DATA_UNAVAILABLE':
    case 'CUSTOMER_API_UNAVAILABLE':
      return 'Dịch vụ dữ liệu khách hàng tạm thời gián đoạn. Vui lòng thử lại sau.';
    case 'CUSTOMER_DELIVERY_REVIEW':
      return 'Đơn hàng đang cần đối soát giao hàng. Vui lòng liên hệ hỗ trợ.';
    case 'CUSTOMER_ARTIFACT_UNAVAILABLE':
      return 'Tệp bàn giao chưa khả dụng trên Website.';
    default:
      if (status >= 500) return 'Máy chủ đang bảo trì. Vui lòng thử lại sau giây lát.';
      return 'Đã có lỗi xảy ra trong quá trình xử lý yêu cầu.';
  }
}

/**
 * Lấy thông tin hồ sơ khách hàng hiện tại
 */
export async function fetchCustomerMe(): Promise<CustomerProfileData> {
  return requestCustomerBff<CustomerProfileData>('/api/customer/me');
}

/**
 * Lấy số liệu thống kê đơn hàng và chi tiêu
 */
export async function fetchCustomerOverview(): Promise<CustomerOverviewData> {
  return requestCustomerBff<CustomerOverviewData>('/api/customer/overview');
}

export async function fetchCustomerDashboard(): Promise<{
  profile: CustomerProfileData;
  overview: CustomerOverviewData;
  orders: CustomerOrderListPage;
}> {
  return requestCustomerBff('/api/customer/dashboard');
}

/**
 * Lấy danh sách lịch sử đơn hàng có phân trang & bộ lọc
 */
export async function fetchCustomerOrders(
  filters: CustomerOrderFilters = {},
): Promise<CustomerOrderListPage> {
  const params = new URLSearchParams();
  if (filters.page) params.set('page', String(filters.page));
  if (filters.limit) params.set('limit', String(filters.limit));
  if (filters.channel) params.set('channel', filters.channel);
  if (filters.status) params.set('status', filters.status);
  if (filters.from) params.set('from', filters.from);
  if (filters.to) params.set('to', filters.to);

  const qs = params.toString();
  const endpoint = `/api/customer/orders${qs ? `?${qs}` : ''}`;
  return requestCustomerBff<CustomerOrderListPage>(endpoint);
}

/**
 * Lấy chi tiết một đơn hàng theo mã công khai (publicCode)
 */
export async function fetchCustomerOrderDetail(reference: string): Promise<CustomerOrderDetail> {
  return requestCustomerBff<CustomerOrderDetail>(
    `/api/customer/orders/${encodeURIComponent(reference)}`,
  );
}

/**
 * Kiểm tra trạng thái giao hàng và tính khả dụng của file ZIP
 */
export async function fetchCustomerOrderDelivery(
  reference: string,
): Promise<CustomerOrderDelivery> {
  return requestCustomerBff<CustomerOrderDelivery>(
    `/api/customer/orders/${encodeURIComponent(reference)}/delivery`,
  );
}

/**
 * Lấy danh sách trạng thái liên kết các phương thức định danh
 */
export async function fetchCustomerConnections(): Promise<CustomerConnectionsData> {
  return requestCustomerBff<CustomerConnectionsData>('/api/customer/connections');
}

/** @deprecated Use downloadCustomerOrderArtifact. */
export const downloadCustomerOrderZip = downloadCustomerOrderArtifact;

/** Download the original artifact or an explicitly requested ZIP with CSRF protection. */
export async function downloadCustomerOrderArtifact(
  publicCode: string,
  providedCsrfToken?: string | null,
  options?: { forceZip?: boolean },
): Promise<{ filename: string; blob: Blob }> {
  let csrf = providedCsrfToken || getCustomerCsrfToken();
  if (!csrf) {
    const session = await fetchCustomerSession();
    csrf = session.csrfToken || null;
  }
  if (!csrf) {
    throw new CustomerDashboardError(
      'CSRF_TOKEN_MISSING',
      'Không tìm thấy mã bảo mật CSRF. Vui lòng làm mới trang và thử lại.',
      403,
    );
  }

  const endpoint = `/api/customer/orders/${encodeURIComponent(publicCode)}/download${options?.forceZip ? '?format=zip' : ''}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'x-csrf-token': csrf,
    },
  });

  if (!res.ok) {
    let errorCode = `HTTP_${res.status}`;
    let errorMessage = 'Không thể tải xuống tài liệu đơn hàng.';
    try {
      const data = (await res.json()) as Record<string, unknown>;
      const errorObj = data?.error as Record<string, unknown> | undefined;
      errorCode = (errorObj?.code as string) || (data?.code as string) || errorCode;
      errorMessage =
        (errorObj?.message as string) ||
        (data?.message as string) ||
        getFriendlyErrorMessage(errorCode, res.status);
    } catch {
      // not json
    }
    throw new CustomerDashboardError(errorCode, errorMessage, res.status);
  }

  const disposition = res.headers.get('content-disposition');
  let filename = `PhoStore_${publicCode}.zip`;
  if (disposition) {
    const match = disposition.match(/filename="?([^";]+)"?/);
    if (match && match[1]) {
      filename = match[1];
    }
  }

  const encoded = disposition?.match(/filename\*=UTF-8''([^;]+)/i);
  if (encoded?.[1]) {
    try {
      filename = decodeURIComponent(encoded[1]);
    } catch {
      /* Keep ASCII fallback. */
    }
  }
  const blob = await res.blob();
  return { filename, blob };
}

/**
 * Kích hoạt tải tệp Blob xuống trình duyệt
 */
export function triggerBlobDownload(blob: Blob, filename: string): void {
  if (typeof window === 'undefined') return;
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}

/**
 * Định dạng tiền VND chuẩn Việt Nam
 */
export function formatVnd(amount: number): string {
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
  }).format(amount);
}

/**
 * Định dạng ngày giờ giờ Việt Nam (Asia/Ho_Chi_Minh)
 */
export function formatDateTime(isoString: string): string {
  try {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return isoString;
    return new Intl.DateTimeFormat('vi-VN', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Ho_Chi_Minh',
    }).format(date);
  } catch {
    return isoString;
  }
}

/**
 * Định dạng ngày ngắn gọn
 */
export function formatDate(isoString: string): string {
  try {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return isoString;
    return new Intl.DateTimeFormat('vi-VN', {
      dateStyle: 'medium',
      timeZone: 'Asia/Ho_Chi_Minh',
    }).format(date);
  } catch {
    return isoString;
  }
}

/**
 * Phân lớp hiển thị trạng thái đơn hàng (màu sắc, huy hiệu)
 */
export function getOrderStatusBadgeStyle(state: string): {
  badgeClass: string;
  dotClass: string;
} {
  switch (state) {
    case 'DELIVERED':
      return {
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
        dotClass: 'bg-emerald-500',
      };
    case 'PAID':
      return {
        badgeClass: 'bg-blue-50 text-blue-700 border-blue-200/80',
        dotClass: 'bg-blue-500',
      };
    case 'PROCESSING':
      return {
        badgeClass: 'bg-amber-50 text-amber-700 border-amber-200/80',
        dotClass: 'bg-amber-500 animate-pulse',
      };
    case 'PENDING_PAYMENT':
      return {
        badgeClass: 'bg-orange-50 text-orange-700 border-orange-200/80',
        dotClass: 'bg-orange-500',
      };
    case 'CANCELING':
      return {
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-200/80',
        dotClass: 'bg-rose-500',
      };
    case 'CANCELED':
      return {
        badgeClass: 'bg-slate-100 text-slate-600 border-slate-200/80',
        dotClass: 'bg-slate-400',
      };
    case 'EXPIRED':
      return {
        badgeClass: 'bg-slate-100 text-slate-500 border-slate-200/80',
        dotClass: 'bg-slate-400',
      };
    case 'ATTENTION':
      return {
        badgeClass: 'bg-red-50 text-red-700 border-red-200/80',
        dotClass: 'bg-red-500',
      };
    default:
      return {
        badgeClass: 'bg-slate-50 text-slate-700 border-slate-200/80',
        dotClass: 'bg-slate-400',
      };
  }
}

/**
 * Metadata kênh bán hàng (Website hoặc Telegram Bot)
 */
export function getChannelMeta(channel: string | null): {
  key: string;
  label: string;
  badgeClass: string;
} {
  if (channel === 'TELEGRAM_QR') {
    return {
      key: 'TELEGRAM_QR',
      label: 'Telegram Bot',
      badgeClass: 'bg-[#2AABEE]/10 text-[#0088cc] border-[#2AABEE]/30',
    };
  }
  if (channel === 'WEBSITE') {
    return {
      key: 'WEBSITE',
      label: 'Website',
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    };
  }
  return {
    key: channel || 'UNKNOWN',
    label: channel || 'Kênh khác',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  };
}
