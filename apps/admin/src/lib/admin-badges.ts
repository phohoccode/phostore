export interface AdminBadgesDto {
  attentionCount: number | null;
  paymentReviewCount: number | null;
  fulfillmentAttentionCount: number | null;
  isLowBalance: boolean | null;
}

export interface AdminBadgesState {
  attentionCount: number;
  paymentReviewCount: number;
  fulfillmentAttentionCount: number;
  isLowBalance: boolean;
  hasLoaded: boolean;
}

export const ADMIN_BADGES_STALE_MS = 15_000;

export const INITIAL_ADMIN_BADGES: AdminBadgesState = {
  attentionCount: 0,
  paymentReviewCount: 0,
  fulfillmentAttentionCount: 0,
  isLowBalance: false,
  hasLoaded: false,
};

function isNullableNonNegativeInt(value: unknown): value is number | null {
  return (
    value === null ||
    (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0)
  );
}

export function isValidAdminBadgesDto(value: unknown): value is AdminBadgesDto {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    isNullableNonNegativeInt(candidate.attentionCount) &&
    isNullableNonNegativeInt(candidate.paymentReviewCount) &&
    isNullableNonNegativeInt(candidate.fulfillmentAttentionCount) &&
    (candidate.isLowBalance === null || typeof candidate.isLowBalance === 'boolean')
  );
}

export function mergeAdminBadgesDto(
  prev: AdminBadgesState,
  dto: AdminBadgesDto,
): AdminBadgesState {
  const next: AdminBadgesState = {
    attentionCount: dto.attentionCount ?? prev.attentionCount,
    paymentReviewCount: dto.paymentReviewCount ?? prev.paymentReviewCount,
    fulfillmentAttentionCount:
      dto.fulfillmentAttentionCount ?? prev.fulfillmentAttentionCount,
    isLowBalance: dto.isLowBalance ?? prev.isLowBalance,
    hasLoaded: true,
  };

  if (
    prev.hasLoaded === next.hasLoaded &&
    prev.attentionCount === next.attentionCount &&
    prev.paymentReviewCount === next.paymentReviewCount &&
    prev.fulfillmentAttentionCount === next.fulfillmentAttentionCount &&
    prev.isLowBalance === next.isLowBalance
  ) {
    return prev;
  }

  return next;
}

export function patchAdminBadges(
  prev: AdminBadgesState,
  patch: Partial<Omit<AdminBadgesState, 'hasLoaded'>>,
): AdminBadgesState {
  const next: AdminBadgesState = {
    attentionCount:
      patch.attentionCount !== undefined ? patch.attentionCount : prev.attentionCount,
    paymentReviewCount:
      patch.paymentReviewCount !== undefined
        ? patch.paymentReviewCount
        : prev.paymentReviewCount,
    fulfillmentAttentionCount:
      patch.fulfillmentAttentionCount !== undefined
        ? patch.fulfillmentAttentionCount
        : prev.fulfillmentAttentionCount,
    isLowBalance:
      patch.isLowBalance !== undefined ? patch.isLowBalance : prev.isLowBalance,
    hasLoaded: true,
  };

  if (
    prev.hasLoaded === next.hasLoaded &&
    prev.attentionCount === next.attentionCount &&
    prev.paymentReviewCount === next.paymentReviewCount &&
    prev.fulfillmentAttentionCount === next.fulfillmentAttentionCount &&
    prev.isLowBalance === next.isLowBalance
  ) {
    return prev;
  }

  return next;
}

export function isAdminBadgeRoute(pathname: string | null | undefined): boolean {
  return Boolean(pathname && pathname !== '/login' && !pathname.startsWith('/customer/'));
}

export function shouldFetchAdminBadges(params: {
  status: string;
  pathname: string | null | undefined;
  lastFetchedAt: number;
  now: number;
  force?: boolean;
  staleMs?: number;
}): boolean {
  if (params.status !== 'authenticated') return false;
  if (!isAdminBadgeRoute(params.pathname)) return false;
  if (params.force) return true;
  if (params.lastFetchedAt <= 0) return true;
  const staleMs = params.staleMs ?? ADMIN_BADGES_STALE_MS;
  return params.now - params.lastFetchedAt >= staleMs;
}

