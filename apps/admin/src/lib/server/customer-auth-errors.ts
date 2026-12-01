import './workspace-env';

export type SupabaseIdentityClaim = {
  provider?: string;
  identity_data?: { sub?: string; id?: string; nonce?: string };
};

export type SupabaseSession = {
  access_token: string;
  refresh_token: string;
  expires_in?: number;
  user: {
    id: string;
    email?: string | null;
    email_confirmed_at?: string | null;
    identities?: SupabaseIdentityClaim[];
  };
};

export function customerAuthEnv(name: string): string | undefined {
  const value = process.env[name];
  return value === '' ? undefined : value;
}

export function supabaseUrl(): string {
  const value = customerAuthEnv('SUPABASE_URL') || customerAuthEnv('NEXT_PUBLIC_SUPABASE_URL');
  if (!value) throw new Error('AUTH_PROVIDER_NOT_CONFIGURED');
  return value.replace(/\/$/, '');
}

export function supabaseAnonKey(): string {
  const value =
    customerAuthEnv('SUPABASE_ANON_KEY') || customerAuthEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY');
  if (!value) throw new Error('AUTH_PROVIDER_NOT_CONFIGURED');
  return value;
}

/** Sends a non-cached request to the Supabase auth broker with a bounded timeout. */
export async function supabaseAuthFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const target = `${supabaseUrl()}${path}`;
  const publicKey = supabaseAnonKey();
  try {
    return await fetch(target, {
      ...init,
      headers: { apikey: publicKey, 'content-type': 'application/json', ...(init.headers || {}) },
      cache: 'no-store',
      signal: init.signal
        ? AbortSignal.any([init.signal, AbortSignal.timeout(5000)])
        : AbortSignal.timeout(5000),
    });
  } catch {
    throw new Error('AUTH_PROVIDER_UNAVAILABLE');
  }
}

export function parseSupabaseSession(body: unknown): SupabaseSession {
  const auth = body as SupabaseSession;
  if (!auth?.access_token || !auth?.refresh_token || !auth?.user?.id)
    throw new Error('AUTH_PROVIDER_MALFORMED_RESPONSE');
  return auth;
}

export function genericAuthError(status: number): Error {
  if (status === 429) return new Error('AUTH_RATE_LIMITED');
  if (status === 400 || status === 401) return new Error('AUTH_INVALID_CREDENTIALS');
  return new Error('AUTH_PROVIDER_UNAVAILABLE');
}

export function codeExchangeError(response: Response): Error {
  if (response.status === 400 || response.status === 401) return new Error('AUTH_STATE_INVALID');
  if (response.status === 429) return new Error('AUTH_RATE_LIMITED');
  return new Error('AUTH_PROVIDER_UNAVAILABLE');
}

/** Ensures redirect destinations remain local customer routes outside /admin. */
export function safeCustomerRedirect(value: string | null | undefined): string {
  if (
    !value ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    /[\\\u0000-\u0020\u007f]/.test(value)
  )
    return '/account';
  try {
    const url = new URL(value, 'https://customer.invalid');
    if (url.origin !== 'https://customer.invalid' || /^\/admin(?:\/|$)/i.test(url.pathname))
      return '/account';
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return '/account';
  }
}

export function validateCredentials(
  email: unknown,
  password: unknown,
): { email: string; password: string } {
  if (
    typeof email !== 'string' ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
    email.trim().length > 320
  )
    throw new Error('AUTH_INPUT_INVALID');
  if (typeof password !== 'string' || password.length < 8 || password.length > 128)
    throw new Error('AUTH_INPUT_INVALID');
  return { email: email.trim().toLowerCase(), password };
}

const AUTH_ERROR_MAP: Record<string, [number, string]> = {
  AUTH_INPUT_INVALID: [400, 'Thông tin đăng nhập không hợp lệ.'],
  ORIGIN_INVALID: [403, 'Yêu cầu không hợp lệ.'],
  INVALID_CONTENT_TYPE: [415, 'Yêu cầu không hợp lệ. Vui lòng tải lại trang và thử lại.'],
  BODY_TOO_LARGE: [413, 'Nội dung yêu cầu quá lớn.'],
  AUTH_STATE_INVALID: [400, 'Liên kết xác thực không hợp lệ hoặc đã hết hạn.'],
  LINK_CHALLENGE_INVALID: [400, 'Liên kết Telegram không hợp lệ hoặc đã hết hạn.'],
  LINK_PROOF_INVALID: [403, 'Yêu cầu liên kết Telegram không hợp lệ.'],
  LINK_PROOF_UNAVAILABLE: [503, 'Liên kết Telegram tạm thời chưa sẵn sàng. Vui lòng thử lại sau.'],
  AUTH_INVALID_CREDENTIALS: [401, 'Email hoặc mật khẩu không đúng.'],
  AUTH_RATE_LIMITED: [429, 'Vui lòng thử lại sau.'],
  AUTH_PROXY_CONFIG_INVALID: [503, 'Đăng nhập tạm thời chưa khả dụng.'],
  AUTH_PROVIDER_NOT_CONFIGURED: [503, 'Tính năng đăng nhập tạm thời chưa sẵn sàng. Vui lòng thử lại sau.'],
  TELEGRAM_LOGIN_UNAVAILABLE: [503, 'Đăng nhập Telegram hiện chưa khả dụng.'],
  TELEGRAM_BOT_NOT_CONFIGURED: [503, 'Liên kết Telegram tạm thời chưa sẵn sàng.'],
  GOOGLE_LOGIN_UNAVAILABLE: [503, 'Đăng nhập Google hiện chưa khả dụng.'],
  TELEGRAM_IDENTITY_CLAIM_INVALID: [400, 'Không thể đăng nhập bằng Telegram lúc này. Vui lòng thử lại.'],
  GOOGLE_IDENTITY_CLAIM_INVALID: [400, 'Không thể đăng nhập bằng Google lúc này. Vui lòng thử lại.'],
  ACCOUNT_MERGE_REVIEW_REQUIRED: [
    409,
    'Tài khoản Google/Telegram này đã được liên kết với một tài khoản khác. Vui lòng liên hệ hỗ trợ để được kiểm tra.',
  ],
  PASSWORD_CREDENTIAL_REQUIRED: [
    403,
    'Tài khoản đăng nhập qua mạng xã hội không hỗ trợ đổi mật khẩu PhoStore.',
  ],
  CSRF_INVALID: [403, 'Phiên làm việc đã hết hạn. Vui lòng tải lại trang rồi thử lại.'],
  SESSION_EXPIRED: [401, 'Phiên đăng nhập đã hết hạn.'],
  AUTH_PROVIDER_MALFORMED_RESPONSE: [502, 'Không thể kết nối với cổng đăng nhập lúc này. Vui lòng thử lại sau.'],
};

/** Maps internal customer auth error codes to localized HTTP status/message envelopes. */
export function authErrorResponse(error: unknown): {
  status: number;
  code: string;
  message: string;
} {
  const code = error instanceof Error ? error.message : 'AUTH_PROVIDER_UNAVAILABLE';
  const [status, message] = AUTH_ERROR_MAP[code] || [503, 'Không thể hoàn tất yêu cầu xác thực.'];
  return { status, code, message };
}
