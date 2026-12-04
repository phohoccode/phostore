import type { NormalizedAdminError } from './admin-feedback';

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

export const PUBLISH_REASON_TEXT: Record<string, string> = {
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

const SNAPSHOT_UNAVAILABLE_CODES = new Set([
  'CANBOSO_SNAPSHOT_NOT_AVAILABLE',
  'VUAVIA_SNAPSHOT_NOT_AVAILABLE',
  'NGHIENAI_SNAPSHOT_NOT_AVAILABLE',
  'LEHAI_SNAPSHOT_NOT_AVAILABLE',
]);

const SUPPLIER_TRANSIENT_CODES = new Set([
  'SUPPLIER_TIMEOUT',
  'SUPPLIER_NETWORK_ERROR',
  'SUPPLIER_ABORTED',
  'SUPPLIER_BALANCE_REFRESH_FAILED',
  'SUPPLIER_RESPONSE_TOO_LARGE',
  'SYNC_ABORTED',
]);

const PRIMARY_ERROR_CODE_MESSAGES: Record<string, string> = {
  DELIVERY_RETRY_UNSAFE: 'Chưa đủ điều kiện an toàn để thử giao lại cho đơn hàng này.',
  MANUAL_REVIEW_UNAVAILABLE: 'Đơn hàng không ở trạng thái cần chuyển sang xử lý đối soát.',
  STALE_PRODUCT_VERSION: 'Dữ liệu sản phẩm đã thay đổi. Hãy tải lại trước khi lưu.',
  SYNC_ALREADY_RUNNING: 'Đang có một tiến trình đồng bộ khác. Hãy chờ tiến trình hoàn tất.',
  SUPPLIER_CONFIG_OR_CONSENT_MISSING: 'Chưa thiết lập kết nối với nhà cung cấp.',
  SYNC_COOLDOWN: 'Nguồn hàng vừa được đồng bộ. Hãy chờ hết thời gian giới hạn rồi thử lại.',
  SUPPLIER_SYNC_INVALID_RESPONSE: 'Phản hồi đồng bộ không khớp với nguồn hàng đã chọn.',
  PRODUCT_SUPPLIER_MISSING:
    'Sản phẩm chưa xác định nguồn hàng. Hãy tải lại dữ liệu trước khi kiểm tra tồn kho.',
  PRODUCT_SUPPLIER_ID_MISSING: 'Sản phẩm chưa có mã định danh từ nguồn hàng.',
  SUPPLIER_REGISTRY_EMPTY: 'Chưa có nguồn hàng để đồng bộ.',
  SUPPLIER_SNAPSHOT_NOT_AVAILABLE:
    'Chưa có dữ liệu danh mục mới từ nguồn hàng. Hãy kiểm tra trạng thái đồng bộ rồi thử lại.',
  CANBOSO_NOT_CONFIGURED: 'Chưa cấu hình kết nối CanBoSo trên máy chủ.',
  CANBOSO_SNAPSHOT_NOT_AVAILABLE:
    'CanBoSo chưa có dữ liệu số dư. Hãy thực hiện kiểm tra lại.',
  CANBOSO_REFRESH_COOLDOWN:
    'CanBoSo đang giới hạn lượt kiểm tra. Hãy chờ một lát rồi thử lại.',
  CANBOSO_RATE_LIMITED: 'CanBoSo đang giới hạn lượt kiểm tra. Hãy chờ một lát rồi thử lại.',
  CANBOSO_AUTH_FAILED:
    'CanBoSo từ chối kết nối. Kiểm tra khóa kết nối và quyền truy cập trên máy chủ.',
  CANBOSO_FORBIDDEN:
    'CanBoSo từ chối kết nối. Kiểm tra khóa kết nối và quyền truy cập trên máy chủ.',
  CANBOSO_SNAPSHOT_INVALID: 'Dữ liệu trả về từ CanBoSo không đúng định dạng.',
  CANBOSO_PURCHASE_RUNTIME_DISABLED: 'Chế độ mua hàng CanBoSo chưa được bật trên máy chủ.',
  CANBOSO_BALANCE_NOT_READY: 'Số dư CanBoSo chưa sẵn sàng; hệ thống chưa bật bán.',
  CANBOSO_NO_ELIGIBLE_OFFERS: 'Chưa có gói hàng CanBoSo đủ điều kiện để bật bán.',
  SUMISTORE_PURCHASE_RUNTIME_DISABLED: 'Chế độ mua hàng PhoStore chưa được bật trên máy chủ.',
  SUMISTORE_BALANCE_NOT_READY: 'PhoStore chưa có dữ liệu đủ điều kiện để bật bán.',
  SUMISTORE_NO_ELIGIBLE_OFFERS: 'PhoStore chưa có dữ liệu đủ điều kiện để bật bán.',
  SUPPLIER_SALES_CONTROL_UNAVAILABLE:
    'Không thể kiểm tra trạng thái bật/tắt nguồn hàng trên máy chủ.',
  VUAVIA_PURCHASE_RUNTIME_DISABLED:
    'Chưa bật thanh toán và nhập hàng thật trên máy chủ. Hãy áp dụng cấu hình rồi thử lại.',
  VUAVIA_APPROVAL_REQUIRED:
    'Chủ cửa hàng cần xác nhận đơn vị VND và phê duyệt mua thật trước khi bật Vuavia.',
  VUAVIA_INVALID_APPROVAL:
    'Chủ cửa hàng cần xác nhận đơn vị VND và phê duyệt mua thật trước khi bật Vuavia.',
  VUAVIA_NOT_CONFIGURED: 'Chưa cấu hình kết nối Vuavia trên máy chủ.',
  VUAVIA_WORKER_NOT_READY:
    'Hệ thống nhập hàng tự động chưa sẵn sàng. Hãy kiểm tra dịch vụ rồi thử lại.',
  VUAVIA_BALANCE_NOT_READY: 'Ví Vuavia cần có số dư VND nguyên lớn hơn 0 trước khi bật bán.',
  VUAVIA_NO_ELIGIBLE_OFFERS:
    'Chưa có sản phẩm Vuavia đủ điều kiện về giá, tồn kho và kiểu giao hàng.',
  VUAVIA_SNAPSHOT_NOT_READY:
    'Dữ liệu Vuavia đang cập nhật hoặc chưa đủ mới. Chờ khoảng một phút rồi thử lại.',
  VUAVIA_REFRESH_COOLDOWN:
    'Dữ liệu Vuavia đang cập nhật hoặc chưa đủ mới. Chờ khoảng một phút rồi thử lại.',
  VUAVIA_REFRESH_IN_PROGRESS:
    'Dữ liệu Vuavia đang cập nhật hoặc chưa đủ mới. Chờ khoảng một phút rồi thử lại.',
  NGHIENAI_PURCHASE_RUNTIME_DISABLED: 'Chế độ mua hàng NghienAI chưa được bật trên máy chủ.',
  NGHIENAI_NOT_CONFIGURED: 'Chưa cấu hình kết nối NghienAI trên máy chủ.',
  NGHIENAI_SNAPSHOT_NOT_AVAILABLE:
    'NghienAI chưa có dữ liệu số dư. Hãy thực hiện kiểm tra lại.',
  NGHIENAI_BALANCE_NOT_READY:
    'Ví NghienAI cần có số dư VND nguyên lớn hơn 0 trước khi bật bán.',
  NGHIENAI_NO_ELIGIBLE_OFFERS:
    'Chưa có sản phẩm NghienAI đủ điều kiện về giá và tồn kho để bật bán.',
  NGHIENAI_AUTH_FAILED:
    'NghienAI từ chối kết nối. Kiểm tra khóa API và quyền truy cập trên máy chủ.',
  NGHIENAI_FORBIDDEN:
    'NghienAI từ chối kết nối. Kiểm tra khóa API và quyền truy cập trên máy chủ.',
  NGHIENAI_SNAPSHOT_NOT_READY:
    'Dữ liệu NghienAI đang cập nhật hoặc chưa đủ mới. Chờ khoảng một phút rồi thử lại.',
  NGHIENAI_REFRESH_COOLDOWN:
    'Dữ liệu NghienAI đang cập nhật hoặc chưa đủ mới. Chờ khoảng một phút rồi thử lại.',
  NGHIENAI_REFRESH_IN_PROGRESS:
    'Dữ liệu NghienAI đang cập nhật hoặc chưa đủ mới. Chờ khoảng một phút rồi thử lại.',
  NGHIENAI_RATE_LIMITED:
    'Dữ liệu NghienAI đang cập nhật hoặc chưa đủ mới. Chờ khoảng một phút rồi thử lại.',
  LEHAI_PURCHASE_RUNTIME_DISABLED: 'Chế độ mua hàng LeHai Premium chưa được bật trên máy chủ.',
  LEHAI_NOT_CONFIGURED: 'Chưa cấu hình kết nối LeHai Premium trên máy chủ.',
  LEHAI_SNAPSHOT_NOT_AVAILABLE:
    'LeHai Premium chưa có dữ liệu số dư. Hãy thực hiện kiểm tra lại.',
  LEHAI_BALANCE_NOT_READY:
    'Ví LeHai Premium cần có số dư VND nguyên lớn hơn 0 trước khi bật bán.',
  LEHAI_NO_ELIGIBLE_OFFERS:
    'Chưa có sản phẩm LeHai Premium đủ điều kiện về giá và tồn kho để bật bán.',
  LEHAI_AUTH_FAILED:
    'LeHai Premium từ chối kết nối. Kiểm tra khóa API và quyền truy cập trên máy chủ.',
  LEHAI_INVALID_API_KEY:
    'LeHai Premium từ chối kết nối. Kiểm tra khóa API và quyền truy cập trên máy chủ.',
  LEHAI_FORBIDDEN:
    'LeHai Premium từ chối kết nối. Kiểm tra khóa API, liên kết Telegram và kênh @lehaipreshopnoti.',
  LEHAI_CHANNEL_MEMBERSHIP_REQUIRED:
    'Tài khoản Telegram gắn với API key LeHai chưa tham gia kênh @lehaipreshopnoti.',
  LEHAI_TELEGRAM_OWNER_REQUIRED:
    'API key LeHai chưa được liên kết với tài khoản Telegram chủ sở hữu.',
  LEHAI_WALLET_FROZEN: 'Ví LeHai Premium đang bị khóa.',
  LEHAI_SNAPSHOT_NOT_READY:
    'Dữ liệu LeHai Premium đang cập nhật hoặc chưa đủ mới. Chờ khoảng một phút rồi thử lại.',
  LEHAI_REFRESH_COOLDOWN:
    'Dữ liệu LeHai Premium đang cập nhật hoặc chưa đủ mới. Chờ khoảng một phút rồi thử lại.',
  LEHAI_REFRESH_IN_PROGRESS:
    'Dữ liệu LeHai Premium đang cập nhật hoặc chưa đủ mới. Chờ khoảng một phút rồi thử lại.',
  LEHAI_RATE_LIMITED:
    'Dữ liệu LeHai Premium đang cập nhật hoặc chưa đủ mới. Chờ khoảng một phút rồi thử lại.',
  LEHAI_RATE_LIMIT_EXCEEDED:
    'Dữ liệu LeHai Premium đang cập nhật hoặc chưa đủ mới. Chờ khoảng một phút rồi thử lại.',
  SUPPLIER_UNAUTHORIZED:
    'Nhà cung cấp từ chối truy cập. Hãy kiểm tra cấu hình kết nối và thử lại.',
  SUPPLIER_HTTP_403:
    'Nhà cung cấp từ chối truy cập. Hãy kiểm tra cấu hình kết nối và thử lại.',
  WALLET_REFRESH_RATE_LIMITED: 'Số dư vừa được kiểm tra. Vui lòng chờ 10 giây rồi thử lại.',
  SUPPLIER_HTTP_429: 'Nhà cung cấp đang giới hạn truy cập. Vui lòng thử lại sau ít phút.',
  SUPPLIER_CIRCUIT_OPEN: 'Nhà cung cấp đang giới hạn truy cập. Vui lòng thử lại sau ít phút.',
  SUPPLIER_INVALID_SCHEMA: 'Phản hồi số dư từ nhà cung cấp chưa hợp lệ. Vui lòng thử lại sau.',
  SUPPLIER_INVALID_JSON: 'Phản hồi số dư từ nhà cung cấp chưa hợp lệ. Vui lòng thử lại sau.',
  AUTH_PROVIDER_MALFORMED_RESPONSE:
    'Tạm thời không thể xác minh đăng nhập. Hãy thử lại sau ít phút; nếu vẫn lỗi, liên hệ người quản trị.',
  AUTH_PROVIDER_UNAVAILABLE: 'Tạm thời không thể xác minh quyền quản trị. Hãy thử lại sau ít phút.',
  AUTH_PROVIDER_UNCONFIGURED: 'Tạm thời không thể xác minh quyền quản trị. Hãy thử lại sau ít phút.',
  AUTH_DATABASE_UNAVAILABLE: 'Tạm thời không thể xác minh quyền quản trị. Hãy thử lại sau ít phút.',
  BACKEND_MEMBERSHIP_CHECK_FAILED:
    'Tạm thời không thể xác minh quyền quản trị. Hãy thử lại sau ít phút.',
  payment_processing_disabled:
    'Thanh toán hiện chưa sẵn sàng. Kiểm tra cấu hình trước khi thử lại.',
  PAYMENT_RUNTIME_DISABLED: 'Thanh toán hiện chưa sẵn sàng. Kiểm tra cấu hình trước khi thử lại.',
  INVALID_QUERY: 'Không thể tải kết quả theo bộ lọc này. Hãy kiểm tra điều kiện lọc.',
  BOT_CONTENT_REVISION_CONFLICT:
    'Nội dung Bot đã có thay đổi mới từ phiên khác. Hãy tải lại để xem bản cập nhật.',
  BOT_CONTENT_UNSAFE_TEXT:
    'Văn bản chứa ký tự không an toàn (không dùng thẻ HTML <>, ký tự điều khiển hoặc xuống dòng trong mô tả lệnh).',
  BOT_CONTENT_INVALID_VARIABLE:
    'Biến thay thế không hợp lệ. Chỉ sử dụng biến được hỗ trợ (ví dụ {storeName}).',
  BOT_CONTENT_INVALID_FIELD: 'Trường nội dung không hợp lệ hoặc vượt quá độ dài cho phép.',
  TELEGRAM_SYNC_FAILED:
    'Đồng bộ lệnh lên Telegram thất bại. Kiểm tra kết nối Telegram Bot và thử lại.',
  REFUND_NOT_VERIFIED:
    'Chưa thể xác minh hoàn tiền tự động do hệ thống chưa cấu hình kênh ngân hàng tin cậy.',
  REFUND_VERIFICATION_FAILED: 'Xác minh hoàn tiền với đối tác ngân hàng thất bại.',
  REVISION_CONFLICT: 'Trạng thái đơn đã thay đổi. Tải lại để tiếp tục.',
  REFUND_TRANSITION_CONFLICT: 'Trạng thái đơn hàng không hợp lệ cho thao tác xử lý hoàn tiền này.',
  REFUND_EVIDENCE_REQUIRED: 'Cần nhập đầy đủ mã giao dịch và mã xác thực tệp chứng từ.',
  REFUND_MANUAL_EVIDENCE_REQUIRED:
    'Cần nhập đúng số tiền, phương thức, thời điểm, chứng từ, ghi chú và xác nhận đã chuyển tiền.',
  REFUND_REASON_REQUIRED: 'Cần nhập lý do xử lý hoàn tiền cụ thể.',
  REFUND_SUPPLIER_UNCERTAIN:
    'Nhà cung cấp hoặc quyền sở hữu hàng chưa được đối soát. Hãy ghi nhận kết quả đối soát trước khi hoàn tiền.',
  REFUND_PROVIDER_UNVERIFIED:
    'Chưa có kênh xác minh độc lập từ ngân hàng/đối tác; chưa thể chốt đã hoàn tiền.',
  REFUND_REFERENCE_ALREADY_USED: 'Mã tham chiếu này đã được dùng cho một yêu cầu khác.',
  REFUND_EVIDENCE_IMMUTABLE:
    'Chứng từ đã lưu không thể thay đổi. Cần dùng đúng mã giao dịch và mã xác thực của yêu cầu đang chờ xác minh.',
  EVIDENCE_PAIR_REQUIRED: 'Cần nhập đủ cả mã giao dịch và mã xác thực tệp chứng từ.',
  REFUND_NOT_ELIGIBLE: 'Đơn hàng không đủ điều kiện xử lý hoàn tiền.',
  REFUND_OUTCOME_UNCERTAIN:
    'Kết quả mua nguồn hoặc giao hàng chưa xác định, chưa thể thực hiện hoàn tiền.',
  REFUND_DELIVERY_CONFLICT:
    'Đang có tiến trình giao hàng hoặc mua hàng đang xử lý, không thể hoàn tiền lúc này.',
  PAYMENT_CAPTURE_NOT_VERIFIED:
    'Khoản thanh toán thực nhận chưa khớp với yêu cầu hoàn tiền.',
  REFUND_REQUEST_NOT_FOUND: 'Không tìm thấy thông tin đơn hàng hoặc yêu cầu hoàn tiền.',
  ORDER_NOT_FOUND: 'Không tìm thấy thông tin đơn hàng hoặc yêu cầu hoàn tiền.',
  OWNER_REQUIRED: 'Chỉ Chủ cửa hàng mới có quyền thực hiện thao tác này.',
  ADMIN_OWNER_REQUIRED: 'Chỉ Chủ cửa hàng mới có quyền thực hiện thao tác này.',
};

const SECONDARY_ERROR_CODE_MESSAGES: Record<string, string> = {
  SYNC_FAILED: 'Chưa thể đồng bộ danh mục. Kiểm tra kết nối nhà cung cấp trước khi thử lại.',
  SYNC_TIMEOUT:
    'Chưa xác định kết quả đồng bộ. Hãy tải lại trạng thái trước khi bắt đầu tiến trình mới.',
  SYNC_TRACKING_STOPPED:
    'Chưa xác định kết quả đồng bộ. Hãy tải lại trạng thái trước khi bắt đầu tiến trình mới.',
};

export function lookupFriendlyError(
  e: NormalizedAdminError,
  action: AdminActionKey = 'generic',
): string {
  if (action === 'clipboard')
    return 'Không thể sao chép. Hãy kiểm tra quyền truy cập bảng nhớ tạm và thử lại.';
  if (e.code === 'PUBLISH_VALIDATION_FAILED') {
    return e.reasonCodes.length
      ? `Chưa thể bật bán sản phẩm. ${e.reasonCodes
          .map((r) => PUBLISH_REASON_TEXT[r])
          .filter(Boolean)
          .join(' ')}`
      : 'Chưa thể bật bán sản phẩm. Kiểm tra giá bán và các trường được đánh dấu.';
  }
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
  if (
    (action === 'catalogSync' || action === 'stockCheck') &&
    SNAPSHOT_UNAVAILABLE_CODES.has(e.code)
  )
    return PRIMARY_ERROR_CODE_MESSAGES.SUPPLIER_SNAPSHOT_NOT_AVAILABLE;

  const primaryMessage = PRIMARY_ERROR_CODE_MESSAGES[e.code];
  if (primaryMessage) return primaryMessage;

  if (SUPPLIER_TRANSIENT_CODES.has(e.code) || /^SUPPLIER_HTTP_5\d\d$/.test(e.code))
    return 'Chưa thể cập nhật số dư từ nhà cung cấp. Vui lòng thử lại sau.';

  if (e.statusCode === 400) return 'Thông tin chưa hợp lệ. Hãy kiểm tra các trường đã nhập.';
  const secondaryMessage = SECONDARY_ERROR_CODE_MESSAGES[e.code];
  if (secondaryMessage) return secondaryMessage;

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

const STATIC_ACTION_SUCCESS: Partial<Record<AdminActionKey, { title: string; withContext?: boolean }>> =
  {
    login: { title: 'Đăng nhập thành công' },
    logout: { title: 'Đã đăng xuất' },
    productSave: { title: 'Đã lưu sản phẩm', withContext: true },
    catalogSync: { title: 'Đồng bộ danh mục hoàn tất', withContext: true },
    settingsSave: { title: 'Đã lưu cấu hình' },
    supplierSales: { title: 'Đã cập nhật trạng thái nguồn hàng' },
    botContentSave: { title: 'Đã lưu nội dung Bot', withContext: true },
    botCommandsSync: { title: 'Đã đồng bộ lệnh Telegram', withContext: true },
    botContentReset: { title: 'Đã khôi phục mặc định', withContext: true },
    stockCheck: { title: 'Đã gửi yêu cầu kiểm tra nguồn hàng', withContext: true },
    manualReview: { title: 'Đã chuyển đơn hàng sang danh sách đối soát', withContext: true },
    retryDelivery: { title: 'Đã đưa vào danh sách thử giao lại cho khách', withContext: true },
    resolutionReview: { title: 'Đã tiếp nhận xem xét yêu cầu hoàn tiền', withContext: true },
    resolutionRefunded: { title: 'Đã xác minh và ghi nhận hoàn tiền thành công', withContext: true },
    resolutionRejected: { title: 'Đã từ chối yêu cầu hoàn tiền', withContext: true },
    clipboard: { title: 'Đã sao chép' },
  };

export function lookupActionSuccess(
  action: AdminActionKey,
  context?: string,
): { title: string; description?: string } {
  if (action === 'productPublish') {
    return {
      title: context === 'disabled' ? 'Đã ngừng bán sản phẩm' : 'Đã bật bán sản phẩm',
      description:
        context === 'disabled'
          ? 'Sản phẩm đã được tạm ẩn khỏi kênh bán.'
          : 'Sản phẩm có thể hiển thị tại các kênh bán khi đủ điều kiện.',
    };
  }
  if (action === 'resolutionReconcile') {
    return {
      title: 'Đã ghi nhận kết quả đối soát nguồn',
      description: 'Đã lên lịch gửi thông báo cập nhật trạng thái cho khách qua Telegram.',
    };
  }
  if (action === 'resolutionPendingConfirmation') {
    return {
      title: 'Đã ghi nhận chứng từ hoàn tiền',
      description: context || 'Chờ xác nhận từ đối tác',
    };
  }
  const entry = STATIC_ACTION_SUCCESS[action];
  if (entry) {
    return entry.withContext ? { title: entry.title, description: context } : { title: entry.title };
  }
  return { title: context || 'Đã hoàn tất thao tác' };
}
