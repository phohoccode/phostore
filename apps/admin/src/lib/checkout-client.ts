import type {
  PaymentStatus,
  PaymentView,
  PurchaseInputs,
  PurchaseRequirements,
} from '@sumistore/contracts';

export type { PaymentStatus, PaymentView };
export { formatVnd, formatDateTime } from '@/lib/catalog-client';

export const DEFAULT_TELEGRAM_SUPPORT_URL = 'https://t.me/phohoccode';

export interface CartQuoteItem {
  productId: string;
  quantity: number;
  purchaseInputs?: PurchaseInputs;
}

export interface CheckoutItemSource {
  productId: string;
  quantity: number;
  productType?: string | null;
  purchaseRequirements?: PurchaseRequirements | null;
  purchaseInputs?: PurchaseInputs | null;
}

/** Strip empty/default form controls before sending checkout payloads. */
export function checkoutPurchaseInputs(
  productType: string | null | undefined,
  requirements: PurchaseRequirements | null | undefined,
  inputs: PurchaseInputs | null | undefined,
): PurchaseInputs | undefined {
  if (!inputs) return undefined;
  const type = typeof productType === 'string' ? productType.trim().toLowerCase() : '';
  const needsEmail = Boolean(
    requirements?.customerEmail || type === 'slot' || type === 'slot_chatgpt_business',
  );
  const needsSlotMonths = Boolean(requirements?.slotMonths || type === 'slot_chatgpt_business');
  const needsAccounts = Boolean(requirements?.customerAccounts || type === 'upgrade_account');
  const next: PurchaseInputs = {};
  if (needsEmail && typeof inputs.customerEmail === 'string' && inputs.customerEmail.trim())
    next.customerEmail = inputs.customerEmail.trim();
  if (needsSlotMonths && Number.isSafeInteger(inputs.slotMonths))
    next.slotMonths = inputs.slotMonths;
  if (
    needsAccounts &&
    Array.isArray(inputs.customerAccounts) &&
    inputs.customerAccounts.length &&
    inputs.customerAccounts.every((account) => typeof account === 'string')
  )
    next.customerAccounts = inputs.customerAccounts.map((account) => account.trim());
  return Object.keys(next).length ? next : undefined;
}

/** Build the server quote payload from cart or checkout items in one place. */
export function buildCartQuoteItems(items: readonly CheckoutItemSource[]): CartQuoteItem[] {
  return items.map((item) => {
    const purchaseInputs = checkoutPurchaseInputs(
      item.productType,
      item.purchaseRequirements,
      item.purchaseInputs,
    );
    return {
      productId: item.productId,
      quantity: item.quantity,
      ...(purchaseInputs ? { purchaseInputs } : {}),
    };
  });
}

export interface CartQuoteLine {
  productId: string;
  title: string;
  quantity: number;
  unitPriceVnd: number;
  lineTotalVnd: number;
  availableStock: number;
  version: number;
}

export interface CartQuoteData {
  subtotalVnd: number;
  discountVnd: number;
  appliedCode: import('@sumistore/contracts').DiscountQuote | null;
  quoteToken?: string;
  currency: 'VND';
  lines: CartQuoteLine[];
  totalVnd: number;
  quotedAt: string;
  expiresAt: string;
  checkoutAllowed: boolean;
  checkoutBlockReason:
    | 'MULTI_ITEM_CHECKOUT_UNSUPPORTED'
    | 'PRODUCT_UNAVAILABLE'
    | 'QUANTITY_UNAVAILABLE'
    | string
    | null;
}

export interface CreateCheckoutPayload {
  discountCode?: string;
  productId: string;
  idempotencyKey: string;
  quantity: number;
  quoteToken?: string;
  purchaseInputs?: PurchaseInputs;
  paymentMethod?: 'PAYOS_QR' | 'WALLET';
}

export class CheckoutApiError extends Error {
  code: string;
  status: number;
  supportUrl?: string;
  requestId?: string;

