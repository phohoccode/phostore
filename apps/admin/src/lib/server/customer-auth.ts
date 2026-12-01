import './workspace-env';

export {
  authErrorResponse,
  safeCustomerRedirect,
  validateCredentials,
} from './customer-auth-errors';
export {
  GOOGLE_PKCE_COOKIE,
  TELEGRAM_PKCE_COOKIE,
  assertCustomerRateLimit,
  customerRateLimitKey,
  digestAuthToken,
  trustedClientIp,
} from './customer-session-crypto';
export {
  assertCustomerCsrf,
  createCustomerSession,
  enforceCustomerRateLimit,
  getCustomerAuthRepo,
  getCustomerBearerToken,
  getCustomerSession,
  getCustomerSessionWithBearerToken,
  isCustomerSessionCsrfValid,
  resetPasswordForSession,
  revokeCustomerSession,
  type CustomerSession,
  type CustomerSessionWithBearer,
} from './customer-session-store';
export {
  assertBotLinkProof,
  beginGoogleLogin,
  beginTelegramLogin,
  bindCustomerOAuthStart,
  completeGoogleLogin,
  completeRecovery,
  completeSignup,
  completeTelegramLogin,
  confirmTelegramBotLink,
  consumeCustomerOAuthCallback,
  createTelegramBotLink,
  customerOAuthCookieName,
  loginCustomer,
  registerCustomer,
  requestPasswordReset,
  resendConfirmation,
} from './customer-oauth';
