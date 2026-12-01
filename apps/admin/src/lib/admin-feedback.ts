import {
  AdminApiError,
  AdminAuthRequiredError,
  AdminConflictError,
  AdminSupplierConsentMissingError,
  AdminBackendUnavailableError,
} from './admin-errors';
import { catalogPublishReasonCodes } from './catalog-publish-message';

export type FeedbackKind = 'success' | 'error' | 'info' | 'warning';
export type AdminActionKey =
  | 'login'
  | 'logout'
  | 'session'
  | 'productSave'
  | 'productPublish'
  | 'catalogSync'
  | 'settingsSave'
  | 'botContentSave'
  | 'botCommandsSync'
  | 'botContentReset'
  | 'stockCheck'
  | 'supplierSales'
  | 'manualReview'
  | 'retryDelivery'
  | 'resolutionReview'
  | 'resolutionReconcile'
  | 'resolutionPendingConfirmation'
  | 'resolutionRefunded'
  | 'resolutionRejected'
  | 'clipboard'
  | 'generic';

export interface NormalizedAdminError {
  code: string;
  statusCode: number;
  requestId?: string;
  reasonCodes: string[];
  message: string;
  retryable: boolean;
  uncertain: boolean;
  retryAfterSeconds?: number;
}

const reasonText: Record<string, string> = {
  TITLE_APPROVAL_REQUIRED: 'Hãy mở phần chỉnh sửa và lưu tên hiển thị để duyệt sản phẩm cho khách.',
  PRICE_REQUIRED: 'Sản phẩm chưa có giá bán.',
  COST_UNKNOWN: 'Chưa xác định được giá vốn.',
  MARGIN_BELOW_MINIMUM: 'Giá bán chưa đạt biên lợi nhuận tối thiểu.',
  COST_INCREASE_REVIEW_REQUIRED: 'Giá vốn đã thay đổi, cần kiểm tra lại giá bán.',
  SUPPLIER_DATA_STALE: 'Dữ liệu nhà cung cấp đã cũ, hãy đồng bộ lại.',
  SUPPLIER_UNAVAILABLE: 'Nhà cung cấp hiện không sẵn sàng.',
  STOCK_UNKNOWN: 'Chưa xác định được tồn kho.',
  OUT_OF_STOCK: 'Sản phẩm hiện đã hết hàng.',
};

export function normalizeApiError(
  error: unknown,
  statusCode?: number,
  requestId?: string,
): NormalizedAdminError {
  if (error instanceof AdminApiError) {
    return {
      code: error.sourceCode || error.code,
      statusCode: error.statusCode,
      requestId: error.requestId,
      reasonCodes: catalogPublishReasonCodes(error.reasonCodes),
      message: '',
      retryable: error.statusCode === 0 || error.statusCode >= 500 || error.statusCode === 429,
      uncertain: error.statusCode === 0 || error.statusCode >= 500,
      retryAfterSeconds: error.retryAfterSeconds,
    };
  }
  const object = error && typeof error === 'object' ? (error as Record<string, unknown>) : {};
  const domain =
    object.error && typeof object.error === 'object'
      ? (object.error as Record<string, unknown>)
      : object;
  const details =
    domain.details && typeof domain.details === 'object'
      ? (domain.details as Record<string, unknown>)
      : {};
  const timeout = object.name === 'TimeoutError';
  const network = statusCode === 0 || error instanceof TypeError || timeout;
  const status = statusCode ?? (typeof object.statusCode === 'number' ? object.statusCode : 0);
  const code =
    typeof domain.code === 'string'
      ? domain.code
      : typeof object.error === 'string'
        ? object.error
        : timeout
          ? 'TIMEOUT'
          : network
            ? 'NETWORK_ERROR'
            : object.name === 'AbortError'
              ? 'ABORTED'
              : 'UNKNOWN_ERROR';
  return {
    code,
    statusCode: status,
    requestId: typeof object.requestId === 'string' ? object.requestId : requestId,
    reasonCodes: catalogPublishReasonCodes(domain.reasonCodes ?? details.reasonCodes),
    message: '',
    retryable: network || status >= 500 || status === 429,
    uncertain: network || status >= 500,
    retryAfterSeconds:
      typeof domain.retryAfterSeconds === 'number' && Number.isFinite(domain.retryAfterSeconds)
        ? Math.max(0, Math.min(86400, Math.ceil(domain.retryAfterSeconds))) : undefined,
  };
}