  constructor(
    code: string,
    status: number,
    message?: string,
    supportUrl?: string,
    requestId?: string,
  ) {
    super(message || code);
    this.name = 'CheckoutApiError';
    this.code = code;
    this.status = status;
    this.supportUrl = supportUrl;
    this.requestId = requestId;
  }
}

/**
 * Standard fetch helper for Checkout BFF API
 */
async function requestCheckout<T>(
  endpoint: string,
  options: RequestInit = {},
  signal?: AbortSignal,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(endpoint, {
      ...options,
      headers: {
        Accept: 'application/json',
        ...(options.headers || {}),
      },
      signal,
    });
  } catch (err: unknown) {
    const errorName = err instanceof Error ? err.name : (err as { name?: string })?.name;
    if (errorName === 'AbortError' || (err instanceof DOMException && err.name === 'AbortError')) {
      throw err;
    }
    throw new CheckoutApiError(
      'WEBSITE_CHECKOUT_UNAVAILABLE',
      503,
      'Không thể kết nối đến máy chủ thanh toán. Vui lòng kiểm tra lại mạng.',
    );
  }

  const json = (await response.json().catch(() => null)) as {
    data?: T;
    error?: string | { code?: string; message?: string; supportUrl?: string };
    requestId?: string;
  } | null;

  if (!response.ok || !json || json.error) {
    const apiError = json?.error;
    const code =
      (typeof apiError === 'string' ? apiError : apiError?.code) || `HTTP_${response.status}`;
    const message =
      (typeof apiError === 'object' ? apiError?.message : undefined) ||
      getCheckoutErrorMessage(code, response.status);
    const supportUrl =
      typeof apiError === 'object' && typeof apiError?.supportUrl === 'string'
        ? apiError.supportUrl
        : undefined;
    const requestId = typeof json?.requestId === 'string' ? json.requestId : undefined;
    throw new CheckoutApiError(code, response.status, message, supportUrl, requestId);
  }

  if (json.data === undefined) {
    throw new CheckoutApiError(
      'INVALID_RESPONSE',
      response.status,
      'Dữ liệu phản hồi không hợp lệ.',
    );
  }

  return json.data;
}

/**
 * Lấy báo giá giỏ hàng xác thực từ máy chủ
 */
export async function fetchCartQuote(
  payload: CartQuoteItem[] | { items: CartQuoteItem[]; discountCode?: string },
  signal?: AbortSignal,
  csrfToken?: string | null,
): Promise<CartQuoteData> {
  const items = Array.isArray(payload) ? payload : payload.items;
  return requestCheckout<CartQuoteData>(
    '/api/checkout/quote',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(csrfToken ? { 'x-csrf-token': csrfToken } : {}),
      },
      body: JSON.stringify({
        items,
        ...(!Array.isArray(payload) && payload.discountCode !== undefined
          ? { discountCode: payload.discountCode }
          : {}),
      }),
    },
    signal,
  );
}

/**
 * Khởi tạo phiên thanh toán payOS cho 1 sản phẩm
 */
export async function createCheckout(
  payload: CreateCheckoutPayload,
  signal?: AbortSignal,
  csrfToken?: string | null,
): Promise<PaymentView> {
  return requestCheckout<PaymentView>(
    '/api/checkout',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(csrfToken ? { 'x-csrf-token': csrfToken } : {}),
      },
      body: JSON.stringify(payload),
    },
    signal,
  );
}

/**
 * Lấy trạng thái phiên thanh toán theo token
 */
export async function fetchCheckoutStatus(
  token: string,
  signal?: AbortSignal,
): Promise<PaymentView> {
  return requestCheckout<PaymentView>(
    `/api/checkout/${encodeURIComponent(token)}`,
    { method: 'GET' },
    signal,
  );
}

/**
 * Lấy danh sách khuyến mãi công khai đang hiệu lực từ máy chủ
 */
