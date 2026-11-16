export class AdminApiError extends Error {
  public statusCode: number;
  public code: string;
  public requestId?: string;
  public reasonCodes: string[];
  public sourceCode?: string;
  public retryAfterSeconds?: number;

  constructor(
    message: string,
    statusCode = 500,
    code = 'INTERNAL_ERROR',
    requestId?: string,
    reasonCodes: string[] = [],
    retryAfterSeconds = 0,
  ) {
    super(message);
    this.name = 'AdminApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.requestId = requestId;
    this.reasonCodes = reasonCodes;
    this.retryAfterSeconds = retryAfterSeconds || undefined;
  }
}

export class AdminAuthRequiredError extends AdminApiError {
  constructor(requestId?: string) {
    super(
      'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để tiếp tục.',
      401,
      'ADMIN_AUTH_REQUIRED',
      requestId,
    );
    this.name = 'AdminAuthRequiredError';
  }
}

export class AdminConflictError extends AdminApiError {
  constructor(
    code: 'STALE_PRODUCT_VERSION' | 'SYNC_ALREADY_RUNNING' | string,
    message: string,
    requestId?: string,
  ) {
    super(message, 409, code, requestId);
    this.name = 'AdminConflictError';
  }
}

export class AdminSupplierConsentMissingError extends AdminApiError {
  constructor(requestId?: string) {
    super(
      'Chưa thiết lập kết nối với nhà cung cấp. Kiểm tra cấu hình hệ thống hoặc liên hệ quản trị viên.',
      503,
      'SUPPLIER_CONFIG_OR_CONSENT_MISSING',
      requestId,
    );
    this.name = 'AdminSupplierConsentMissingError';
  }
}

export class AdminBackendUnavailableError extends AdminApiError {
  constructor(
    message = 'Không thể kết nối tới máy chủ quản trị backend. Vui lòng kiểm tra dịch vụ.',
  ) {
    super(message, 503, 'BACKEND_UNAVAILABLE');
    this.name = 'AdminBackendUnavailableError';
  }
}