/** Keep diagnostic codes/correlation on the error; UI text comes only from the allowlist. */
export function errorFromResponse(
  body: unknown,
  statusCode: number,
  requestId?: string,
): AdminApiError {
  const normalized = normalizeApiError(body, statusCode, requestId);
  const { code, reasonCodes } = normalized;
  const message = friendlyError(normalized);
  let error: AdminApiError;
  if (statusCode === 401 && !['INVALID_CREDENTIALS', 'ADMIN_ACCESS_DENIED'].includes(code))
    error = new AdminAuthRequiredError(normalized.requestId);
  else if (statusCode === 409) error = new AdminConflictError(code, message, normalized.requestId);
  else if (code === 'SUPPLIER_CONFIG_OR_CONSENT_MISSING')
    error = new AdminSupplierConsentMissingError(normalized.requestId);
  else if (
    statusCode === 0 ||
    [
      'BACKEND_UNAVAILABLE',
      'ADMIN_GATEWAY_ERROR',
      'ADMIN_NETWORK_ERROR',
      'ADMIN_DATA_UNAVAILABLE',
      'ADMIN_READ_FAILED',
    ].includes(code)
  )
    error = new AdminBackendUnavailableError(message);
  else
    error = new AdminApiError(
      message,
      statusCode >= 200 && statusCode < 300 ? 422 : statusCode,
      code,
      normalized.requestId,
      reasonCodes,
    );
  if (!(error instanceof AdminBackendUnavailableError)) error.code = code;
  error.sourceCode = code;
  error.statusCode = statusCode >= 200 && statusCode < 300 ? 422 : statusCode;
  error.reasonCodes = reasonCodes;
  error.retryAfterSeconds = normalized.retryAfterSeconds;
  error.requestId = normalized.requestId;
  return error;
}

