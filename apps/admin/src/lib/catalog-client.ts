import type {
  PublicCatalogAvailability,
  PublicCatalogCategory,
  PublicCatalogProduct,
  PublicCatalogProductPage,
  PublicCatalogHome,
} from '@sumistore/contracts';

export type {
  PublicCatalogAvailability,
  PublicCatalogCategory,
  PublicCatalogProduct,
  PublicCatalogProductPage,
  PublicCatalogHome,
};

export type CatalogSortOption = 'newest' | 'price_asc' | 'price_desc';

export interface CatalogProductFilters {
  q?: string;
  category?: string;
  availability?: PublicCatalogAvailability;
  page?: number;
  limit?: number;
  sort?: CatalogSortOption;
}

export class CatalogClientError extends Error {
  code: string;
  statusCode: number;

  constructor(code: string, message: string, statusCode = 500) {
    super(message);
    this.name = 'CatalogClientError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

async function requestCatalog<T>(
  endpoint: string,
  signal?: AbortSignal,
  forceRefresh = false,
): Promise<T> {
  const res = await fetch(endpoint, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      ...(forceRefresh ? { 'Cache-Control': 'no-cache' } : {}),
    },
    signal,
    cache: 'no-store',
  });

  let payload: Record<string, unknown> = {};
  const contentType = res.headers.get('content-type') || '';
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
    const message = getFriendlyCatalogErrorMessage(code, res.status);
    throw new CatalogClientError(code, message, res.status);
  }

  if (payload && 'data' in payload) {
    return payload.data as T;
  }

  return payload as T;
}

function getFriendlyCatalogErrorMessage(code: string, status: number): string {
  switch (code) {
    case 'CATALOG_PRODUCT_NOT_FOUND':
    case 'PRODUCT_NOT_FOUND':
      return 'Không tìm thấy sản phẩm yêu cầu hoặc sản phẩm đã ngừng kinh doanh.';
    case 'INVALID_QUERY':
      return 'Tham số tìm kiếm hoặc lọc sản phẩm không hợp lệ.';
    case 'CATALOG_RATE_LIMITED':
      return 'Có quá nhiều yêu cầu tải danh mục. Vui lòng thử lại sau.';
    case 'CATALOG_API_UNAVAILABLE':
    case 'CATALOG_INTERNAL_ERROR':
    case 'CATALOG_RATE_LIMIT_UNAVAILABLE':
      return 'Hệ thống danh mục sản phẩm đang bảo trì. Vui lòng thử lại sau giây lát.';
    default:
      if (status === 404) return 'Sản phẩm không tồn tại hoặc đã được ẩn.';
      if (status >= 500) return 'Máy chủ đang bảo trì. Vui lòng thử lại sau.';
      return 'Đã có lỗi xảy ra khi tải dữ liệu sản phẩm.';
  }
}

/**
 * Lấy dữ liệu trang chủ: danh mục hoạt động & sản phẩm nổi bật
 */
export async function fetchCatalogHome(signal?: AbortSignal): Promise<PublicCatalogHome> {
  return requestCatalog<PublicCatalogHome>('/api/catalog/home', signal);
}

/**
 * Lấy danh sách toàn bộ danh mục sản phẩm công khai
 */
export async function fetchCatalogCategories(
  signal?: AbortSignal,
): Promise<PublicCatalogCategory[]> {
  return requestCatalog<PublicCatalogCategory[]>('/api/catalog/categories', signal);
}

/**
 * Tìm kiếm, lọc và phân trang danh sách sản phẩm
 */
export async function fetchCatalogProducts(
  filters: CatalogProductFilters = {},
  signal?: AbortSignal,
  forceRefresh = false,
): Promise<PublicCatalogProductPage> {
  const params = new URLSearchParams();
  if (filters.q?.trim()) params.set('q', filters.q.trim());
  if (filters.category) params.set('category', filters.category);
  if (filters.availability) params.set('availability', filters.availability);
  if (filters.sort) params.set('sort', filters.sort);
  if (filters.page) params.set('page', String(filters.page));
  if (filters.limit) params.set('limit', String(filters.limit));

  const qs = params.toString();
  const endpoint = `/api/catalog/products${qs ? `?${qs}` : ''}`;
  return requestCatalog<PublicCatalogProductPage>(endpoint, signal, forceRefresh);
}

/** Preserve literal searches such as ALL, and encode delimiters unambiguously. */
export function catalogQueryKey(filters: CatalogProductFilters = {}): string {
  return JSON.stringify([
    'public-catalog',
    filters.q?.trim() || '',
    filters.category || '',
    filters.availability || '',
    filters.sort || 'newest',
    filters.page || 1,
    filters.limit || 24,
  ]);
}

/**
 * Lấy chi tiết sản phẩm theo slug (định dạng `product-{uuid}`)
 */
export async function fetchCatalogProductDetail(
  slug: string,
  signal?: AbortSignal,
): Promise<PublicCatalogProduct> {
  return requestCatalog<PublicCatalogProduct>(
    `/api/catalog/products/${encodeURIComponent(slug)}`,
    signal,
  );
}

/**
 * Định dạng giá tiền VND chuẩn Việt Nam
 */
export function formatVnd(amount: number): string {
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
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
 * Ánh xạ trạng thái tồn kho sang nhãn tiếng Việt và màu sắc huy hiệu
 */
export function getAvailabilityMeta(availability: PublicCatalogAvailability): {
  label: string;
  badgeClass: string;
  dotClass: string;
  inStock: boolean;
} {
  switch (availability) {
    case 'AVAILABLE':
      return {
        label: 'Còn hàng',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
        dotClass: 'bg-emerald-500',
        inStock: true,
      };
    case 'OUT_OF_STOCK':
      return {
        label: 'Tạm hết hàng',
        badgeClass: 'bg-slate-100 text-slate-500 border-slate-200',
        dotClass: 'bg-slate-400',
        inStock: false,
      };
    case 'UNKNOWN':
    default:
      return {
        label: 'Kiểm tra khi đặt',
        badgeClass: 'bg-amber-50 text-amber-700 border-amber-200/80',
        dotClass: 'bg-amber-500',
        inStock: false,
      };
  }
}