export async function fetchPublicPromotions(
  signal?: AbortSignal,
): Promise<import('@sumistore/contracts').PublicDiscount[]> {
  try {
    const res = await fetch('/api/promotions', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal,
    });
    if (!res.ok) return [];
    const json = (await res.json().catch(() => null)) as {
      data?: { items?: import('@sumistore/contracts').PublicDiscount[] };
    } | null;
    return json?.data?.items || [];
  } catch {
    return [];
  }
}

/**
 * Ánh xạ mã lỗi thanh toán sang thông điệp tiếng Việt dễ hiểu
 */
export function getCheckoutErrorMessage(code: string, status?: number): string {
  switch (code) {
    case 'WEBSITE_MAINTENANCE':
      return 'Website đang bảo trì nâng cấp. Vui lòng thử lại sau.';
    case 'SALES_MAINTENANCE':
      return 'Cửa hàng đang tạm dừng nhận đơn mới. Vui lòng thử lại sau.';
    case 'PURCHASE_RUNTIME_DISABLED':
      return 'Cửa hàng đang tạm dừng nhập hàng và tạo đơn mới. Bạn vẫn có thể kiểm tra đơn đã tạo.';
    case 'CUSTOMER_AUTH_REQUIRED':
      return 'Vui lòng đăng nhập tài khoản để tiếp tục thanh toán.';
    case 'CUSTOMER_PERMISSION_DENIED':
      return 'Bạn không có quyền thực hiện thao tác thanh toán này.';
    case 'CUSTOMER_AUTH_UNAVAILABLE':
      return 'Hệ thống đăng nhập đang bận. Vui lòng thử lại sau giây lát.';
    case 'INVALID_CART':
    case 'invalid_checkout_request':
      return 'Dữ liệu giỏ hàng không hợp lệ. Vui lòng kiểm tra lại.';
    case 'INVALID_QUANTITY':
      return 'Số lượng sản phẩm không hợp lệ (tối thiểu 1, tối đa 100).';
    case 'INVALID_IDEMPOTENCY_KEY':
      return 'Phiên đặt hàng không hợp lệ. Vui lòng làm mới trang.';
    case 'CHECKOUT_CONFLICT':
      return 'Phiên đặt hàng đã gắn với sản phẩm hoặc số lượng khác. Vui lòng chọn lại sản phẩm.';
    case 'ACTIVE_ORDER_DIFFERENT_QUANTITY':
      return 'Bạn đang có đơn thanh toán cùng sản phẩm với số lượng khác. Vui lòng kiểm tra hoặc hủy đơn đó trước.';
    case 'PAYMENT_RECONCILIATION_REQUIRED':
      return 'Đơn hàng trước đang được kiểm tra thanh toán. Bạn vui lòng xem lại đơn hàng trước khi tạo đơn mới.';
    case 'PRODUCT_UNAVAILABLE':
      return 'Sản phẩm hiện không khả dụng hoặc đã tạm ngừng phân phối.';
    case 'QUANTITY_UNAVAILABLE':
      return 'Số lượng trong kho không đủ đáp ứng yêu cầu đặt hàng của bạn.';
    case 'AMOUNT_OUT_OF_RANGE':
      return 'Số tiền giao dịch vượt quá giới hạn thanh toán cho phép.';
    case 'MULTI_ITEM_CHECKOUT_UNSUPPORTED':
      return 'Hiện tại mỗi đơn hàng chỉ thanh toán được 1 sản phẩm để hệ thống giao hàng tự động chính xác hơn.';
    case 'CANBOSO_PURCHASE_INPUT_UI_REQUIRED':
      return 'Sản phẩm yêu cầu nhập thông tin kích hoạt (email nhận hàng, thời hạn hoặc danh sách tài khoản). Vui lòng điền đủ thông tin trước khi thanh toán.';
    case 'CANBOSO_PURCHASE_DISABLED':
      return 'Sản phẩm này tạm thời chưa thể đặt mua tự động. Bạn vui lòng thử lại sau hoặc liên hệ hỗ trợ.';
    case 'CANBOSO_RATE_LIMITED':
      return 'Hệ thống đang xử lý nhiều yêu cầu cùng lúc. Bạn vui lòng thử lại sau ít phút.';
    case 'CANBOSO_NOT_CONFIGURED':
      return 'Sản phẩm tạm thời chưa thể đặt mua. Bạn vui lòng liên hệ hỗ trợ để được hướng dẫn.';
    case 'CANBOSO_VARIANT_PRICE_UNVERIFIED':
      return 'Sản phẩm này đang được cập nhật giá. Vui lòng thử lại sau hoặc nhắn cho bộ phận hỗ trợ.';
    case 'DISCOUNT_INVALID':
      return 'Mã giảm giá không hợp lệ hoặc không tồn tại.';
    case 'DISCOUNT_UNAVAILABLE':
      return 'Mã giảm giá hiện chưa có hiệu lực hoặc đã hết hạn sử dụng.';
    case 'DISCOUNT_NOT_APPLICABLE':
      return 'Mã giảm giá không áp dụng cho sản phẩm trong đơn hàng này.';
    case 'DISCOUNT_MIN_ORDER':
      return 'Đơn hàng chưa đạt giá trị tối thiểu để áp dụng mã giảm giá này.';
    case 'DISCOUNT_LIMIT_REACHED':
      return 'Mã giảm giá đã hết lượt sử dụng hoặc vượt quá giới hạn của tài khoản.';
    case 'DISCOUNT_PAYMENT_MINIMUM':
      return 'Số tiền thanh toán sau giảm không đạt mức tối thiểu qua cổng ngân hàng.';
    case 'DISCOUNT_RATE_LIMITED':
      return 'Bạn đang thao tác thử mã quá nhanh. Vui lòng thử lại sau giây lát.';
    case 'DISCOUNTS_UNAVAILABLE':
      return 'Hệ thống mã giảm giá đang tạm thời bảo trì.';
    case 'QUOTE_CHANGED':
      return 'Giá sản phẩm hoặc điều kiện áp dụng đã thay đổi. Vui lòng kiểm tra lại trước khi thanh toán.';
    case 'INVALID_QUOTE':
      return 'Giá tạm tính đã hết hạn. Hệ thống đang cập nhật lại thông tin mới nhất...';
    case 'MULTI_ITEM_DISCOUNT_UNSUPPORTED':
      return 'Mã giảm giá chỉ áp dụng cho đơn hàng một sản phẩm tại một thời điểm.';
    case 'PURCHASE_INPUT_REQUIRED':
    case 'INVALID_PURCHASE_INPUT':
    case 'INVALID_CUSTOMER_EMAIL':
    case 'CUSTOMER_ACCOUNTS_QUANTITY_MISMATCH':
      return 'Vui lòng kiểm tra và điền đủ thông tin kích hoạt hợp lệ.';
    case 'PAYMENT_NOT_FOUND':
      return 'Không tìm thấy phiên thanh toán hoặc phiên không thuộc tài khoản của bạn.';
    case 'WEBSITE_CHECKOUT_UNAVAILABLE':
      return 'Cổng thanh toán trực tuyến đang bảo trì. Bạn có thể liên hệ Telegram để đặt mua.';
    case 'SUPPLIER_BALANCE_INSUFFICIENT':
      return 'Sản phẩm này tạm thời chưa thể thanh toán tự động. Vui lòng liên hệ hỗ trợ để được kiểm tra và hướng dẫn.';
    case 'SUPPLIER_BALANCE_UNAVAILABLE':
      return 'Chưa thể kiểm tra tình trạng đặt hàng lúc này. Vui lòng thử lại sau hoặc liên hệ hỗ trợ.';
    case 'INSUFFICIENT_BALANCE':
      return 'Số dư tài khoản không đủ để thanh toán đơn hàng.';
    case 'WALLET_DISABLED':
      return 'Thanh toán bằng số dư tài khoản hiện chưa được bật.';
    default:
      if (status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
      if (status === 404) return 'Dữ liệu yêu cầu không tồn tại.';
      if (status === 422) return 'Yêu cầu không thể xử lý. Vui lòng kiểm tra lại giỏ hàng.';
      if (status && status >= 500)
        return 'Hệ thống thanh toán đang bận. Vui lòng thử lại sau giây lát.';
      return 'Đã có lỗi xảy ra trong quá trình thanh toán.';
  }
}

/**
 * Format error helper
 */
export function formatCheckoutError(error: unknown): {
  message: string;
  code?: string;
  status?: number;
  supportUrl?: string;
  requestId?: string;
} {
  if (error instanceof CheckoutApiError) {
    return {
      message: error.message,
      code: error.code,
      status: error.status,
      supportUrl: error.supportUrl,
      requestId: error.requestId,
    };
  }
  if (error instanceof Error) {
    return {
      message: error.message,
      code: (error as { code?: string }).code,
      status: (error as { status?: number }).status,
      supportUrl: (error as { supportUrl?: string }).supportUrl,
      requestId: (error as { requestId?: string }).requestId,
    };
  }
  return { message: 'Đã xảy ra lỗi không xác định.' };
}

/**
 * Ánh xạ trạng thái thanh toán sang nhãn, màu sắc và mô tả
 */
export function getPaymentStatusMeta(status?: PaymentStatus | null): {
  label: string;
  description: string;
  badgeClass: string;
  isPending: boolean;
  isPaid: boolean;
  isTerminal: boolean;
} {
  switch (status) {
    case 'CREATE_PENDING':
    case 'PENDING':
      return {
        label: 'Chờ thanh toán',
        description: 'Vui lòng quét mã QR VietQR hoặc chuyển khoản đúng số tiền và nội dung.',
        badgeClass: 'bg-amber-50 text-amber-700 border-amber-200/80',
        isPending: true,
        isPaid: false,
        isTerminal: false,
      };
    case 'CREATE_UNKNOWN':
    case 'CANCEL_PENDING':
      return {
        label: 'Đang kiểm tra thanh toán',
        description:
          'Hệ thống đang kiểm tra giao dịch với ngân hàng. Bạn không cần thanh toán lại trong lúc này.',
        badgeClass: 'bg-blue-50 text-blue-700 border-blue-200/80',
        isPending: true,
        isPaid: false,
        isTerminal: false,
      };
    case 'PAID':
      return {
        label: 'Đã thanh toán',
        description:
          'Giao dịch đã được xác nhận thành công. Đơn hàng đang được hệ thống xử lý giao hàng.',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
        isPending: false,
        isPaid: true,
        isTerminal: true,
      };
    case 'PAYMENT_REVIEW':
      return {
        label: 'Cần hỗ trợ',
        description:
          'Giao dịch đang được kiểm tra. Bạn vui lòng liên hệ Telegram nếu cần hỗ trợ.',
        badgeClass: 'bg-purple-50 text-purple-700 border-purple-200/80',
        isPending: false,
        isPaid: false,
        isTerminal: true,
      };
    case 'EXPIRED':
      return {
        label: 'Hết hạn thanh toán',
        description:
          'Mã QR thanh toán đã hết hạn (sau 15 phút). Vui lòng tạo đơn mới để thanh toán.',
        badgeClass: 'bg-slate-100 text-slate-500 border-slate-200',
        isPending: false,
        isPaid: false,
        isTerminal: true,
      };
    case 'CANCELED':
      return {
        label: 'Đã hủy',
        description: 'Yêu cầu thanh toán này đã được hủy bỏ.',
        badgeClass: 'bg-slate-100 text-slate-500 border-slate-200',
        isPending: false,
        isPaid: false,
        isTerminal: true,
      };
    case 'FAILED':
    default:
      return {
        label: 'Thanh toán thất bại',
        description:
          'Giao dịch không thành công. Vui lòng thử lại hoặc chọn hình thức hỗ trợ qua Telegram.',
        badgeClass: 'bg-red-50 text-red-700 border-red-200/80',
        isPending: false,
        isPaid: false,
        isTerminal: true,
      };
  }
}