export function friendlyError(error: unknown, action: AdminActionKey = 'generic'): string {
  const e = normalizeApiError(error);
  if (action === 'clipboard')
    return 'Không thể sao chép. Hãy kiểm tra quyền truy cập bảng nhớ tạm và thử lại.';
  if (e.code === 'PUBLISH_VALIDATION_FAILED' && e.reasonCodes.length)
    return `Chưa thể bật bán sản phẩm. ${e.reasonCodes
      .map((r) => reasonText[r])
      .filter(Boolean)
      .join(' ')}`;
  if (e.code === 'PUBLISH_VALIDATION_FAILED')
    return 'Chưa thể bật bán sản phẩm. Kiểm tra giá bán và các trường được đánh dấu.';
  if (e.code === 'INVALID_CREDENTIALS' || e.code === 'ADMIN_ACCESS_DENIED')
    return 'Thông tin đăng nhập không chính xác hoặc tài khoản chưa được cấp quyền.';
  if (e.code === 'ADMIN_AUTH_REQUIRED' || e.code === 'UNAUTHORIZED' || e.statusCode === 401)
    return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để tiếp tục.';
  if (
    e.code === 'FORBIDDEN' ||
    e.code === 'ADMIN_OWNER_REQUIRED' ||
    e.code === 'OWNER_REQUIRED' ||
    e.statusCode === 403
  )
    return 'Chỉ Chủ cửa hàng mới có quyền thực hiện thao tác này.';
  if (e.code === 'DELIVERY_RETRY_UNSAFE')
    return 'Chưa đủ điều kiện an toàn để thử giao lại cho đơn hàng này.';
  if (e.code === 'MANUAL_REVIEW_UNAVAILABLE')
    return 'Đơn hàng không ở trạng thái cần chuyển sang xử lý đối soát.';
  if (e.code === 'STALE_PRODUCT_VERSION')
    return 'Dữ liệu sản phẩm đã thay đổi. Hãy tải lại trước khi lưu.';
  if (e.code === 'SYNC_ALREADY_RUNNING')
    return 'Đang có một tiến trình đồng bộ khác. Hãy chờ tiến trình hoàn tất.';
  if (e.code === 'SUPPLIER_CONFIG_OR_CONSENT_MISSING')
    return 'Chưa thiết lập kết nối với nhà cung cấp.';
  if (e.code === 'SYNC_COOLDOWN')
    return 'Nguồn hàng vừa được đồng bộ. Hãy chờ hết thời gian giới hạn rồi thử lại.';
  if (e.code === 'SUPPLIER_SYNC_INVALID_RESPONSE')
    return 'Phản hồi đồng bộ không khớp với nguồn hàng đã chọn.';
  if (e.code === 'PRODUCT_SUPPLIER_MISSING')
    return 'Sản phẩm chưa xác định nguồn hàng. Hãy tải lại dữ liệu trước khi kiểm tra tồn kho.';
  if (e.code === 'PRODUCT_SUPPLIER_ID_MISSING')
    return 'Sản phẩm chưa có mã định danh từ nguồn hàng.';
  if (e.code === 'SUPPLIER_REGISTRY_EMPTY')
    return 'Chưa có nguồn hàng để đồng bộ.';
  if (
    e.code === 'SUPPLIER_SNAPSHOT_NOT_AVAILABLE' ||
    ((action === 'catalogSync' || action === 'stockCheck') &&
      [
        'CANBOSO_SNAPSHOT_NOT_AVAILABLE',
        'VUAVIA_SNAPSHOT_NOT_AVAILABLE',
        'NGHIENAI_SNAPSHOT_NOT_AVAILABLE',
      ].includes(e.code))
  )
    return 'Chưa có dữ liệu danh mục mới từ nguồn hàng. Hãy kiểm tra trạng thái đồng bộ rồi thử lại.';
  if (e.code === 'CANBOSO_NOT_CONFIGURED')
    return 'Chưa cấu hình kết nối CanBoSo trên máy chủ.';
  if (e.code === 'CANBOSO_SNAPSHOT_NOT_AVAILABLE')
    return 'CanBoSo chưa có dữ liệu số dư. Hãy thực hiện kiểm tra lại.';
  if (e.code === 'CANBOSO_REFRESH_COOLDOWN' || e.code === 'CANBOSO_RATE_LIMITED')
    return 'CanBoSo đang giới hạn lượt kiểm tra. Hãy chờ một lát rồi thử lại.';
  if (e.code === 'CANBOSO_AUTH_FAILED' || e.code === 'CANBOSO_FORBIDDEN')
    return 'CanBoSo từ chối kết nối. Kiểm tra khóa kết nối và quyền truy cập trên máy chủ.';
  if (e.code === 'CANBOSO_SNAPSHOT_INVALID')
    return 'Dữ liệu trả về từ CanBoSo không đúng định dạng.';
  if (e.code === 'CANBOSO_PURCHASE_RUNTIME_DISABLED')
    return 'Chế độ mua hàng CanBoSo chưa được bật trên máy chủ.';
  if (e.code === 'CANBOSO_BALANCE_NOT_READY')
    return 'Số dư CanBoSo chưa sẵn sàng; hệ thống chưa bật bán.';
  if (e.code === 'CANBOSO_NO_ELIGIBLE_OFFERS')
    return 'Chưa có gói hàng CanBoSo đủ điều kiện để bật bán.';
  if (e.code === 'SUMISTORE_PURCHASE_RUNTIME_DISABLED')
    return 'Chế độ mua hàng PhoStore chưa được bật trên máy chủ.';
  if (e.code === 'SUMISTORE_BALANCE_NOT_READY' || e.code === 'SUMISTORE_NO_ELIGIBLE_OFFERS')
    return 'PhoStore chưa có dữ liệu đủ điều kiện để bật bán.';
  if (e.code === 'SUPPLIER_SALES_CONTROL_UNAVAILABLE')
    return 'Không thể kiểm tra trạng thái bật/tắt nguồn hàng trên máy chủ.';
  if (e.code === 'VUAVIA_PURCHASE_RUNTIME_DISABLED')
    return 'Chưa bật thanh toán và nhập hàng thật trên máy chủ. Hãy áp dụng cấu hình rồi thử lại.';
  if (e.code === 'VUAVIA_APPROVAL_REQUIRED' || e.code === 'VUAVIA_INVALID_APPROVAL')
    return 'Chủ cửa hàng cần xác nhận đơn vị VND và phê duyệt mua thật trước khi bật Vuavia.';
  if (e.code === 'VUAVIA_NOT_CONFIGURED') return 'Chưa cấu hình kết nối Vuavia trên máy chủ.';
  if (e.code === 'VUAVIA_WORKER_NOT_READY') return 'Hệ thống nhập hàng tự động chưa sẵn sàng. Hãy kiểm tra dịch vụ rồi thử lại.';
  if (e.code === 'VUAVIA_BALANCE_NOT_READY') return 'Ví Vuavia cần có số dư VND nguyên lớn hơn 0 trước khi bật bán.';
  if (e.code === 'VUAVIA_NO_ELIGIBLE_OFFERS') return 'Chưa có sản phẩm Vuavia đủ điều kiện về giá, tồn kho và kiểu giao hàng.';
  if (e.code === 'VUAVIA_SNAPSHOT_NOT_READY' || e.code === 'VUAVIA_REFRESH_COOLDOWN' || e.code === 'VUAVIA_REFRESH_IN_PROGRESS')
    return 'Dữ liệu Vuavia đang cập nhật hoặc chưa đủ mới. Chờ khoảng một phút rồi thử lại.';
  if (e.code === 'NGHIENAI_PURCHASE_RUNTIME_DISABLED')
    return 'Chế độ mua hàng NghienAI chưa được bật trên máy chủ.';
  if (e.code === 'NGHIENAI_NOT_CONFIGURED')
    return 'Chưa cấu hình kết nối NghienAI trên máy chủ.';
  if (e.code === 'NGHIENAI_SNAPSHOT_NOT_AVAILABLE')
    return 'NghienAI chưa có dữ liệu số dư. Hãy thực hiện kiểm tra lại.';
  if (e.code === 'NGHIENAI_BALANCE_NOT_READY')
    return 'Ví NghienAI cần có số dư VND nguyên lớn hơn 0 trước khi bật bán.';
  if (e.code === 'NGHIENAI_NO_ELIGIBLE_OFFERS')
    return 'Chưa có sản phẩm NghienAI đủ điều kiện về giá và tồn kho để bật bán.';
  if (e.code === 'NGHIENAI_AUTH_FAILED' || e.code === 'NGHIENAI_FORBIDDEN')
    return 'NghienAI từ chối kết nối. Kiểm tra khóa API và quyền truy cập trên máy chủ.';
  if (
    e.code === 'NGHIENAI_SNAPSHOT_NOT_READY' ||
    e.code === 'NGHIENAI_REFRESH_COOLDOWN' ||
    e.code === 'NGHIENAI_REFRESH_IN_PROGRESS' ||
    e.code === 'NGHIENAI_RATE_LIMITED'
  )
    return 'Dữ liệu NghienAI đang cập nhật hoặc chưa đủ mới. Chờ khoảng một phút rồi thử lại.';
  if (e.code === 'SUPPLIER_UNAUTHORIZED' || e.code === 'SUPPLIER_HTTP_403')
    return 'Nhà cung cấp từ chối truy cập. Hãy kiểm tra cấu hình kết nối và thử lại.';
  if (e.code === 'WALLET_REFRESH_RATE_LIMITED')
    return 'Số dư vừa được kiểm tra. Vui lòng chờ 10 giây rồi thử lại.';
  if (e.code === 'SUPPLIER_HTTP_429' || e.code === 'SUPPLIER_CIRCUIT_OPEN')
    return 'Nhà cung cấp đang giới hạn truy cập. Vui lòng thử lại sau ít phút.';
  if (e.code === 'SUPPLIER_INVALID_SCHEMA' || e.code === 'SUPPLIER_INVALID_JSON')
    return 'Phản hồi số dư từ nhà cung cấp chưa hợp lệ. Vui lòng thử lại sau.';
  if (
    [
      'SUPPLIER_TIMEOUT',
      'SUPPLIER_NETWORK_ERROR',
      'SUPPLIER_ABORTED',
      'SUPPLIER_BALANCE_REFRESH_FAILED',
      'SUPPLIER_RESPONSE_TOO_LARGE',
      'SYNC_ABORTED',
    ].includes(e.code) ||
    /^SUPPLIER_HTTP_5\d\d$/.test(e.code)
  )
    return 'Chưa thể cập nhật số dư từ nhà cung cấp. Vui lòng thử lại sau.';
  if (e.code === 'AUTH_PROVIDER_MALFORMED_RESPONSE')
    return 'Tạm thời không thể xác minh đăng nhập. Hãy thử lại sau ít phút; nếu vẫn lỗi, liên hệ người quản trị.';
  if (
    e.code === 'AUTH_PROVIDER_UNAVAILABLE' ||
    e.code === 'AUTH_PROVIDER_UNCONFIGURED' ||
    e.code === 'AUTH_DATABASE_UNAVAILABLE' ||
    e.code === 'BACKEND_MEMBERSHIP_CHECK_FAILED'
  )
    return 'Tạm thời không thể xác minh quyền quản trị. Hãy thử lại sau ít phút.';
  if (e.code === 'payment_processing_disabled' || e.code === 'PAYMENT_RUNTIME_DISABLED')
    return 'Thanh toán hiện chưa sẵn sàng. Kiểm tra cấu hình trước khi thử lại.';
  if (e.code === 'INVALID_QUERY')
    return 'Không thể tải kết quả theo bộ lọc này. Hãy kiểm tra điều kiện lọc.';
  if (e.code === 'BOT_CONTENT_REVISION_CONFLICT')
    return 'Nội dung Bot đã có thay đổi mới từ phiên khác. Hãy tải lại để xem bản cập nhật.';
  if (e.code === 'BOT_CONTENT_UNSAFE_TEXT')
    return 'Văn bản chứa ký tự không an toàn (không dùng thẻ HTML <>, ký tự điều khiển hoặc xuống dòng trong mô tả lệnh).';
  if (e.code === 'BOT_CONTENT_INVALID_VARIABLE')
    return 'Biến thay thế không hợp lệ. Chỉ sử dụng biến được hỗ trợ (ví dụ {storeName}).';
  if (e.code === 'BOT_CONTENT_INVALID_FIELD')
    return 'Trường nội dung không hợp lệ hoặc vượt quá độ dài cho phép.';
  if (e.code === 'TELEGRAM_SYNC_FAILED')
    return 'Đồng bộ lệnh lên Telegram thất bại. Kiểm tra kết nối Telegram Bot và thử lại.';
  if (e.code === 'REFUND_NOT_VERIFIED')
    return 'Chưa thể xác minh hoàn tiền tự động do hệ thống chưa cấu hình kênh ngân hàng tin cậy.';
  if (e.code === 'REFUND_VERIFICATION_FAILED')
    return 'Xác minh hoàn tiền với đối tác ngân hàng thất bại.';
  if (e.code === 'REVISION_CONFLICT')
    return 'Trạng thái đơn đã thay đổi. Tải lại để tiếp tục.';
  if (e.code === 'REFUND_TRANSITION_CONFLICT')
    return 'Trạng thái đơn hàng không hợp lệ cho thao tác xử lý hoàn tiền này.';
  if (e.code === 'REFUND_EVIDENCE_REQUIRED')
    return 'Cần nhập đầy đủ mã giao dịch và mã xác thực tệp chứng từ.';
  if (e.code === 'REFUND_MANUAL_EVIDENCE_REQUIRED')
    return 'Cần nhập đúng số tiền, phương thức, thời điểm, chứng từ, ghi chú và xác nhận đã chuyển tiền.';
  if (e.code === 'REFUND_REASON_REQUIRED')
    return 'Cần nhập lý do xử lý hoàn tiền cụ thể.';
  if (e.code === 'REFUND_SUPPLIER_UNCERTAIN')
    return 'Nhà cung cấp hoặc quyền sở hữu hàng chưa được đối soát. Hãy ghi nhận kết quả đối soát trước khi hoàn tiền.';
  if (e.code === 'REFUND_PROVIDER_UNVERIFIED')
    return 'Chưa có kênh xác minh độc lập từ ngân hàng/đối tác; chưa thể chốt đã hoàn tiền.';
  if (e.code === 'REFUND_REFERENCE_ALREADY_USED')
    return 'Mã tham chiếu này đã được dùng cho một yêu cầu khác.';
  if (e.code === 'REFUND_EVIDENCE_IMMUTABLE')
    return 'Chứng từ đã lưu không thể thay đổi. Cần dùng đúng mã giao dịch và mã xác thực của yêu cầu đang chờ xác minh.';
  if (e.code === 'EVIDENCE_PAIR_REQUIRED')
    return 'Cần nhập đủ cả mã giao dịch và mã xác thực tệp chứng từ.';
  if (e.code === 'REFUND_NOT_ELIGIBLE') return 'Đơn hàng không đủ điều kiện xử lý hoàn tiền.';
  if (e.code === 'REFUND_OUTCOME_UNCERTAIN')
    return 'Kết quả mua nguồn hoặc giao hàng chưa xác định, chưa thể thực hiện hoàn tiền.';
  if (e.code === 'REFUND_DELIVERY_CONFLICT')
    return 'Đang có tiến trình giao hàng hoặc mua hàng đang xử lý, không thể hoàn tiền lúc này.';
  if (e.code === 'PAYMENT_CAPTURE_NOT_VERIFIED')
    return 'Khoản thanh toán thực nhận chưa khớp với yêu cầu hoàn tiền.';
  if (e.code === 'REFUND_REQUEST_NOT_FOUND' || e.code === 'ORDER_NOT_FOUND')
    return 'Không tìm thấy thông tin đơn hàng hoặc yêu cầu hoàn tiền.';
  if (e.code === 'OWNER_REQUIRED' || e.code === 'ADMIN_OWNER_REQUIRED')
    return 'Chỉ Chủ cửa hàng mới có quyền thực hiện thao tác này.';
  if (e.statusCode === 400) return 'Thông tin chưa hợp lệ. Hãy kiểm tra các trường đã nhập.';
  if (e.code === 'SYNC_FAILED')
    return 'Chưa thể đồng bộ danh mục. Kiểm tra kết nối nhà cung cấp trước khi thử lại.';
  if (e.code === 'SYNC_TIMEOUT' || e.code === 'SYNC_TRACKING_STOPPED')
    return 'Chưa xác định kết quả đồng bộ. Hãy tải lại trạng thái trước khi bắt đầu tiến trình mới.';
  if (e.statusCode === 409)
    return action === 'catalogSync'
      ? 'Đồng bộ đang được xử lý hoặc đã thay đổi. Hãy kiểm tra trạng thái hiện tại.'
      : 'Dữ liệu đã thay đổi. Hãy tải lại trạng thái trước khi thử tiếp.';
  if (e.statusCode === 422) return 'Thông tin chưa hợp lệ. Kiểm tra các trường được đánh dấu.';
  if (e.statusCode === 429) return 'Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.';
  if (e.code === 'NETWORK_ERROR' || e.code === 'TIMEOUT' || (e.uncertain && e.statusCode === 0))
    return 'Không thể kết nối đến máy chủ. Hãy kiểm tra trạng thái hiện tại và kết nối trước khi thử lại.';
  if (e.statusCode >= 500 || e.code === 'BACKEND_UNAVAILABLE')
    return 'Hệ thống đang gặp sự cố. Hãy kiểm tra trạng thái hiện tại và thử lại sau ít phút.';
  return action === 'login'
    ? 'Chưa thể đăng nhập. Vui lòng thử lại sau.'
    : 'Thao tác chưa hoàn tất. Vui lòng kiểm tra lại và thử lần nữa.';
}

export function actionSuccess(
  action: AdminActionKey,
  context?: string,
): { title: string; description?: string } {
  if (action === 'login') return { title: 'Đăng nhập thành công' };
  if (action === 'logout') return { title: 'Đã đăng xuất' };
  if (action === 'productPublish')
    return {
      title: context === 'disabled' ? 'Đã ngừng bán sản phẩm' : 'Đã bật bán sản phẩm',
      description:
        context === 'disabled'
          ? 'Sản phẩm đã được tạm ẩn khỏi kênh bán.'
          : 'Sản phẩm có thể hiển thị tại các kênh bán khi đủ điều kiện.',
    };
  if (action === 'productSave') return { title: 'Đã lưu sản phẩm', description: context };
  if (action === 'catalogSync') return { title: 'Đồng bộ danh mục hoàn tất', description: context };
  if (action === 'settingsSave') return { title: 'Đã lưu cấu hình' };
  if (action === 'supplierSales') return { title: 'Đã cập nhật trạng thái nguồn hàng' };
  if (action === 'botContentSave') return { title: 'Đã lưu nội dung Bot', description: context };
  if (action === 'botCommandsSync')
    return { title: 'Đã đồng bộ lệnh Telegram', description: context };
  if (action === 'botContentReset') return { title: 'Đã khôi phục mặc định', description: context };
  if (action === 'stockCheck')
    return { title: 'Đã gửi yêu cầu kiểm tra nguồn hàng', description: context };
  if (action === 'manualReview')
    return { title: 'Đã chuyển đơn hàng sang danh sách đối soát', description: context };
  if (action === 'retryDelivery')
    return { title: 'Đã đưa vào danh sách thử giao lại cho khách', description: context };
  if (action === 'resolutionReview')
    return { title: 'Đã tiếp nhận xem xét yêu cầu hoàn tiền', description: context };
  if (action === 'resolutionReconcile')
    return {
      title: 'Đã ghi nhận kết quả đối soát nguồn',
      description: 'Đã lên lịch gửi thông báo cập nhật trạng thái cho khách qua Telegram.',
    };
  if (action === 'resolutionPendingConfirmation')
    return {
      title: 'Đã ghi nhận chứng từ hoàn tiền',
      description: context || 'Chờ xác nhận từ đối tác',
    };
  if (action === 'resolutionRefunded')
    return { title: 'Đã xác minh và ghi nhận hoàn tiền thành công', description: context };
  if (action === 'resolutionRejected')
    return { title: 'Đã từ chối yêu cầu hoàn tiền', description: context };
  if (action === 'clipboard') return { title: 'Đã sao chép' };
  return { title: context || 'Đã hoàn tất thao tác' };
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
